import { storage } from '../../browser-storage.js';
import React, { useEffect, useRef, useState } from "react";
import tokenImage from "./python-token.svg";
import { QRCodeSVG } from "qrcode.react";
import { io } from "socket.io-client";
import { createRoomUrl, getRoomCodeFromSearch, needsProfileForRoomJoin } from "./room-link.js";

const SESSION_KEY = "pycharm-valley-session";
const PASSPORT_KEY = "pycharm-valley-passport";
const PROFILE_KEY = "pycharm-valley-profile";
const UNLOCKED_KEY = "pycharm-valley-unlocked";
const AVATARS = ["👩‍💻", "👨‍💻", "🧑‍💻", "🐍"];
const DIRECTIONS = [
  { direction: "up", label: "Move up", icon: "↑" },
  { direction: "left", label: "Move left", icon: "←" },
  { direction: "down", label: "Move down", icon: "↓" },
  { direction: "right", label: "Move right", icon: "→" },
];

function getPassportId() {
  const existing = storage.getItem(PASSPORT_KEY);
  if (existing) return existing;
  const id = globalThis.crypto?.randomUUID?.() ?? `passport-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  storage.setItem(PASSPORT_KEY, id);
  return id;
}

function getSession(sessionKey) {
  try {
    return JSON.parse(storage.getItem(sessionKey) || "null");
  } catch {
    return null;
  }
}

function getProfile() {
  try {
    const profile = JSON.parse(storage.getItem(PROFILE_KEY) || "null");
    return typeof profile?.nickname === "string" && profile.nickname.trim() ? profile : null;
  } catch {
    return null;
  }
}

function saveSession(result, sessionKey) {
  const nextSession = { roomCode: result.roomCode, role: result.role, resumeToken: result.resumeToken };
  storage.setItem(sessionKey, JSON.stringify(nextSession));
  const url = new URL(window.location.href);
  url.searchParams.set("island", "pycharm");
  url.searchParams.set("room", result.roomCode);
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  return nextSession;
}

function makeError(message) {
  return message instanceof Error ? message.message : String(message);
}

function formatTime(milliseconds) {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1_000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function DirectionControls({ onDirection }) {
  return (
    <div className="direction-pad" aria-label="Directional controls">
      {DIRECTIONS.map(({ direction, label, icon }) => (
        <button key={direction} className={`direction-button direction-${direction}`} type="button" aria-label={label} onClick={() => onDirection(direction)}>
          {icon}
        </button>
      ))}
    </div>
  );
}

export function Arena({ state, onDirection, role, solo = false }) {
  const pointerStart = useRef(null);
  const playerSnakes = state.players || {};
  const snakeParts = new Map();
  for (const [playerRole, player] of Object.entries(playerSnakes)) {
    player?.snake?.forEach((part, segment) => {
      snakeParts.set(part.row * state.columns + part.col, { role: playerRole, segment });
    });
  }
  const foodIndex = state.food ? state.food.row * state.columns + state.food.col : -1;

  function handlePointerDown(event) {
    pointerStart.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function handlePointerUp(event) {
    if (!pointerStart.current) return;
    const dx = event.clientX - pointerStart.current.x;
    const dy = event.clientY - pointerStart.current.y;
    pointerStart.current = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    onDirection(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  }

  return (
    <div className="arena-shell" onPointerDown={handlePointerDown} onPointerUp={handlePointerUp} onPointerCancel={() => { pointerStart.current = null; }}>
      <div className="arena-grid" role="img" aria-label="Snake duel game board. Swipe to steer your snake.">
        {Array.from({ length: state.rows * state.columns }, (_, index) => {
          const snake = snakeParts.get(index);
          const classes = [
            "arena-cell",
            snake ? `snake-${solo ? "yellow" : snake.role}` : "",
            snake?.segment === 0 ? "snake-head" : "",
            snake?.role === role ? "own-snake" : "",
          ].filter(Boolean).join(" ");
          return (
            <span className={classes} key={index}>
              {snake ? <span className="snake-glyph">●</span> : index === foodIndex ? <img className="food-glyph" src={tokenImage} alt="" draggable={false} /> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function ScoreBar({ players }) {
  return (
    <div className="score-bar" aria-label={`Blue ${players.blue?.score || 0} Python Tokens, Yellow ${players.yellow?.score || 0} Python Tokens`}>
      <div><i className="dot blue-dot" /> <span className="blue-text">BLUE</span> <b className="blue-text">{players.blue?.score || 0}</b></div>
      <div><span className="yellow-text">YELLOW</span> <b className="yellow-text">{players.yellow?.score || 0}</b> <i className="dot yellow-dot" /></div>
    </div>
  );
}

function Header({ onHome, connection }) {
  return (
    <header className="topbar">
      <button className="brand-button" type="button" onClick={onHome} aria-label="Return to Passport map">
        <span className="brand-mark">⌘</span>
        <span><strong>PyCharm Valley</strong><small>EXPLORER PASSPORT</small></span>
      </button>
      <span className={`connection-pill ${connection ? "is-connected" : ""}`}><i />{connection ? "LIVE LINK" : "RECONNECTING"}</span>
    </header>
  );
}

export function App({ quest } = {}) {
  const sessionKey = quest ? SESSION_KEY + "-quest" : SESSION_KEY;
  const [hasExistingPassport] = useState(() => Boolean(storage.getItem(PASSPORT_KEY)));
  const [passportId] = useState(() => quest?.passportId ?? getPassportId());
  const [profile, setProfile] = useState(getProfile);
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const autoJoinRoomRef = useRef("");
  const joinFromQrRef = useRef(null);
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [session, setSession] = useState(() => getSession(sessionKey));
  const [roomState, setRoomState] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestedRoom] = useState(() => getRoomCodeFromSearch(window.location.search));
  const [joinCode, setJoinCode] = useState(requestedRoom);
  const [nickname, setNickname] = useState("");
  const [avatar, setAvatar] = useState(AVATARS[0]);
  const [unlocked, setUnlocked] = useState(storage.getItem(UNLOCKED_KEY) === "true");

  async function joinRequestedRoom(client, roomCode) {
    if (!client?.connected || autoJoinRoomRef.current === roomCode) return;
    autoJoinRoomRef.current = roomCode;
    setBusy(true);
    setError("");
    try {
      const result = await client.emitWithAck("pycharm:join_room", { passportId, roomCode });
      if (!result.ok) throw new Error(result.error);
      setSession(saveSession(result, sessionKey));
      setRoomState(null);
    } catch (reason) {
      autoJoinRoomRef.current = "";
      setError(makeError(reason));
    } finally {
      setBusy(false);
    }
  }
  joinFromQrRef.current = joinRequestedRoom;

  function reportFinish(match) {
    if (!quest || !match) return;
    const role = getSession(sessionKey)?.role;
    storage.removeItem(sessionKey);
    quest.onComplete({ match, score: match[role]?.score });
  }

  useEffect(() => {
    const client = io({ path: quest?.socketPath, autoConnect: false, reconnection: true, reconnectionDelayMax: 2_000 });
    let awaitingResumeState = false;
    setSocket(client);
    client.on("connect", async () => {
      setConnected(true);
      const savedSession = getSession(sessionKey);
      const requestedRoom = getRoomCodeFromSearch(window.location.search);
      if (savedSession?.resumeToken && (!requestedRoom || requestedRoom === savedSession.roomCode)) {
        try {
          awaitingResumeState = true;
          const result = await client.emitWithAck("pycharm:resume", { ...savedSession, passportId });
          if (result.ok) {
            setSession(savedSession);
          } else {
            awaitingResumeState = false;
            storage.removeItem(sessionKey);
            setSession(null);
            setRoomState(null);
          }
        } catch {
          awaitingResumeState = false;
          setError("Could not restore the last game. Please try again.");
        }
        return;
      }
      if (!requestedRoom) return;
      if (!quest && needsProfileForRoomJoin({ roomCode: requestedRoom, profile: profileRef.current, hasPassport: hasExistingPassport, session: savedSession })) return;
      if (savedSession) {
        storage.removeItem(sessionKey);
        setSession(null);
        setRoomState(null);
      }
      joinFromQrRef.current?.(client, requestedRoom);
    });
    client.on("disconnect", () => setConnected(false));
    client.on("pycharm:state", (state) => {
      setRoomState(state);
      if (state.phase === "finished") {
        if (awaitingResumeState) reportFinish(state.results);
        setUnlocked(true);
        storage.setItem(UNLOCKED_KEY, "true");
      }
      awaitingResumeState = false;
    });
    client.on("pycharm:game_over", (result) => {
      if (result.completedIsland === "pycharm" && getSession(sessionKey)) reportFinish(result.results);
      setRoomState((previous) => previous ? { ...previous, phase: "finished", results: result.results } : previous);
      setUnlocked(true);
      storage.setItem(UNLOCKED_KEY, "true");
    });
    client.on("pycharm:error", (payload) => setError(payload?.message || "Something went wrong."));
    client.connect();
    return () => client.disconnect();
  }, [passportId]);

  useEffect(() => {
    function onKeyDown(event) {
      const directions = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };
      const direction = directions[event.key];
      if (!direction || !session) return;
      event.preventDefault();
      sendDirection(direction);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [session, socket]);

  async function createRoom() {
    if (!socket?.connected) return setError("Waiting for the live game connection. Try again in a moment.");
    setBusy(true);
    setError("");
    try {
      const result = await socket.emitWithAck("pycharm:create_room", { passportId });
      if (!result.ok) throw new Error(result.error);
      enterSession(result);
    } catch (reason) {
      setError(makeError(reason));
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom(event) {
    event?.preventDefault();
    if (!socket?.connected) return setError("Waiting for the live game connection. Try again in a moment.");
    setBusy(true);
    setError("");
    try {
      const result = await socket.emitWithAck("pycharm:join_room", { passportId, roomCode: joinCode.trim().toUpperCase() });
      if (!result.ok) throw new Error(result.error);
      enterSession(result);
    } catch (reason) {
      setError(makeError(reason));
    } finally {
      setBusy(false);
    }
  }

  function enterSession(result) {
    setSession(saveSession(result, sessionKey));
    setRoomState(null);
    setError("");
  }

  function createProfileAndJoin(event) {
    event.preventDefault();
    const nextProfile = { nickname: nickname.trim(), avatar };
    if (!nextProfile.nickname) return;
    storage.setItem(PROFILE_KEY, JSON.stringify(nextProfile));
    profileRef.current = nextProfile;
    setProfile(nextProfile);
    setError("");
    if (requestedRoom && socket?.connected) joinFromQrRef.current?.(socket, requestedRoom);
  }

  function sendDirection(direction) {
    if (socket?.connected && session) socket.emit("pycharm:input", { direction });
  }

  function returnToMap() {
    storage.removeItem(sessionKey);
    window.history.replaceState({}, "", quest ? window.location.pathname : "/");
    setSession(null);
    setRoomState(null);
    setError("");
  }

  const isHost = session?.role === "blue";
  const myColor = session?.role === "blue" ? "Blue" : "Yellow";
  const qrUrl = session ? createRoomUrl(window.location.origin, session.roomCode, quest ? window.location.pathname : "/") : "";
  const needsProfile = !quest && needsProfileForRoomJoin({ roomCode: requestedRoom, profile, hasPassport: hasExistingPassport, session });

  return (
    <main className="app-shell">
      <Header onHome={returnToMap} connection={connected} />
      {error && <div className="error-banner" role="alert"><span>!</span>{error}<button type="button" aria-label="Dismiss" onClick={() => setError("")}>×</button></div>}

      {!session && needsProfile && (
        <section className="profile-view">
          <div className="profile-card">
            <span className="eyebrow">PYCHARM VALLEY · ROOM {requestedRoom}</span>
            <h1>Set up your <span>explorer.</span></h1>
            <p>Choose a nickname and avatar before joining your partner’s room.</p>
            <form className="profile-form" onSubmit={createProfileAndJoin}>
              <label htmlFor="explorer-nickname">NICKNAME</label>
              <input id="explorer-nickname" value={nickname} onChange={(event) => setNickname(event.target.value.slice(0, 24))} placeholder="e.g. Ada Lovelace" maxLength={24} autoComplete="nickname" required />
              <fieldset className="avatar-picker">
                <legend>CHOOSE AN AVATAR</legend>
                <div>{AVATARS.map((option) => <button key={option} type="button" className={avatar === option ? "avatar-choice is-selected" : "avatar-choice"} aria-label={`Choose avatar ${option}`} aria-pressed={avatar === option} onClick={() => setAvatar(option)}>{option}</button>)}</div>
              </fieldset>
              <button className="primary-button profile-submit" type="submit" disabled={busy || !nickname.trim()}>{busy ? "Joining room…" : "Create profile & Join Room"}<span>↗</span></button>
            </form>
          </div>
        </section>
      )}

      {!session && !needsProfile && (
        <section className="map-view">
          <div className="map-heading">
            <span className="eyebrow">YOUR NEXT STOP</span>
            <h1>Choose your <span>island.</span></h1>
            <p>Explore together and unlock new destinations in your passport.</p>
          </div>
          <article className="island-card">
            <div className="island-art" aria-hidden="true"><span className="art-orbit orbit-one" /><span className="art-orbit orbit-two" /><span className="art-cube">⌘</span><span className="art-code">def explore():</span></div>
            <div className="island-content">
              <div className="island-meta"><span className="available-tag"><i /> {unlocked ? "✓ ISLAND UNLOCKED" : "ISLAND 01 · AVAILABLE"}</span></div>
              <h2>PyCharm Valley</h2>
              <p>Pair up and claim the code arena. Two explorers, one shared unlock.</p>
              <div className="room-actions">
                <button className="primary-button" type="button" onClick={createRoom} disabled={busy || !connected}>{busy ? "Connecting…" : "Create Room"}<span>↗</span></button>
                <form className="join-form" onSubmit={joinRoom}>
                  <label htmlFor="room-code">HAVE A ROOM CODE?</label>
                  <div className="join-row"><input id="room-code" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase().slice(0, 4))} placeholder="PY42" maxLength={4} autoComplete="off" /><button type="submit" disabled={busy || !connected || joinCode.length !== 4}>Join</button></div>
                </form>
              </div>
            </div>
          </article>
          <div className="map-footnote"><span>01 / 06 ISLANDS</span><span>YOUR PASSPORT · {passportId.slice(0, 8).toUpperCase()}</span></div>
        </section>
      )}

      {session && !roomState && (
        <section className="loading-view"><span className="loader" /><p>Reconnecting to room <b>{session.roomCode}</b>…</p><button className="text-button" type="button" onClick={returnToMap}>Return to map</button></section>
      )}

      {session && roomState?.phase === "waiting" && (
        <section className="waiting-view">
          <div className="view-kicker">PYCHARM VALLEY <span>·</span> ROOM LOBBY</div>
          <div className="waiting-card">
            <div className="waiting-copy"><span className="eyebrow">{isHost ? "YOU'RE THE HOST" : "YOU'RE IN"}</span><h1>Ready to <span>pair?</span></h1><p>Share this room code with your partner. The game starts as soon as they join.</p><div className="room-code-block"><span>ROOM CODE</span><strong>{session.roomCode}</strong><button type="button" onClick={() => navigator.clipboard?.writeText(session.roomCode)}>Copy code</button></div><div className="player-slots"><div><i className="slot-dot blue-dot" /><span><b>PLAYER 1 · BLUE SNAKE</b><small>{roomState.players.blue?.connected ? "HOST · CONNECTED" : "HOST · RECONNECTING"}</small></span><strong>{roomState.players.blue?.connected ? "READY" : "…"}</strong></div><div><i className="slot-dot yellow-dot" /><span><b>PLAYER 2 · YELLOW SNAKE</b><small>{roomState.players.yellow?.connected ? "GUEST · CONNECTED" : "WAITING FOR GUEST"}</small></span><strong>{roomState.players.yellow?.connected ? "READY" : "…"}</strong></div></div></div>
            <div className="qr-panel"><div className="qr-frame"><QRCodeSVG value={qrUrl} size={188} bgColor="#ffffff" fgColor="#202127" level="M" /></div><span>SCAN TO JOIN</span><small>Open your camera and scan this code</small></div>
          </div>
          <button className="text-button back-link" type="button" onClick={returnToMap}>← Leave room</button>
        </section>
      )}

      {session && roomState && ["countdown", "playing"].includes(roomState.phase) && (
        <section className="game-view">
          <div className="game-heading"><div><span className="view-kicker">PYCHARM VALLEY <span>·</span> SNAKE DUEL</span><h1>Snake <span>Game</span></h1></div><div className="timer-block"><span>{roomState.phase === "countdown" ? "STARTING IN" : "TIME REMAINING"}</span><strong className={roomState.remainingMs < 10_000 ? "timer-danger" : ""}>{roomState.phase === "countdown" ? `00:0${roomState.countdown}` : formatTime(roomState.remainingMs)}</strong></div></div>
          <ScoreBar players={roomState.players} />
          <div className="arena-card">
            <div className="arena-caption"><span><i className="live-dot" /> LIVE GAME <span className="caption-sep">/</span> {roomState.rows} × {roomState.columns}</span><span className={`you-playing you-${session.role}`}>YOU · {myColor.toUpperCase()}</span></div>
            <div className="arena-viewport"><Arena state={roomState} onDirection={sendDirection} role={session.role} />{roomState.phase === "countdown" && <div className="countdown-overlay"><span>{roomState.countdown > 0 ? roomState.countdown : "GO!"}</span><small>GET READY</small></div>}{roomState.runBanner && <div className="run-banner">GO!</div>}</div>
            <div className="arena-footer"><span><i className="dot blue-dot" /> HOST · BLUE <b>{roomState.players.blue?.score || 0} TOKENS</b></span><span><i className="dot yellow-dot" /> GUEST · YELLOW <b>{roomState.players.yellow?.score || 0} TOKENS</b></span></div>
          </div>
          <div className="control-row"><div className="swipe-tip"><span>↕</span><p><b>SWIPE ANYWHERE</b><small>Use the arrows for one-handed play</small></p></div><DirectionControls onDirection={sendDirection} /></div>
        </section>
      )}

      {session && roomState?.phase === "finished" && roomState.results && (
        <section className="results-view">
          <div className="view-kicker">GAME OVER</div>
          <div className="results-heading"><span className="result-check">✓</span><h1>Nice game, <span>pair.</span></h1><p>Both players unlock the island, no matter the score.</p></div>
          <div className="result-card"><div className="result-scores"><div><span className="result-color blue-text">BLUE SCORE</span><strong className="blue-text">{roomState.results.blue.score}</strong><small>PYTHON TOKENS</small><span className="badge blue-badge">{roomState.results.blue.badge}</span></div><div className="result-vs">VS</div><div><span className="result-color yellow-text">YELLOW SCORE</span><strong className="yellow-text">{roomState.results.yellow.score}</strong><small>PYTHON TOKENS</small><span className="badge yellow-badge">{roomState.results.yellow.badge}</span></div></div><div className="island-unlocked"><span><b>PYCHARM VALLEY ISLAND UNLOCKED!</b><small>Show your unlocked island at the booth to receive an ink stamp on your paper passport.</small></span></div></div>
          <button className="primary-button return-button" type="button" onClick={returnToMap}>Return to World Map <span>↗</span></button>
        </section>
      )}
      <footer className="site-footer"><span>BUILT FOR THE LOVE OF CLEAN CODE</span><span>PYCHARM VALLEY <i>✦</i> 2026</span></footer>
    </main>
  );
}

