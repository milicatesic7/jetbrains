import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { io } from 'socket.io-client';
import { AdminGame, Avatar, DisplayGame, MobileGame } from './game/GameViews';
import { makeClock, type Send, type Session, type Snapshot } from './game/state';
import { AVATARS, AVATAR_IDS } from './game/identity';
import { useAudio } from './audio/AudioContext';
import jetbrainsLogo from './images/jetbrains.png';
import islandMap from './images/lockedmapa.png';

const API = import.meta.env.VITE_API_URL || (location.protocol + '//' + location.hostname + ':8000');
const view = location.pathname === '/join' ? 'player' : location.pathname === '/admin' ? 'admin' : 'display';

function load(storage: Storage, key: string) {
  try { return storage.getItem(key) || ''; } catch { return ''; }
}
function save(storage: Storage, key: string, value: string) {
  try { storage.setItem(key, value); } catch { /* The current tab can still play. */ }
}
function credential() {
  // getRandomValues also works on LAN HTTP origins.
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), value => value.toString(16).padStart(2, '0')).join('');
}

export default function App() {
  const audio = useAudio();
  const previousSnapshot = useRef<Snapshot | null>(null);
  const previousError = useRef('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [url, setUrl] = useState('');
  const [nick, setNick] = useState('');
  const [avatar, setAvatar] = useState('');
  const [token, setToken] = useState(() => load(sessionStorage, 'quest-admin'));
  const [err, setErr] = useState('');
  const [joining, setJoining] = useState(false);
  const [online, setOnline] = useState(false);
  const [serverUnavailable, setServerUnavailable] = useState(false);
  const [clock] = useState(makeClock);
  const joiningRef = useRef(false);
  const identity = useRef(load(localStorage, 'quest-player'));
  const adminToken = useRef(token);
  const socket = useRef<ReturnType<typeof io> | null>(null);
  const session = snapshot?.session;
  const game = snapshot?.game && { ...snapshot.game, server_now: snapshot.server_now };
  const playerId = snapshot?.player_id;
  const me = session?.players.find(player => player.id === playerId);
  const reservedAvatars = new Set((session?.players || [])
    .filter(player => player.id !== (playerId || identity.current)).map(player => player.avatar));
  const selectedAvatar = AVATAR_IDS.includes(avatar as (typeof AVATAR_IDS)[number]) && !reservedAvatars.has(avatar)
    ? avatar : '';
  useEffect(() => {
    const previous = previousSnapshot.current;
    previousSnapshot.current = snapshot;
    if (!previous || !snapshot) return;
    const before = previous.game; const after = snapshot.game;
    if (!before && after) audio.play('game');
    else if (before && after && before.phase !== after.phase) {
      if (after.phase === 'FINISHED') audio.play('success');
      else if (after.phase === 'INTERRUPTED') audio.play('error');
      else if (after.phase === 'QUESTION') audio.play('challenge');
      else if (after.phase === 'FINAL_RUSH') audio.play('unlock');
      else audio.play('notification');
    }
    if (before && after && after.offices.some(office => office.score > (before.offices.find(old => old.id === office.id)?.score ?? office.score))) audio.play('collect');
    if (snapshot.session.players.length > previous.session.players.length) audio.play('notification');
  }, [snapshot, audio]);

  useEffect(() => {
    if (err && err !== previousError.current) audio.play('error');
    previousError.current = err;
  }, [err, audio]);

  function subscribe() {
    if (socket.current?.connected) {
      socket.current.emit('game:request_state', {
        view, player_id: view === 'player' ? identity.current : undefined,
        token: view === 'admin' ? adminToken.current : undefined,
      });
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetch(API + '/api/config').then(response => response.json())
      .then(config => { if (!cancelled) setUrl(config.app_url.replace(/\/+$/, '') + '/join'); })
      .catch(() => { if (!cancelled) setErr('Could not load the game QR code.'); });
    const connection = io(API, { autoConnect: false, reconnection: true });
    socket.current = connection;
    const sync = () => {
      if (!connection.connected) return;
      const start = performance.now();
      connection.timeout(2000).emit('game:clock', (error: Error | null, timestamp: number) => {
        if (!error) clock.sync(timestamp, start, performance.now());
      });
    };
    connection.on('connect', () => {
      setOnline(true);
      setServerUnavailable(false);
      sync();
      subscribe();
    });
    connection.on('disconnect', () => {
      setOnline(false);
      setServerUnavailable(true);
    });
    connection.on('connect_error', () => setServerUnavailable(true));
    connection.on('game:state', (data: Snapshot) => {
      clock.seed(data.server_now);
      setSnapshot(data);
    });
    connection.on('session:reset', () => setErr(''));
    connection.connect();
    const timer = window.setInterval(sync, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      connection.disconnect();
      socket.current = null;
    };
  }, [clock]);

  async function retryConnection() {
    setErr('');
    setServerUnavailable(false);
    try {
      const response = await fetch(API + '/api/config');
      const config = await response.json();
      if (typeof config.app_url === 'string') setUrl(config.app_url.replace(/\/+$/, '') + '/join');
    } catch {
      setErr('Could not load the game connection information.');
    }
    socket.current?.connect();
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    if (joiningRef.current || !nick.trim()) return;
    joiningRef.current = true;
    setJoining(true);
    setErr('');
    try {
      identity.current ||= credential();
      save(localStorage, 'quest-player', identity.current);
      const response = await fetch(API + '/api/players', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nick.trim(), avatar: selectedAvatar, player_id: identity.current }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Unable to join.');
      identity.current = data.player_id;
      save(localStorage, 'quest-player', identity.current);
      subscribe();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to join.');
    } finally {
      joiningRef.current = false;
      setJoining(false);
    }
  }

  async function organizer(action: string) {
    setErr('');
    try {
      const response = await fetch(API + '/api/admin/' + action, {
        method: 'POST', headers: { 'X-Admin-Token': token },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Organizer action failed.');
      adminToken.current = token;
      save(sessionStorage, 'quest-admin', token);
      subscribe();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Organizer action failed.');
    }
  }

  const send: Send = (event, fields) => {
    if (!socket.current?.connected || !game) return;
    socket.current.timeout(2500).emit(event, { sessionId: game.session_id, ...fields },
      (error: Error | null, result?: { ok: boolean; message?: string }) => {
        if (event === 'bug:hit') return;
        setErr(error ? 'Action could not be confirmed.' : result?.ok ? '' : result?.message || 'Action unavailable.');
      });
  };

  if (view === 'player') return <main className={'mobile' + (game && me ? ' game-shell' : ' join-page') +
    (game && me && game.phase !== 'FINISHED' && game.phase !== 'INTERRUPTED' ? ' active-game' : '')}>
    <Brand />
    {!game && session?.status === 'WAITING' && <IslandIntro compact />}
    <section className="card join-card">
      {!game && <ConnectionNotice online={online} unavailable={serverUnavailable} onRetry={retryConnection} />}
      {game && me ? <MobileGame game={game} playerId={me.id} clock={clock} send={send} /> :
        me ? <>
          <Avatar player={me} /><p className="entry-kicker">YOUR OFFICE IS READY</p><h1>Welcome, {me.nickname}!</h1>
          <p>Waiting for the organizer to start Air Office Rush.</p>
          <p className="muted">{session?.players.length} / {session?.max_players} players in lobby</p>
        </> : session?.status === 'WAITING' ? <>
          <p className="entry-kicker">PLAYER ENTRY</p><h1>Enter the office</h1>
          <p className="join-intro">Hunt bugs. Help Junie.</p>
          <form onSubmit={join}>
            <label>Nickname<input autoFocus required maxLength={24} value={nick} onChange={e => setNick(e.target.value)} placeholder="Your name" /></label>
            <p className="picker-label">Choose your Codee</p>
            <div className="avatar-picker" role="group" aria-label="Choose your Codee">
              {AVATAR_IDS.map(color => {
                const taken = reservedAvatars.has(color);
                const identity = AVATARS[color];
                return <button type="button" key={color} aria-label={identity.name + (taken ? ', in use' : '')}
                  aria-pressed={color === selectedAvatar} disabled={taken}
                  className={'avatar-choice' + (color === selectedAvatar ? ' selected' : '') + (taken ? ' taken' : '')}
                  style={{ '--choice-color': identity.color } as CSSProperties}
                  onClick={() => setAvatar(color)}>
                  <img src={identity.image} alt="" /><span>{identity.name}</span>{taken && <small>IN USE</small>}
                </button>;
              })}
            </div>
            {reservedAvatars.size >= AVATAR_IDS.length && <p className="muted">All six Codees are in use. Ask the organizer to open another lobby.</p>}
            <button className="primary" type="submit" disabled={joining || !online || !selectedAvatar || reservedAvatars.size >= AVATAR_IDS.length}>
              {joining ? 'JOINING…' : 'ENTER THE OFFICE'}
            </button>
          </form>
        </> : session ? <><h1>Lobby closed</h1><p>Ask the organizer when the next round starts.</p></> :
          <><p className="entry-kicker">CONNECTING</p><h1>Opening the office…</h1>
            <p>We’re checking the game server. Your lobby will appear here shortly.</p></>}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
    {!game && session?.status === 'WAITING' &&
      <PlayerList session={session} emptyMessage="Be the first to join the office." className="lobby-roster" />}
  </main>;

  if (view === 'admin') return <main className="container">
    <Brand />
    <header className="heading"><h1>Admin dashboard</h1><Status value={game?.phase || session?.status} /></header>
    <section className="panel">
      <label>Admin access token<input type="password" value={token} onChange={event => {
        setToken(event.target.value);
        adminToken.current = event.target.value;
      }} onBlur={subscribe} placeholder="Enter token" /></label>
      <div className="stats"><strong>{session?.players.length || 0}<small> / {session?.max_players || 6} players</small></strong>
        {session && <span>Session ID <code>{session.id.slice(0, 8)}</code></span>}</div>
      <div className="actions">
        <button disabled={!online || session?.status !== 'WAITING' || !session.players.length} onClick={() => organizer('start')}>START GAME</button>
        <button className="secondary" disabled={!online || session?.status !== 'IN_PROGRESS'} onClick={() => confirm('End this game?') && organizer('end')}>END GAME</button>
        <button className="danger" disabled={!online} onClick={() => confirm('Reset the lobby for a new round?') && organizer('reset')}>RESET SESSION</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
    </section>
    {game ? <AdminGame game={game} clock={clock} /> : <PlayerList session={session} />}
  </main>;

  const inRound = game && (game.phase === 'PLAYING' || game.phase === 'QUESTION' || game.phase === 'FINAL_RUSH');
  return <main className={'container display' + (game ? ' game-shell' : '') + (inRound ? ' in-round' : '')}>
    <Brand />
    {game ? <DisplayGame game={game} clock={clock} /> : <>
      <section className="entry-panel">
        <div className="entry-copy">
          <h1>Air Office <span>Rush</span></h1>
          <p className="mission-line">Hunt bugs. Help Junie.</p>
          <ConnectionNotice online={online} unavailable={serverUnavailable} onRetry={retryConnection} />
          <a className="primary entry-action" href={url || '/join'}>Join the game <span aria-hidden="true">→</span></a>
        </div>
        <div className="entry-qr-panel">
          <p className="entry-kicker">PLAYER ENTRY</p>
          <h2>Scan to join the lobby</h2>
          <div className="qr">{url ? <QRCodeSVG value={url} size={220} level="H" marginSize={4} /> : <span>Loading…</span>}</div>
          <p className="entry-qr-hint">Scan with your phone to join.</p>
        </div>
      </section>
      <PlayerList session={session} />
      <p className="hint entry-hint">Waiting for the organizer to start the rush.</p>
    </>}
    {err && <p className="error" role="alert">{err}</p>}
  </main>;
}

function IslandIntro({ compact = false }: { compact?: boolean }) {
  return <section className={'island-intro' + (compact ? ' compact' : '')} aria-labelledby="island-title">
    <div className="island-copy">
      <p className="entry-kicker">YOUR ADVENTURE BEGINS</p>
      <h2 id="island-title">WELCOME TO THE JETBRAINS AIR ISLAND</h2>
      <p>Your journey starts here! Explore the world of JetBrains Air, discover how AI coding agents can work alongside developers, and get ready to hunt bugs.</p>
      <strong>THIS IS JUST THE BEGINNING</strong>
      <p>Your adventure starts on the first island. More islands are waiting to be discovered as your journey continues!</p>
    </div>
    <figure className="island-map-frame"><img src={islandMap} alt="Pixel-art map of the JetBrains Air island world, showing the starting island and unexplored islands" /></figure>
  </section>;
}

function Brand() {
  return <div className="brand"><img className="brand-logo" src={jetbrainsLogo} alt="JetBrains" />
    <span className="brand-copy"><strong>AIR OFFICE RUSH</strong></span></div>;
}
function Status({ value }: { value?: string }) {
  return <span className={'status ' + (value || 'WAITING')}>{value || 'CONNECTING'}</span>;
}
function ConnectionNotice({ online, unavailable, onRetry }: {
  online: boolean; unavailable: boolean; onRetry: () => void;
}) {
  return <div className={'connection-notice' + (online ? ' connected' : unavailable ? ' unavailable' : '')} role="status" aria-live="polite">
    <span className="connection-dot" />
    <div><strong>{online ? 'GAME CONNECTED' : unavailable ? 'CONNECTION UNAVAILABLE' : 'CONNECTING'}</strong>
      <small>{online ? 'Ready to play' : unavailable ? 'Check your connection and retry' : 'Getting the game ready'}</small></div>
    {!online && unavailable && <button type="button" className="secondary retry-button" onClick={onRetry}>Retry</button>}
  </div>;
}
function PlayerList({ session, emptyMessage = 'No players yet. Scan the QR code to join.', className = '' }: {
  session?: Session; emptyMessage?: string; className?: string;
}) {
  return <section className={'panel roster-panel ' + className}>
    <div className="panel-title"><h2>Players</h2><span>{session?.players.length || 0} joined</span></div>
    <div className="players">{session?.players.map(player => <div className="player" key={player.id}>
      <Avatar player={player} /><b>{player.nickname}</b>
      <i className={player.connected ? 'online' : 'offline'} aria-label={player.connected ? 'Connected' : 'Disconnected'} />
    </div>)}
      {!session?.players.length && <p className="muted">{emptyMessage}</p>}
    </div>
  </section>;
}



