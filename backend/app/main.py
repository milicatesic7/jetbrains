import asyncio
from contextlib import asynccontextmanager, suppress
import logging
import time

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import socketio

from .config import ADMIN_TOKEN, APP_URL, CORS_ORIGINS
from .database import store
from .game import Round

sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins=CORS_ORIGINS)
state_lock = asyncio.Lock()
outbox = asyncio.Queue()
logger = logging.getLogger(__name__)
clients = {}
game = None
last_publish = 0
last_checkpoint = 0
epoch_start = time.time_ns() // 1_000_000
monotonic_start = time.monotonic_ns()


def now():
    return epoch_start + (time.monotonic_ns() - monotonic_start) // 1_000_000


def connected_players():
    return {pid for _, pid in clients.values() if pid}


def client_state(sid, lobby, saved, timestamp, connected):
    view, pid = clients.get(sid, ("lobby", None))
    state = None
    if view != "lobby" and lobby["status"] == "IN_PROGRESS" and game:
        state = game.snapshot(timestamp, view, pid, connected)
    elif view != "lobby" and lobby["status"] in ("FINISHED", "INTERRUPTED"):
        saved = saved or {}
        state = {
            "session_id": lobby["id"], "phase": lobby["status"], "solo": bool(saved.get("solo")),
            "starts_at": saved.get("starts_at", timestamp), "ends_at": saved.get("ends_at", timestamp),
            "motion_at": 0,
            "leaderboard": [dict(row, connected=row["id"] in connected) for row in saved.get("leaderboard", [])],
            "offices": [], "question": None, "notice": None,
        }
        if pid and state["solo"] and saved["status"] == "FINISHED":
            state["personal_best"] = store.solo_best(pid)
    return {
        "server_now": timestamp, "session": lobby, "game": state,
        "player_id": pid,
    }


def publish(event=None):
    global last_publish
    lobby = store.snapshot()
    saved = store.saved_round(lobby["id"]) if lobby["status"] in ("FINISHED", "INTERRUPTED") else None
    timestamp = now()
    connected = connected_players()
    if event and event != "game:changed":
        outbox.put_nowait((event, lobby, None))
        outbox.put_nowait(("session:state", lobby, None))
    for sid in tuple(clients):
        outbox.put_nowait(("game:state", client_state(sid, lobby, saved, timestamp, connected), sid))
    last_publish = timestamp
    return lobby


async def dispatch():
    # A send can itself trigger a disconnect callback. Keep I/O outside state_lock.
    while True:
        event, data, sid = await outbox.get()
        try:
            await sio.emit(event, data, to=sid)
        except Exception:
            logger.exception("Unable to publish %s", event)


def advance(timestamp):
    global last_checkpoint
    if game is None:
        return None
    previous_phase = game.last_phase
    changed = game.advance(timestamp)
    if timestamp >= game.ends:
        finish(game.ends)
        return "game:finished"
    if timestamp - last_checkpoint >= 5_000:
        store.save(game)
        last_checkpoint = timestamp
    if previous_phase == "COUNTDOWN" and game.last_phase == "PLAYING":
        return "game:started"
    return "game:changed" if changed else None


def finish(timestamp):
    global game
    store.save(game, "FINISHED", timestamp)
    game = None


async def ticker():
    while True:
        await asyncio.sleep(.08)
        async with state_lock:
            timestamp = now()
            event = advance(timestamp)
            if event or (game and timestamp - last_publish >= 1000):
                publish(event)


@asynccontextmanager
async def lifespan(_):
    store.init()
    tasks = [asyncio.create_task(ticker()), asyncio.create_task(dispatch())]
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        with suppress(asyncio.CancelledError):
            await asyncio.gather(*tasks)


api = FastAPI(title="JetBrains Quest API", lifespan=lifespan)
api.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])


class JoinBody(BaseModel):
    nickname: str = Field(min_length=1, max_length=24)
    avatar: str = "blue"
    player_id: str | None = Field(default=None, max_length=128)


def require_admin(token):
    if token != ADMIN_TOKEN:
        raise HTTPException(401, "Invalid admin token")


@api.get("/api/config")
def config():
    return {"app_url": APP_URL, "max_players": store.capacity()}


@api.get("/api/session")
def session():
    return store.snapshot()


@api.post("/api/players")
async def join(body: JoinBody):
    async with state_lock:
        try:
            credential = store.join(body.nickname, body.avatar, body.player_id)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {"player_id": credential, "session": publish("lobby:updated")}


async def organizer(action):
    global game, last_checkpoint
    async with state_lock:
        timestamp = now()
        if advance(timestamp) == "game:finished":
            publish("game:finished")
        if action == "start":
            lobby = store.snapshot()
            if lobby["status"] != "WAITING" or not lobby["players"]:
                raise HTTPException(409, "A waiting lobby needs at least one player.")
            if len(lobby["players"]) > lobby["max_players"]:
                raise HTTPException(409, "The lobby is over capacity. Reset it before starting.")
            candidate = Round(lobby, timestamp)
            store.start(candidate)
            game = candidate
            last_checkpoint = timestamp
            return publish("game:countdown")
        if action == "end":
            if not game:
                raise HTTPException(409, "No active game to end.")
            finish(timestamp)
            return publish("game:finished")
        if game:
            store.save(game, "INTERRUPTED", timestamp)
            game = None
        store.reset()
        for sid, (view, _) in clients.items():
            clients[sid] = (view, None)
        return publish("session:reset")


@api.post("/api/admin/start")
async def start(x_admin_token: str | None = Header(default=None)):
    require_admin(x_admin_token)
    return await organizer("start")


@api.post("/api/admin/end")
async def end(x_admin_token: str | None = Header(default=None)):
    require_admin(x_admin_token)
    return await organizer("end")


@api.post("/api/admin/reset")
async def reset(x_admin_token: str | None = Header(default=None)):
    require_admin(x_admin_token)
    return await organizer("reset")


def bind(sid, view, pid):
    previous = clients[sid][1]
    clients[sid] = (view, pid)
    if previous and previous not in connected_players():
        store.set_connected(previous, False)
    if pid and previous != pid:
        store.set_connected(pid, True)


@sio.event
async def connect(sid, environ, auth=None):
    async with state_lock:
        clients[sid] = ("lobby", None)
        outbox.put_nowait(("session:state", store.snapshot(), sid))


@sio.event
async def disconnect(sid, reason=None):
    async with state_lock:
        _, pid = clients.pop(sid, ("lobby", None))
        if pid and pid not in connected_players():
            store.set_connected(pid, False)
            publish("lobby:updated")


@sio.on("game:clock")
async def clock(sid):
    return now()


@sio.on("game:request_state")
@sio.on("player:reconnect")
async def request_state(sid, data=None):
    data = data if isinstance(data, dict) else {}
    async with state_lock:
        if sid not in clients:
            return
        view = data.get("view", "player")
        if view == "admin" and data.get("token") != ADMIN_TOKEN:
            view = "display"
        if view not in ("player", "admin", "display"):
            view = "lobby"
        credential = data.get("player_id")
        pid = store.player_for(credential) if view == "player" and isinstance(credential, str) else None
        bind(sid, view, pid)
        event = advance(now())
        publish(event)


@sio.on("player:join")
async def socket_join(sid, data):
    async with state_lock:
        if sid not in clients:
            return
        try:
            body = JoinBody.model_validate(data)
            credential = store.join(body.nickname, body.avatar, body.player_id)
        except ValueError as exc:
            outbox.put_nowait(("join:error", {"message": str(exc)}, sid))
            return
        bind(sid, "player", store.player_for(credential))
        outbox.put_nowait(("player:joined", {"player_id": credential}, sid))
        publish("lobby:updated")


def gameplay_handler(event):
    async def handler(sid, data):
        async with state_lock:
            timestamp = now()
            transition = advance(timestamp)
            _, pid = clients.get(sid, ("lobby", None))
            if not game or not isinstance(data, dict) or data.get("sessionId") != game.id:
                error = "This round is no longer active."
            else:
                error = game.action(pid, event, data, timestamp, connected_players())
            if not error or transition:
                publish(transition)
            return {"ok": error is None, "message": error}
    return handler


for name in ("bug:hit", "question:answer", "sabotage:send", "agent:activate", "boost:collect"):
    sio.on(name, gameplay_handler(name))


def organizer_handler(action):
    async def handler(sid, data):
        try:
            require_admin(data.get("token") if isinstance(data, dict) else None)
            return await organizer(action)
        except HTTPException as exc:
            return {"message": exc.detail}
    return handler


for name in ("start", "end", "reset"):
    sio.on("organizer:" + name, organizer_handler(name))

app = socketio.ASGIApp(sio, other_asgi_app=api)
