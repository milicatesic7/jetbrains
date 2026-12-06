import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { io } from 'socket.io-client';

const AVATARS = ['🦊', '🐼', '🐸', '🦄', '🐙', '🐝', '🐧', '🐱'];
const EMPTY_PLAYER = { id: '', nickname: '', avatar: AVATARS[0] };

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem('intellij-kingdom-profile'));
    return saved?.id && saved?.nickname && saved?.avatar ? saved : null;
  } catch {
    return null;
  }
}

function newPlayerId() {
  return globalThis.crypto?.randomUUID?.()
    ?? `player-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, seconds || 0);
  const centiseconds = Math.floor(safeSeconds * 100);
  const minutes = Math.floor(centiseconds / 6000);
  const remainingSeconds = (centiseconds - minutes * 6000) / 100;
  return `${String(minutes).padStart(2, '0')}:${remainingSeconds.toFixed(2).padStart(5, '0')}`;
}

function App() {
  const socketRef = useRef(null);
  const params = new URLSearchParams(window.location.search);
  const autoJoinCode = (params.get('room') || '').toUpperCase();
  const fastMode = params.get('fast') === '1';
  const questEmbed = params.get('embed') === 'quest';
  const [profile, setProfile] = useState(loadProfile);
  const [draft, setDraft] = useState(() => profile || EMPTY_PLAYER);
  const [view, setView] = useState(() => profile ? 'world' : 'profile');
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState(null);
  const [roomCode, setRoomCode] = useState(autoJoinCode);
  const [joinCode, setJoinCode] = useState(autoJoinCode);
  const [boards, setBoards] = useState(null);
  const [playerState, setPlayerState] = useState(null);
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [clock, setClock] = useState(Date.now());
  const autoJoined = useRef(false);
  const profileRef = useRef(profile);
  const roomCodeRef = useRef(roomCode);
  const viewRef = useRef(view);
  profileRef.current = profile;
  roomCodeRef.current = roomCode;
  viewRef.current = view;

  useEffect(() => {
    const socket = io({ path: window.location.pathname.startsWith('/intellij/') ? '/intellij-socket/socket.io' : '/socket.io' });
    socketRef.current = socket;
    const onConnect = () => {
      setConnected(true);
      const currentProfile = profileRef.current;
      if (currentProfile) {
        socket.emit('profile:register', currentProfile);
        if (roomCodeRef.current && autoJoined.current && viewRef.current !== 'complete') {
          socket.emit('room:join', { ...currentProfile, code: roomCodeRef.current });
        }
      }
    };
    const onDisconnect = () => setConnected(false);
    const onProfile = (saved) => {
      setProfile((current) => {
        const sameProfile = current
          && current.id === saved.id
          && current.nickname === saved.nickname
          && current.avatar === saved.avatar
          && JSON.stringify(current.unlockedIslands || []) === JSON.stringify(saved.unlockedIslands || [])
          && JSON.stringify(current.completedIslands || []) === JSON.stringify(saved.completedIslands || []);
        if (sameProfile) return current;
        const updated = { ...current, ...saved };
        localStorage.setItem('intellij-kingdom-profile', JSON.stringify(updated));
        return updated;
      });
    };
    const onRoomState = (state) => {
      setRoom(state);
      setRoomCode(state.code);
      if (state.status === 'lobby') setView('lobby');
    };
    const onJoined = ({ code }) => {
      setRoomCode(code);
      autoJoined.current = true;
      setView('lobby');
    };
    const onGameStarted = ({ boards: nextBoards, startedAt }) => {
      setBoards(nextBoards);
      setClock(startedAt || Date.now());
      setRoom((current) => current ? { ...current, startedAt } : current);
      setMessage('');
      setView('game');
    };
    const onPlayerState = (state) => setPlayerState(state);
    const onProgress = (state) => setRoom(state);
    const onRoundCompleted = (event) => {
      if (event.playerId !== profileRef.current?.id || event.final) return;
      setMessage(`Inspection passed in ${event.seconds.toFixed(2)}s · next module loading…`);
    };
    const onCompleted = (gameResult) => {
      setResult(gameResult);
      setProfile((current) => {
        if (!current) return current;
        const unlockedIslands = [...new Set([...(current.unlockedIslands || []), 'intellij'])];
        const completedIslands = [...new Set([...(current.completedIslands || []), 'intellij'])];
        const updated = { ...current, unlockedIslands, completedIslands };
        localStorage.setItem('intellij-kingdom-profile', JSON.stringify(updated));
        return updated;
      });
      if (window.parent !== window) window.parent.postMessage({ type: 'jetbrains-quest:intellij-complete', result: gameResult }, window.location.origin);
      setView('complete');
    };
    const onError = ({ message: errorMessage }) => setMessage(errorMessage || 'Something went wrong. Please try again.');

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('profile:state', onProfile);
    socket.on('room:state', onRoomState);
    socket.on('room:joined', onJoined);
    socket.on('game:started', onGameStarted);
    socket.on('player:state', onPlayerState);
    socket.on('game:progress', onProgress);
    socket.on('round:completed', onRoundCompleted);
    socket.on('game:completed', onCompleted);
    socket.on('room:error', onError);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('profile:state', onProfile);
      socket.off('room:state', onRoomState);
      socket.off('room:joined', onJoined);
      socket.off('game:started', onGameStarted);
      socket.off('player:state', onPlayerState);
      socket.off('game:progress', onProgress);
      socket.off('round:completed', onRoundCompleted);
      socket.off('game:completed', onCompleted);
      socket.off('room:error', onError);
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  useEffect(() => {
    const socket = socketRef.current;
    if (profile && connected && autoJoinCode && !autoJoined.current && socket) {
      autoJoined.current = true;
      socket.emit('room:join', { ...profile, code: autoJoinCode });
    }
  }, [profile, connected, autoJoinCode]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, []);

  function saveProfile(event) {
    event.preventDefault();
    const nickname = draft.nickname.trim().slice(0, 18);
    if (!nickname) return setMessage('Add a nickname to join the adventure.');
    const nextProfile = { ...draft, id: draft.id || newPlayerId(), nickname };
    localStorage.setItem('intellij-kingdom-profile', JSON.stringify(nextProfile));
    setProfile(nextProfile);
    setDraft(nextProfile);
    setMessage('');
    if (!autoJoinCode) setView('world');
  }

  function createRoom() {
    if (!profile) return setView('profile');
    setMessage('');
    socketRef.current?.emit('room:create', { ...profile, fast: fastMode });
  }

  function joinRoom(event) {
    event?.preventDefault();
    if (!profile) return setView('profile');
    const code = joinCode.trim().toUpperCase();
    setMessage('');
    socketRef.current?.emit('room:join', { ...profile, code });
  }

  function startGame() {
    setMessage('');
    socketRef.current?.emit('room:start');
  }

  function tapTile(tileIndex) {
    if (playerState?.phase !== 'playing') return;
    socketRef.current?.emit('tile:tap', { tileIndex });
  }

  function returnToMap() {
    socketRef.current?.emit('room:leave');
    window.history.replaceState({}, '', window.location.pathname);
    setRoom(null);
    setBoards(null);
    setPlayerState(null);
    setResult(null);
    setMessage('');
    setRoomCode('');
    setJoinCode('');
    setView('world');
    autoJoined.current = true;
  }

  const myPlayer = room?.players?.find((player) => player.id === profile?.id);
  const currentBoard = boards?.[(playerState?.round || 1) - 1];
  const elapsed = myPlayer?.phase === 'finished' || myPlayer?.phase === 'complete'
    ? myPlayer.elapsedSeconds
    : Math.max(0, (clock - (room?.startedAt || clock)) / 1000);
  const selectedAvatar = draft.avatar || AVATARS[0];

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={returnToMap} aria-label="Return to IntelliJ Kingdom map">
          <span className="brand-mark">IJ</span>
          <span><strong>INTELLIJ</strong><small>KINGDOM</small></span>
        </button>
        <div className={`connection ${connected ? 'online' : ''}`}>
          <span />{connected ? 'Connected' : 'Connecting…'}
        </div>
      </header>

      {view === 'profile' && (
        <section className="center-stage">
          <div className="panel profile-panel">
            <p className="eyebrow">PLAYER SETUP · 01</p>
            <h1>First, meet your<br /><span className="accent">architect.</span></h1>
            <p className="muted">Choose a name and avatar so your friends can spot you in the lobby.</p>
            <div className="avatar-picker" aria-label="Choose an avatar">
              {AVATARS.map((avatar) => (
                <button key={avatar} className={selectedAvatar === avatar ? 'avatar-choice chosen' : 'avatar-choice'} onClick={() => setDraft((current) => ({ ...current, avatar }))} type="button">{avatar}</button>
              ))}
            </div>
            <form onSubmit={saveProfile} className="stack-form">
              <label htmlFor="nickname">YOUR NICKNAME</label>
              <input id="nickname" autoComplete="nickname" maxLength={18} placeholder="e.g. Byte Buddy" value={draft.nickname} onChange={(event) => setDraft((current) => ({ ...current, nickname: event.target.value }))} autoFocus />
              <button className="primary-button" type="submit">Let’s play <span>→</span></button>
            </form>
            {message && <p className="notice" role="alert">{message}</p>}
          </div>
        </section>
      )}

      {view === 'world' && (
        <section className="center-stage">
          <div className="world-card">
            <p className="eyebrow">EXPLORATION ISLAND · 04</p>
            <div className="kingdom-emblem">⌘</div>
            <h1>IntelliJ<br /><span className="accent">Kingdom</span></h1>
            <p className="muted">A three-round code inspection sprint. No coding experience needed — just a sharp eye.</p>
            <div className="island-status">
              <span className={`status-dot ${profile?.completedIslands?.includes('intellij') ? 'complete' : ''}`} />
              {profile?.completedIslands?.includes('intellij') ? 'Island completed' : 'Island locked · team up to unlock'}
            </div>
            <button className="primary-button wide" onClick={() => setView('island')}>Explore the island <span>→</span></button>
            {profile && <p className="profile-chip">{profile.avatar} {profile.nickname}</p>}
          </div>
        </section>
      )}

      {view === 'island' && (
        <section className="center-stage">
          <div className="panel island-panel">
            <button className="back-link" onClick={() => setView('world')}>← World map</button>
            <p className="eyebrow">INTELLIJ KINGDOM · CO-OP CHALLENGE</p>
            <h1>Smart Refactor<br /><span className="accent">Rush</span></h1>
            <p className="muted">Find duplicate modules, clear unused code, and leave the good code alone. Fastest total time takes the crown.</p>
            <div className="feature-row"><span>👥</span><div><strong>2–4 players</strong><small>Race on identical boards</small></div></div>
            <div className="feature-row"><span>⚡</span><div><strong>3 quick rounds</strong><small>Match pairs · clear unused · tap valid code</small></div></div>
            {autoJoinCode ? (
              <div className="join-qr-note"><span className="mini-spark">✦</span>Room {autoJoinCode} detected — join when you’re ready.</div>
            ) : (
              <div className="island-actions">
                <button className="primary-button" onClick={createRoom}>Create room <span>＋</span></button>
                <form className="join-form" onSubmit={joinRoom}>
                  <label htmlFor="room-code">HAVE A ROOM CODE?</label>
                  <div className="join-input-row">
                    <input id="room-code" maxLength={4} placeholder="IJ77" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} />
                    <button className="secondary-button" type="submit">Join</button>
                  </div>
                </form>
              </div>
            )}
            {message && <p className="notice" role="alert">{message}</p>}
            <p className="passport-note">Your island unlock is digital; passport stamps are collected at the booth.</p>
          </div>
        </section>
      )}

      {view === 'lobby' && (
        <section className="lobby-layout">
          <div className="panel lobby-main">
            <button className="back-link" onClick={returnToMap}>← Leave room</button>
            <p className="eyebrow">ROOM LOBBY · {room?.players?.length || 1}/4 PLAYERS</p>
            <h1>Assemble your<br /><span className="accent">refactor squad.</span></h1>
            <p className="muted">Share the code or let your teammate scan in. The race starts when at least two players are here.</p>
            <div className="room-code-block"><span>ROOM CODE</span><strong>{roomCode || room?.code || '····'}</strong></div>
            <div className="player-list">
              {(room?.players || []).map((player, index) => <div className="lobby-player" key={player.id}>
                <span className="player-avatar">{player.avatar}</span><div><strong>{player.nickname}{player.id === profile?.id ? ' (you)' : ''}</strong><small>{index === 0 ? 'Room creator' : 'Ready to refactor'}</small></div><i className="online-dot" />
              </div>)}
              {Array.from({ length: Math.max(0, 4 - (room?.players?.length || 0)) }, (_, index) => <div className="lobby-player waiting" key={`empty-${index}`}><span className="player-avatar">＋</span><div><strong>Waiting for player</strong><small>Share your room code</small></div></div>)}
            </div>
            <button className="primary-button wide" disabled={(room?.players?.filter((player) => player.connected).length || 0) < 2} onClick={startGame}>Start Refactor <span>→</span></button>
            {(room?.players?.length || 0) < 2 && <p className="helper-text">Need one more teammate before you can start.</p>}
            {message && <p className="notice" role="alert">{message}</p>}
          </div>
          <aside className="panel qr-panel">
            <p className="eyebrow">INSTANT JOIN</p>
            <div className="qr-frame"><QRCodeSVG value={`${window.location.origin}${questEmbed ? '/quest/intellij?room=' : '/?island=intellij&room='}${roomCode}`} size={192} bgColor="#ffffff" fgColor="#1e1f22" level="M" /></div>
            <h2>Scan to join</h2>
            <p className="muted">Open your camera and scan this code to enter the room.</p>
            <button className="text-button" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${questEmbed ? '/quest/intellij?room=' : '/?island=intellij&room='}${roomCode}`)}>Copy invite link</button>
          </aside>
        </section>
      )}

      {view === 'game' && currentBoard && playerState && (
        <section className="game-view">
          <div className="game-heading">
            <div><p className="eyebrow">SMART REFACTOR RUSH · ROOM {roomCode}</p><h1>Inspection <span className="accent">board</span></h1></div>
            <div className="elapsed-clock"><span>⏱</span>{formatTime(elapsed)}</div>
          </div>
          <div className="hud-strip">
            {(room?.players || []).map((player) => <div className={`hud-player ${player.id === profile?.id ? 'self' : ''}`} key={player.id}>
              <span className="hud-avatar">{player.avatar}</span><span className="hud-name">{player.nickname}{player.id === profile?.id ? ' · YOU' : ''}</span>
              <span className="hud-round">R{player.round || 1}/3</span><span className="hud-left">{player.id === profile?.id ? playerState.remaining : player.remaining} left</span>
              <span className="hud-time">{formatTime(player.phase === 'finished' || player.phase === 'complete' ? player.elapsedSeconds : elapsed)}</span>
            </div>)}
          </div>
          <div className="board-topline"><div><span className="round-pill">ROUND {playerState.round} / 3</span><h2>{['Quick Inspection', 'Module Cleanup', 'Full Project Refactor'][playerState.round - 1]}</h2></div><span className="remaining-count">{playerState.remaining} <small>issues left</small></span></div>
          <div className={`inspection-board ${playerState.phase === 'intermission' ? 'board-intermission' : ''}`} style={{ '--columns': currentBoard.columns }}>
            {currentBoard.tiles.map((tile, index) => {
              const tileState = playerState.tileStates[index];
              if (tileState === 'merged-hidden' || tileState === 'cleared') return null;
              const isSelected = playerState.selectedTile === index;
              const classes = ['code-tile', `tile-${tile.kind}`, `color-${tile.color}`];
              if (tileState === 'merged') classes.push('tile-merged');
              if (isSelected) classes.push('tile-selected');
              if (playerState.feedback?.tileIndex === index && playerState.feedback.kind === 'anchor') classes.push('tile-pulse');
              return <button key={tile.id} className={classes.join(' ')} onClick={() => tapTile(index)} disabled={playerState.phase !== 'playing'} aria-label={`${tile.name} tile`}>
                {tileState === 'merged' ? <><span className="tile-check">✓</span><strong>Refactored</strong></> : tileState === 'cleared' ? <span className="removed-mark">✓</span> : <><span className="tile-icon">{tile.icon}</span><strong>{tile.name}</strong>{tile.kind === 'duplicate' && <small>MODULE</small>}{tile.kind === 'unused' && <small>SAFE DELETE</small>}{tile.kind === 'anchor' && <small>VALID</small>}</>}
              </button>;
            })}
          </div>
          {playerState.phase === 'intermission' && <div className="intermission-overlay"><span className="pass-icon">✓</span><strong>Inspection passed!</strong><span>Loading next module…</span></div>}
          {playerState.phase === 'finished' && <div className="intermission-overlay"><span className="pass-icon">✓</span><strong>Project refactored!</strong><span>Waiting for your teammates…</span></div>}
          <div className="game-legend"><span><i className="legend-dot duplicate-dot" />Match duplicate modules</span><span><i className="legend-dot unused-dot" />Clear unused code</span><span><i className="legend-dot anchor-dot" />Valid code is safe</span></div>
          {message && <p className="game-message" aria-live="polite">{message}</p>}
        </section>
      )}

      {view === 'complete' && result && (
        <section className="center-stage">
          <div className="panel result-panel">
            <div className="confetti-mark">✦</div>
            <p className="eyebrow">ALL MODULES REFACTORED</p>
            <h1>IntelliJ Kingdom<br /><span className="accent">Island Unlocked!</span></h1>
            <p className="muted">Your whole squad unlocked the island. Show your World Map at the booth to collect a physical passport stamp.</p>
            <div className="standings">
              {result.standings.map((standing) => <div className={`standing-row ${standing.playerId === profile?.id ? 'standing-self' : ''}`} key={standing.playerId}>
                <span className="place-number">{String(standing.place).padStart(2, '0')}</span><span className="standing-avatar">{standing.avatar}</span><div className="standing-player"><strong>{standing.nickname}</strong><small>{standing.title}{!standing.finished ? ' · time limit' : ''}</small></div><span className="standing-time">{standing.totalSeconds.toFixed(2)}s</span>
              </div>)}
            </div>
            <button className="primary-button wide" onClick={returnToMap}>Return to World Map <span>→</span></button>
          </div>
        </section>
      )}
    </main>
  );
}

export default App;