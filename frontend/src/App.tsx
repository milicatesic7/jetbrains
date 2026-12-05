import { useEffect, useRef, useState, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { io } from 'socket.io-client';
import { AdminGame, Avatar, DisplayGame, MobileGame } from './game/GameViews';
import { makeClock, type Send, type Session, type Snapshot } from './game/state';

const API = import.meta.env.VITE_API_URL || (location.protocol + '//' + location.hostname + ':8000');
const colors = ['blue', 'coral', 'green', 'violet', 'amber'];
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
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [url, setUrl] = useState('');
  const [nick, setNick] = useState('');
  const [avatar, setAvatar] = useState('blue');
  const [token, setToken] = useState(() => load(sessionStorage, 'quest-admin'));
  const [err, setErr] = useState('');
  const [joining, setJoining] = useState(false);
  const [online, setOnline] = useState(false);
  const [clock] = useState(makeClock);
  const joiningRef = useRef(false);
  const identity = useRef(load(localStorage, 'quest-player'));
  const adminToken = useRef(token);
  const socket = useRef<ReturnType<typeof io> | null>(null);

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
      sync();
      subscribe();
    });
    connection.on('disconnect', () => setOnline(false));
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
        body: JSON.stringify({ nickname: nick.trim(), avatar, player_id: identity.current }),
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

  const session = snapshot?.session;
  const game = snapshot?.game && { ...snapshot.game, server_now: snapshot.server_now };
  const playerId = snapshot?.player_id;
  const me = session?.players.find(player => player.id === playerId);
  const send: Send = (event, fields) => {
    if (!socket.current?.connected || !game) return;
    socket.current.timeout(2500).emit(event, { sessionId: game.session_id, ...fields },
      (error: Error | null, result?: { ok: boolean; message?: string }) => {
        if (event === 'bug:hit') return;
        setErr(error ? 'Action could not be confirmed.' : result?.ok ? '' : result?.message || 'Action unavailable.');
      });
  };

  if (view === 'player') return <main className={'mobile' + (game && me ? ' game-shell' : '')}>
    <Brand />
    <section className="card">
      {!online && <p role="status">Connecting to the game server…</p>}
      {game && me ? <MobileGame game={game} playerId={me.id} clock={clock} send={send} /> :
        me ? <>
          <Avatar player={me} /><h1>Welcome, {me.nickname}!</h1>
          <p>Waiting for the organizer to start Air Office Rush.</p>
          <p className="muted">{session?.players.length} / {session?.max_players} players in lobby</p>
        </> : session?.status === 'WAITING' ? <>
          <h1>Join Air Office Rush</h1>
          <form onSubmit={join}>
            <label>Nickname<input autoFocus required maxLength={24} value={nick} onChange={e => setNick(e.target.value)} placeholder="Your name" /></label>
            <p>Choose a color</p>
            <div className="colors">{colors.map(color => <button type="button" key={color} aria-label={color}
              aria-pressed={color === avatar} className={'swatch ' + (color === avatar ? 'chosen' : '')}
              data-color={color} onClick={() => setAvatar(color)} />)}</div>
            <button className="primary" type="submit" disabled={joining || !online}>{joining ? 'JOINING…' : 'JOIN GAME'}</button>
          </form>
        </> : session && <><h1>Lobby closed</h1><p>Ask the organizer when the next round starts.</p></>}
      {err && <p className="error" role="alert">{err}</p>}
    </section>
  </main>;

  if (view === 'admin') return <main className="container">
    <Brand />
    <header className="heading"><h1>Admin dashboard</h1><Status value={game?.phase || session?.status} /></header>
    <section className="panel">
      <label>Admin access token<input type="password" value={token} onChange={event => {
        setToken(event.target.value);
        adminToken.current = event.target.value;
      }} onBlur={subscribe} placeholder="Enter token" /></label>
      <div className="stats"><strong>{session?.players.length || 0}<small> / {session?.max_players || 12} players</small></strong>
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

  const inRound = game && (game.phase === 'PLAYING' || game.phase === 'QUESTION');
  return <main className={'container display' + (game ? ' game-shell' : '') + (inRound ? ' in-round' : '')}>
    <Brand />
    {game ? <DisplayGame game={game} clock={clock} /> : <>
      <header className="heading"><h1>Air Office Rush</h1><Status value={session?.status} /></header>
      <section className="hero">
        <div><h2>Scan the QR code<br />to join the game!</h2>
          <p>Connect to the event Wi-Fi, then scan with your phone camera.</p>
          <div className="count"><b>{session?.players.length || 0}</b><span>of {session?.max_players || 12} players</span></div></div>
        <div className="qr">{url ? <QRCodeSVG value={url} size={220} level="H" marginSize={4} /> : <span>Loading QR…</span>}<small>{url}</small></div>
      </section>
      <PlayerList session={session} />
      <p className="hint">Waiting for the organizer to start</p>
    </>}
    {err && <p className="error" role="alert">{err}</p>}
  </main>;
}

function Brand() {
  return <div className="brand"><span className="mark">JB</span> JETBRAINS QUEST</div>;
}
function Status({ value }: { value?: string }) {
  return <span className={'status ' + (value || 'WAITING')}>{value || 'CONNECTING'}</span>;
}
function PlayerList({ session }: { session?: Session }) {
  return <section className="panel">
    <div className="panel-title"><h2>Players</h2><span>{session?.players.length || 0} joined</span></div>
    <div className="players">{session?.players.map(player => <div className="player" key={player.id}>
      <Avatar player={player} /><b>{player.nickname}</b>
      <i className={player.connected ? 'online' : 'offline'} aria-label={player.connected ? 'Connected' : 'Disconnected'} />
    </div>)}
      {!session?.players.length && <p className="muted">No players yet. Scan the QR code to join.</p>}
    </div>
  </section>;
}
