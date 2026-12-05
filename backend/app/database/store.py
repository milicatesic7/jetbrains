import json
import sqlite3
import threading
import uuid
from contextlib import closing, contextmanager
from datetime import datetime, timezone

from ..config import DB_PATH, MAX_PLAYERS
from ..arcade import DURATION
from ..avatars import AVATAR_IDS

lock = threading.RLock()


def iso(milliseconds=None):
    if milliseconds is None:
        return datetime.now(timezone.utc).isoformat()
    return datetime.fromtimestamp(milliseconds / 1000, timezone.utc).isoformat()


@contextmanager
def transaction():
    try:
        with lock, closing(sqlite3.connect(DB_PATH, timeout=10)) as connection:
            connection.row_factory = sqlite3.Row
            with connection:
                yield connection
    except sqlite3.IntegrityError as exc:
        raise ValueError("That Codee is already in use. Choose another avatar.") from exc


def current(connection):
    return connection.execute("SELECT * FROM session LIMIT 1").fetchone()


def init():
    with transaction() as c:
        c.execute("CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, status TEXT, max_players INTEGER, started_at TEXT, ends_at TEXT, duration INTEGER)")
        c.execute("CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, session_id TEXT, nickname TEXT, avatar TEXT, connected INTEGER, joined_at TEXT)")
        if "public_id" not in {col["name"] for col in c.execute("PRAGMA table_info(players)")}:
            c.execute("ALTER TABLE players ADD COLUMN public_id TEXT")
        for row in c.execute("SELECT id FROM players WHERE public_id IS NULL").fetchall():
            c.execute("UPDATE players SET public_id=? WHERE id=?", (uuid.uuid4().hex, row["id"]))
        c.execute("CREATE UNIQUE INDEX IF NOT EXISTS player_public_id ON players(public_id)")
        c.execute("""CREATE TABLE IF NOT EXISTS office_rounds (
            id TEXT PRIMARY KEY, status TEXT NOT NULL, solo INTEGER NOT NULL,
            starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, completed_at INTEGER,
            leaderboard TEXT NOT NULL
        )""")
        if not current(c):
            c.execute("INSERT INTO session VALUES(?, 'WAITING', ?, NULL, NULL, ?)",
                      (str(uuid.uuid4()), capacity(), DURATION // 1000))
        c.execute("UPDATE session SET status='INTERRUPTED' WHERE status='IN_PROGRESS'")
        c.execute("UPDATE office_rounds SET status='INTERRUPTED' WHERE status='IN_PROGRESS'")
        c.execute("UPDATE players SET connected=0")
        c.execute("CREATE UNIQUE INDEX IF NOT EXISTS active_avatar_claim ON players(session_id, avatar) WHERE connected=1")
        c.execute("UPDATE session SET duration=?, max_players=? WHERE status='WAITING'",
                  (DURATION // 1000, capacity()))


def capacity():
    return max(1, min(6, MAX_PLAYERS))


def snapshot():
    with transaction() as c:
        s = current(c)
        rows = c.execute(
            "SELECT public_id AS id,nickname,avatar,connected FROM players WHERE session_id=? AND connected=1 ORDER BY joined_at,id",
            (s["id"],),
        ).fetchall()
        return {**dict(s), "players": [dict(row, connected=bool(row["connected"])) for row in rows]}


def join(nickname, avatar, credential=None):
    nickname = nickname.strip()
    if not nickname or len(nickname) > 24:
        raise ValueError("Enter a nickname between 1 and 24 characters.")
    if credential and len(credential) > 128:
        raise ValueError("Invalid player identity.")
    if avatar not in AVATAR_IDS:
        raise ValueError("Choose one of the six available Codee avatars.")
    with transaction() as c:
        s = current(c)
        credential = credential or uuid.uuid4().hex
        row = c.execute("SELECT session_id FROM players WHERE id=?", (credential,)).fetchone()
        if row and row["session_id"] == s["id"]:
            existing = c.execute("SELECT avatar FROM players WHERE id=?", (credential,)).fetchone()
            if existing["avatar"] != avatar:
                raise ValueError("Your Codee is already reserved for this session.")
            if c.execute("SELECT 1 FROM players WHERE session_id=? AND avatar=? AND connected=1 AND id<>?",
                         (s["id"], avatar, credential)).fetchone():
                raise ValueError("Your Codee was claimed while you were away. Choose an available avatar.")
            c.execute("UPDATE players SET connected=1 WHERE id=?", (credential,))
            return credential
        if s["status"] != "WAITING":
            raise ValueError("This session is no longer accepting players.")
        if c.execute("SELECT COUNT(*) FROM players WHERE session_id=? AND connected=1", (s["id"],)).fetchone()[0] >= s["max_players"]:
            raise ValueError("The lobby is full.")
        if c.execute("SELECT 1 FROM players WHERE session_id=? AND avatar=? AND connected=1", (s["id"], avatar)).fetchone():
            raise ValueError("That Codee is already in use. Choose another avatar.")
        if row:
            c.execute("UPDATE players SET session_id=?,nickname=?,avatar=?,connected=1,joined_at=? WHERE id=?",
                      (s["id"], nickname, avatar[:24], iso(), credential))
        else:
            c.execute("INSERT INTO players VALUES(?,?,?,?,1,?,?)",
                      (credential, s["id"], nickname, avatar[:24], iso(), uuid.uuid4().hex))
        return credential


def player_for(credential):
    with transaction() as c:
        row = c.execute("SELECT public_id FROM players WHERE session_id=? AND id=?",
                        (current(c)["id"], credential)).fetchone()
        return row["public_id"] if row else None


def set_connected(pid, connected):
    with transaction() as c:
        c.execute("UPDATE players SET connected=? WHERE public_id=?", (int(connected), pid))


def start(game):
    with transaction() as c:
        c.execute("UPDATE session SET status='IN_PROGRESS', started_at=?, ends_at=?, duration=? WHERE id=?",
                  (iso(game.starts), iso(game.ends), DURATION // 1000, game.id))
        c.execute("INSERT INTO office_rounds VALUES(?, 'IN_PROGRESS', ?, ?, ?, NULL, ?)",
                  (game.id, game.solo, game.starts, game.ends, json.dumps(game.leaderboard())))


def save(game, status="IN_PROGRESS", completed=None):
    with transaction() as c:
        c.execute("UPDATE office_rounds SET status=?, completed_at=?, leaderboard=? WHERE id=?",
                  (status, completed, json.dumps(game.leaderboard()), game.id))
        if status != "IN_PROGRESS":
            c.execute("UPDATE session SET status=? WHERE id=?", (status, game.id))


def saved_round(session_id):
    with transaction() as c:
        row = c.execute("SELECT * FROM office_rounds WHERE id=?", (session_id,)).fetchone()
        return dict(row, leaderboard=json.loads(row["leaderboard"])) if row else None


def solo_best(pid):
    with transaction() as c:
        scores = (row["score"] for record in c.execute(
            "SELECT leaderboard FROM office_rounds WHERE solo=1 AND status='FINISHED'"
        ) for row in json.loads(record["leaderboard"]) if row["id"] == pid)
        return max(scores, default=None)


def reset():
    with transaction() as c:
        c.execute("UPDATE session SET id=?,status='WAITING',started_at=NULL,ends_at=NULL,max_players=?,duration=?",
                  (str(uuid.uuid4()), capacity(), DURATION // 1000))
