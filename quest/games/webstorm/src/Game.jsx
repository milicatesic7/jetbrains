import { storage } from '../../browser-storage.js';
import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { io } from 'socket.io-client';
import { ROUND_DIFFICULTIES } from '../server/game.js';

const PLAYER_ID_KEY = 'webstorm-player-id';
const PLAYER_NAME_KEY = 'webstorm-player-name';
const UNLOCKED_KEY = 'webstorm-island-unlocked';
const AVATAR_COLORS = ['#3574f0', '#00aeb8', '#b26df2', '#ef9651', '#48a978', '#d86488'];

function getPlayerId() {
  let id = storage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = globalThis.crypto?.randomUUID?.() ?? `player-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    storage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

function initials(name) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'WE';
}

function PlayerAvatar({ player, size = 'normal' }) {
  const colorIndex = Math.max(0, player?.id?.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0) ?? 0) % AVATAR_COLORS.length;
  return (
    <span className={`avatar avatar-${size}`} style={{ '--avatar-color': AVATAR_COLORS[colorIndex] }}>
      {player?.avatar ?? initials(player?.name ?? 'Web Explorer')}
    </span>
  );
}

function IslandMark({ small = false }) {
  return (
    <span className={`island-mark${small ? ' island-mark-small' : ''}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

const BLOCK_ICONS = {
  header: 'M2 3h12v3H2zM2 8h8v1H2zM2 11h5v1H2z',
  navigation: 'M2 3h12v2H2zM2 7h12v2H2zM2 11h12v2H2z',
  hero: 'M2 2h12v12H2z M4 11h8L9 7l-2 3-1-1z M5 5h2v2H5z',
  feature: 'M7 1h2v5h5v2H9v6H7V8H2V6h5z',
  sidebar: 'M2 2h4v12H2zM8 2h6v2H8zM8 6h6v2H8zM8 10h6v2H8z',
  action: 'M2 5h12v6H2z M6 7v2h4V7z',
  card: 'M2 2h12v12H2z M4 4h8v4H4z M4 10h5v2H4z',
  'card-alt': 'M2 2h12v12H2z M4 4h4v5H4z M10 4h2v5h-2z M4 11h8v1H4z',
  content: 'M2 3h12v2H2zM2 7h10v2H2zM2 11h7v2H2z',
  footer: 'M2 4h7v1H2zM2 7h10v1H2zM2 10h12v3H2z',
};

function Block({ block, compact = false, showSize = false }) {
  return (
    <span className={`layout-block block-${block.type}${compact ? ' block-compact' : ''}`}>
      {compact && <svg className="block-icon" viewBox="0 0 16 16" aria-hidden="true">
        <path fill="currentColor" fillRule="evenodd" d={BLOCK_ICONS[block.type]} />
      </svg>}
      <span className="block-label">{block.label}</span>
      {showSize && <small className="block-size">{block.columnSpan}×{block.rowSpan}</small>}
    </span>
  );
}

function TargetGrid({ blocks }) {
  return (
    <div className="target-grid" aria-label="Target layout mockup">
      {blocks.map((block) => (
        <div
          className="target-cell"
          role="img"
          aria-label={block.label}
          key={block.id}
          style={{
            gridColumn: `${(block.slot % 4) + 1} / span ${block.columnSpan}`,
            gridRow: `${Math.floor(block.slot / 4) + 1} / span ${block.rowSpan}`,
          }}
        >
          <Block block={block} compact />
        </div>
      ))}
    </div>
  );
}

function MapScreen({
  name,
  setName,
  unlocked,
  selectedIsland,
  setSelectedIsland,
  roomCode,
  setRoomCode,
  onCreate,
  onJoin,
  connected,
  error,
}) {
  return (
    <main className="map-screen">
      <header className="site-header">
        <div className="brand-lockup"><IslandMark small /><span>ISLAND<br />EXPLORER</span></div>
        <div className="profile-chip"><span className="online-dot" />{name || 'Web Explorer'}<span className="profile-chevron">⌄</span></div>
      </header>

      <section className="map-intro">
        <div className="eyebrow"><span className="eyebrow-line" />YOUR NEXT DESTINATION</div>
        <h1>Build your way<br />through <span>the islands.</span></h1>
        <p>Every island holds a new challenge. Team up, explore, and add another stamp to your passport.</p>
      </section>

      <section className="world-map" aria-label="World map">
        <div className="map-orbit orbit-one" />
        <div className="map-orbit orbit-two" />
        <svg className="map-route" viewBox="0 0 760 280" preserveAspectRatio="none" aria-hidden="true">
          <path d="M 82 206 C 200 48, 260 40, 350 140 S 515 230, 674 65" />
          <circle cx="82" cy="206" r="4" /><circle cx="350" cy="140" r="4" /><circle cx="674" cy="65" r="4" />
        </svg>
        <div className="map-island island-west">
          <span className="island-symbol symbol-compass">✳</span>
          <span className="map-island-name">STARTING POINT</span>
          <span className="map-island-subtitle">Your journey begins</span>
        </div>
        <button
          type="button"
          className={`map-island island-city${unlocked ? ' island-city-unlocked' : ''}${selectedIsland ? ' island-selected' : ''}`}
          onClick={() => setSelectedIsland((selected) => !selected)}
          aria-pressed={selectedIsland}
        >
          <span className="city-glow" />
          <IslandMark />
          <span className="map-island-name">WEBSTORM CITY</span>
          <span className="map-island-subtitle">{unlocked ? 'Island unlocked' : 'A layout-building sprint'}</span>
          {unlocked && <span className="unlocked-pill">✓ UNLOCKED</span>}
        </button>
        <div className="map-island island-east">
          <span className="island-symbol symbol-lock">⌑</span>
          <span className="map-island-name">THE NEXT ISLAND</span>
          <span className="map-island-subtitle">Coming soon</span>
        </div>
        <div className="map-coordinate coordinate-one">35° 41' N</div>
        <div className="map-coordinate coordinate-two">139° 41' E</div>
        <div className="map-map-label">WORLD MAP <span>01 / 04</span></div>
      </section>

      {selectedIsland ? (
        <section className="island-action-card">
          <div className="island-action-copy">
            <div className="eyebrow"><span className="eyebrow-line" />WEBSTORM CITY · 2–4 PLAYERS</div>
            <h2>Ready to sprint?</h2>
            <p>Create a room for your crew, or jump into a race with a room code.</p>
            <label className="name-field">
              <span>YOUR NICKNAME · REQUIRED</span>
              <input value={name} onChange={(event) => setName(event.target.value.slice(0, 20))} maxLength={20} placeholder="e.g. PixelPilot" autoComplete="nickname" />
            </label>
          </div>
          <div className="island-action-buttons">
            <button type="button" className="button button-primary" onClick={onCreate} disabled={!connected || !name.trim()}>
              <span className="button-icon">＋</span>Create Room<span className="button-arrow">↗</span>
            </button>
            <div className="join-divider"><span />OR JOIN A CREW<span /></div>
            <form className="join-form" onSubmit={onJoin}>
              <input
                aria-label="Four-character room code"
                value={roomCode}
                onChange={(event) => setRoomCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                placeholder="WS88"
                maxLength={4}
              />
              <button type="submit" className="button button-secondary" disabled={!connected || !name.trim() || roomCode.length !== 4}>Join Room <span>→</span></button>
            </form>
            <div className={`connection-note${connected ? ' connection-ready' : ''}`}><span />{connected ? 'Ready to connect' : 'Connecting to the race server…'}</div>
          </div>
        </section>
      ) : (
        <div className="map-hint"><span>↖</span> Select WebStorm City to see your race options</div>
      )}
      {error && <div className="toast-message" role="alert">{error}</div>}
      <footer className="map-footer"><span>ISLAND EXPLORER</span><span>Make something great together.</span><span>✦ &nbsp;PASSPORT READY</span></footer>
    </main>
  );
}

function LobbyScreen({ room, playerId, onStart, error, connected, quest }) {
  const qrUrl = `${window.location.origin}${quest ? window.location.pathname : "/"}?island=webstorm&room=${room.code}`;
  const isHost = room.hostPlayerId === playerId;
  return (
    <main className="lobby-screen">
      <header className="game-header">
        <div className="brand-lockup"><IslandMark small /><span>WEBSTORM<br />CITY</span></div>
        <div className="header-room"><span className="status-dot" />ROOM LOBBY <b>{room.code}</b></div>
        <div className="connection-pill"><span />{connected ? 'CONNECTED' : 'RECONNECTING'}</div>
      </header>
      <section className="lobby-content">
        <div className="lobby-heading">
          <div className="eyebrow"><span className="eyebrow-line" />LAYOUT SPRINT · 3 ROUNDS</div>
          <h1>Gather your<br /><span>crew.</span></h1>
          <p>Share the code or scan the QR to join this race. You need at least two explorers to launch.</p>
        </div>
        <div className="lobby-card">
          <div className="room-share">
            <div>
              <span className="small-label">ROOM CODE</span>
              <div className="room-code-large">{room.code}</div>
              <p>Share this code with your crew</p>
            </div>
            <div className="qr-frame"><QRCodeSVG value={qrUrl} size={126} bgColor="#ffffff" fgColor="#1e1f22" level="M" /></div>
          </div>
          <div className="share-url">{qrUrl}<span>QR READY</span></div>
          <div className="crew-heading"><span>YOUR CREW</span><span>{room.players.length} / 4 PLAYERS</span></div>
          <div className="crew-list">
            {Array.from({ length: 4 }, (_, index) => {
              const player = room.players[index];
              return player ? (
                <div className="crew-player" key={player.id}>
                  <PlayerAvatar player={player} />
                  <span className="crew-player-name">{player.name}<small>{player.id === playerId ? 'YOU' : player.connected ? 'READY' : 'RECONNECTING'}</small></span>
                  {player.id === room.hostPlayerId && <span className="host-badge">HOST</span>}
                  <span className={`ready-indicator${player.connected ? ' is-ready' : ''}`} />
                </div>
              ) : (
                <div className="crew-player crew-empty" key={`empty-${index}`}><span className="empty-avatar">＋</span><span>Waiting for explorer</span><span className="waiting-label">OPEN SLOT</span></div>
              );
            })}
          </div>
          <button type="button" className="button button-primary start-button" onClick={onStart} disabled={!isHost || room.players.filter((player) => player.connected).length < 2 || !connected}>
            {isHost ? 'Start Race' : 'Waiting for host'}<span className="button-arrow">→</span>
          </button>
          <div className="lobby-footnote"><span>⌘</span> Three rounds · 4, 6, then 8 blocks · fastest total time wins</div>
        </div>
      </section>
      {error && <div className="toast-message" role="alert">{error}</div>}
    </main>
  );
}

function ProgressHeader({ room, playerId, elapsed }) {
  return (
    <section className="progress-header" aria-label="Live opponent progress">
      <div className="progress-label"><span className="live-dot" />LIVE RACE</div>
      <div className="progress-players">
        {room.players.map((player) => (
          <div className={`progress-player${player.id === playerId ? ' progress-self' : ''}`} key={player.id}>
            <PlayerAvatar player={player} size="small" />
            <div className="progress-player-info">
              <div className="progress-player-name">{player.name}{player.id === playerId && <span>YOU</span>}</div>
              <div className="progress-player-stats"><span>R{player.roundNumber}/3</span><span>{player.placedCount}/{player.blockCount}</span><span>{player.totalSeconds.toFixed(2)}s</span></div>
              <div className="progress-track"><i style={{ width: `${player.status === 'finished' ? 100 : Math.min(100, (player.placedCount / Math.max(1, player.blockCount)) * 100)}%` }} /></div>
            </div>
          </div>
        ))}
      </div>
      <div className="race-clock"><span>ELAPSED</span><b>{elapsed}</b></div>
    </section>
  );
}

function gridTrackAt(offset, size, leadingInset, trailingInset, gap) {
  const pitch = (size - leadingInset - trailingInset + gap) / 4;
  return Math.max(0, Math.min(3, Math.floor((offset - leadingInset + gap / 2) / pitch)));
}

export function GameScreen({ room, playerId, placements, selectedBlock, setSelectedBlock, onPlace, error, invalidSlots, pending, solo = false }) {
  const playerGridRef = useRef(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [dragPosition, setDragPosition] = useState(null);
  const player = room.players.find((participant) => participant.id === playerId);
  const roundNumber = player?.roundNumber ?? 1;
  const round = room.rounds[Math.min(roundNumber - 1, room.rounds.length - 1)];
  const placedIds = new Set(Object.keys(placements));
  const placedBlocks = round.blocks.filter((block) => placedIds.has(block.id));
  const coveredSlots = new Set();
  for (const block of placedBlocks) {
    const column = block.slot % 4;
    const row = Math.floor(block.slot / 4);
    for (let y = row; y < row + block.rowSpan; y += 1) {
      for (let x = column; x < column + block.columnSpan; x += 1) {
        coveredSlots.add(y * 4 + x);
      }
    }
  }
  const selected = round.blocks.find((block) => block.id === selectedBlock);
  const draggedBlock = round.blocks.find((block) => block.id === dragPosition?.blockId);
  const elapsed = Math.max(0, Math.floor((player?.totalSeconds ?? 0) / 60)).toString().padStart(2, '0')
    + ':' + Math.floor((player?.totalSeconds ?? 0) % 60).toString().padStart(2, '0');

  function startBlockDrag(event, blockId) {
    if (pending || player?.status !== 'racing' || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragRef.current = { blockId, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
    setDragPosition({ blockId, x: event.clientX, y: event.clientY });
  }

  function moveBlockDrag(event) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    setDragPosition({ blockId: dragRef.current.blockId, x: event.clientX, y: event.clientY });
  }

  function finishBlockDrag(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragPosition(null);
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) return;

    const grid = playerGridRef.current;
    const bounds = grid?.getBoundingClientRect();
    if (!bounds || event.clientX < bounds.left || event.clientX > bounds.right
      || event.clientY < bounds.top || event.clientY > bounds.bottom) return;

    const style = getComputedStyle(grid);
    const column = gridTrackAt(event.clientX - bounds.left, bounds.width,
      parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
      parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight), parseFloat(style.columnGap));
    const row = gridTrackAt(event.clientY - bounds.top, bounds.height,
      parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop),
      parseFloat(style.borderBottomWidth) + parseFloat(style.paddingBottom), parseFloat(style.rowGap));
    const targetBlock = round.blocks.find((block) => {
      const blockColumn = block.slot % 4;
      const blockRow = Math.floor(block.slot / 4);
      return column >= blockColumn && column < blockColumn + block.columnSpan
        && row >= blockRow && row < blockRow + block.rowSpan;
    });
    suppressClickRef.current = true;
    window.setTimeout(() => { suppressClickRef.current = false; }, 0);
    onPlace(drag.blockId, targetBlock?.slot ?? row * 4 + column);
  }

  return (
    <main className="game-screen" onPointerMove={moveBlockDrag} onPointerUp={finishBlockDrag} onPointerCancel={() => {
      dragRef.current = null;
      setDragPosition(null);
    }} onClickCapture={(event) => {
      if (suppressClickRef.current) {
        event.preventDefault();
        event.stopPropagation();
        suppressClickRef.current = false;
      }
    }}>
      <header className="game-header race-header">
        <div className="brand-lockup"><IslandMark small /><span>WEBSTORM<br />CITY</span></div>
        <div className="header-room"><span className="status-dot" />ROOM <b>{room.code}</b></div>
        <div className="round-chip">ROUND <b>{roundNumber}</b><span>/{room.rounds.length} — {ROUND_DIFFICULTIES[roundNumber - 1]}</span></div>
      </header>
      <ol className="round-stages" aria-label="Round progress">
        {ROUND_DIFFICULTIES.map((difficulty, index) => {
          const complete = index + 1 < roundNumber || (index + 1 === roundNumber && player?.status !== 'racing');
          const current = index + 1 === roundNumber && !complete;
          return <li key={difficulty} className={complete ? 'stage-completed' : current ? 'stage-current' : ''}
            aria-current={current ? 'step' : undefined}>
            {complete && <span aria-label="Completed">✓ </span>}{difficulty}
          </li>;
        })}
      </ol>
      {!solo && <ProgressHeader room={room} playerId={playerId} elapsed={elapsed} />}
      <section className="race-workspace">
        <div className="round-title-row">
          <div><span className="small-label">ROUND 0{roundNumber} · {round.blocks.length} COMPONENTS</span><h1>{round.name}</h1></div>
          <div className="accuracy-chip"><span>✦</span> PRECISION COUNTS</div>
        </div>
        <section className="target-panel">
          <div className="panel-heading"><div><span className="panel-index">01</span><span>TARGET MOCKUP</span></div><span className="target-hint">Match the layout below</span></div>
          <TargetGrid blocks={round.blocks} />
          <div className="target-caption"><span className="caption-dot" /> APP.TSX <span>·</span> TARGET COMPONENT TREE</div>
        </section>

        <section className="build-panel">
          <div className="panel-heading"><div><span className="panel-index">02</span><span>YOUR CANVAS</span></div><span className="canvas-hint">4 × 4 GRID <span>·</span> INDEX.HTML</span></div>
          <div className="player-grid" ref={playerGridRef} aria-label="Place your components in the grid">
            {Array.from({ length: 16 }, (_, slot) => {
              if (coveredSlots.has(slot)) return null;
              const column = slot % 4;
              const row = Math.floor(slot / 4);
              const targetBlock = round.blocks.find((block) => {
                const blockColumn = block.slot % 4;
                const blockRow = Math.floor(block.slot / 4);
                return column >= blockColumn && column < blockColumn + block.columnSpan
                  && row >= blockRow && row < blockRow + block.rowSpan;
              });
              return (
                <button
                  type="button"
                  className={`grid-slot${selected ? ' grid-slot-selectable' : ''}${invalidSlots.includes(slot) ? ' grid-slot-invalid' : ''}`}
                  key={slot}
                  style={{ gridColumn: column + 1, gridRow: row + 1 }}
                  onClick={() => selected && onPlace(selected.id, targetBlock?.slot ?? slot)}
                  aria-label={`Grid slot ${slot + 1}${targetBlock ? `, target ${targetBlock.label}` : ''}`}
                  disabled={player?.status !== 'racing' || pending}
                >
                  <span className="slot-placeholder">{selected ? '＋' : String(slot + 1).padStart(2, '0')}</span>
                </button>
              );
            })}
            {placedBlocks.map((block) => (
              <div
                className="placed-grid-block"
                key={block.id}
                style={{
                  gridColumn: `${(block.slot % 4) + 1} / span ${block.columnSpan}`,
                  gridRow: `${Math.floor(block.slot / 4) + 1} / span ${block.rowSpan}`,
                }}
              >
                <Block block={block} compact />
              </div>
            ))}
          </div>
          {error && <div className="placement-error" role="status">{error}</div>}
          {player?.status === 'intermission' && <div className="intermission-banner" role="status"><span aria-hidden="true">✦</span> ROUND {roundNumber} COMPLETE! <small>ROUND {roundNumber + 1} — {ROUND_DIFFICULTIES[roundNumber]}</small></div>}
          {player?.status === 'finished' && <div className="intermission-banner"><span>✓</span> Layout secured! <small>Waiting for your crew...</small></div>}
        </section>

        <section className="dock-panel">
          <div className="panel-heading"><div><span className="panel-index">03</span><span>COMPONENT DOCK</span></div><span className="dock-instruction">TAP A BLOCK AND ITS TARGET AREA <span>·</span> OR DRAG</span></div>
          <div className="component-dock">
            {round.blocks.filter((block) => !placedIds.has(block.id)).map((block) => (
              <button
                type="button"
                className={`dock-block${selectedBlock === block.id ? ' dock-block-selected' : ''}`}
                key={block.id}
                onClick={() => setSelectedBlock((selectedId) => selectedId === block.id ? null : block.id)}
                onPointerDown={(event) => startBlockDrag(event, block.id)}
                disabled={player?.status !== 'racing' || pending}
              ><Block block={block} showSize /></button>
            ))}
            {round.blocks.every((block) => placedIds.has(block.id)) && <div className="dock-complete">ALL COMPONENTS PLACED <span>✓</span></div>}
          </div>
        </section>
        <div className="race-bottom-note"><span>⌘</span> Incorrect slots flash red and return the component to your dock — no time penalty.</div>
      </section>
      <footer className="game-footer"><span>LAYOUT SPRINT</span><span>BUILD · PLACE · DEPLOY</span><span>{room.code} <i /></span></footer>
      {draggedBlock && dragPosition && <div className="drag-preview" style={{ left: dragPosition.x, top: dragPosition.y }}><Block block={draggedBlock} showSize /></div>}
    </main>
  );
}

function ResultsScreen({ result, playerId, onReturn }) {
  const ownStanding = result.standings.find((player) => player.id === playerId);
  return (
    <main className="results-screen">
      <header className="game-header"><div className="brand-lockup"><IslandMark small /><span>WEBSTORM<br />CITY</span></div><div className="header-room"><span className="status-dot" />RACE COMPLETE</div></header>
      <section className="results-content">
        <div className="results-confetti" aria-hidden="true">✦　·　✧　·　✦</div>
        <div className="unlock-emblem"><IslandMark /></div>
        <div className="eyebrow"><span className="eyebrow-line" />A NEW ISLAND IS YOURS</div>
        <h1>WebStorm City<br /><span>Unlocked!</span></h1>
        <p className="results-copy">Every explorer crossed the finish line. Your island is ready to show at the booth for your physical passport stamp.</p>
        {ownStanding && <div className="your-result"><PlayerAvatar player={ownStanding} /><span><small>YOUR FINISH</small><b>{ownStanding.title}</b></span><strong>{ownStanding.totalSeconds.toFixed(2)}s</strong></div>}
        <div className="standings-card">
          <div className="standings-heading"><span>FINAL STANDINGS</span><span>BUILD TIME</span></div>
          {result.standings.map((player) => (
            <div className={`standing-row${player.id === playerId ? ' standing-self' : ''}`} key={player.id}>
              <span className={`standing-place place-${player.place}`}>{String(player.place).padStart(2, '0')}</span>
              <PlayerAvatar player={player} size="small" />
              <span className="standing-name">{player.name}<small>{player.title}</small></span>
              <strong>{player.totalSeconds.toFixed(2)}<small>s</small></strong>
            </div>
          ))}
        </div>
        {result.timedOut && <div className="timeout-note">The 180-second safety timer ended the race. Your island is still unlocked for everyone.</div>}
        <button type="button" className="button button-primary return-button" onClick={onReturn}>Return to World Map <span className="button-arrow">→</span></button>
        <div className="passport-note"><span>✦</span> Show this unlocked island at the booth for your stamp</div>
      </section>
    </main>
  );
}

export function App({ quest } = {}) {
  const reportFinish = (result) => {
    const standing = result?.standings.find((player) => player.id === playerId);
    if (result?.unlockedIsland === 'webstorm' && standing) quest?.onComplete({ match: result, seconds: standing.totalSeconds });
  };
  const [playerId] = useState(() => quest?.passportId ?? getPlayerId());
  const [name, setName] = useState(() => storage.getItem(PLAYER_NAME_KEY) || (quest ? 'Explorer ' + quest.passportId.slice(-4) : ''));
  const nameRef = useRef(name);
  const socketRef = useRef(null);
  const placementsRef = useRef({});
  const [view, setView] = useState('map');
  const [selectedIsland, setSelectedIsland] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [room, setRoom] = useState(null);
  const [placements, setPlacements] = useState({});
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [invalidSlots, setInvalidSlots] = useState([]);
  const [pending, setPending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [unlocked, setUnlocked] = useState(() => storage.getItem(UNLOCKED_KEY) === 'true');

  nameRef.current = name;

  useEffect(() => {
    storage.setItem(PLAYER_NAME_KEY, name);
  }, [name]);

  useEffect(() => {
    const socket = io({ path: quest?.socketPath, autoConnect: false });
    socketRef.current = socket;
    socket.on('connect', () => {
      setConnected(true);
      setError('');
      const params = new URLSearchParams(window.location.search);
      const urlRoom = params.get('room');
      if (params.get('island') === 'webstorm' && urlRoom) {
        setSelectedIsland(true);
        setRoomCode(urlRoom.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4));
        if (!nameRef.current.trim()) {
          setError('Enter your nickname first, then join the room.');
          return;
        }
        socket.emit('room:join', { code: urlRoom, playerId, name: nameRef.current.trim() }, (response) => {
          if (!response?.ok) {
            setError(response?.message ?? 'Could not join this room.');
            return;
          }
          setRoom(response.room);
          placementsRef.current = response.placements ?? {};
          setPlacements(response.placements ?? {});
          setView(response.room.status === 'lobby' ? 'lobby' : response.room.status === 'finished' ? 'finished' : 'game');
          if (response.result) { setResult(response.result); reportFinish(response.result); }
        });
      }
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => {
      setConnected(false);
      setError('Unable to reach the race server. Check your connection and try again.');
    });
    socket.on('room:updated', (nextRoom) => {
      setRoom(nextRoom);
      if (nextRoom.status === 'lobby') setView('lobby');
      if (nextRoom.status === 'racing' && !result) setView('game');
    });
    socket.on('round:ready', () => {
      placementsRef.current = {};
      setPlacements({});
      setSelectedBlock(null);
      setInvalidSlots([]);
      setError('');
    });
    socket.on('match:finished', (matchResult) => {
      reportFinish(matchResult);
      setResult(matchResult);
      setView('finished');
      setUnlocked(true);
      storage.setItem(UNLOCKED_KEY, 'true');
    });
    socket.connect();
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [playerId]);

  useEffect(() => {
    if (view !== 'game' || !room?.startedAt) return undefined;
    const updateElapsed = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - room.startedAt) / 1000)));
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1_000);
    return () => window.clearInterval(timer);
  }, [view, room?.startedAt]);

  function handleAck(response, success) {
    if (!response?.ok) {
      setError(response?.message ?? 'That action could not be completed.');
      return;
    }
    setError('');
    if (success) success(response);
  }

  function createRoom() {
    const socket = socketRef.current;
    const nickname = name.trim();
    if (!nickname) return setError('Enter a nickname before creating a room.');
    if (!socket?.connected) return setError('Connecting to the race server…');
    socket.emit('room:create', {
      playerId,
      name: nickname,
    }, (response) => handleAck(response, (data) => {
      setRoom(data.room);
      placementsRef.current = {};
      setPlacements({});
      setView('lobby');
      setResult(null);
      setRoomCode(data.room.code);
      window.history.replaceState(null, '', `?island=webstorm&room=${data.room.code}`);
    }));
  }

  function joinRoom(event) {
    event?.preventDefault();
    const socket = socketRef.current;
    const nickname = name.trim();
    if (!nickname) return setError('Enter a nickname before joining a room.');
    if (!socket?.connected) return setError('Connecting to the race server…');
    socket.emit('room:join', { code: roomCode, playerId, name: nickname }, (response) => handleAck(response, (data) => {
      setRoom(data.room);
      placementsRef.current = data.placements ?? {};
      setPlacements(data.placements ?? {});
      setView(data.room.status === 'lobby' ? 'lobby' : data.room.status === 'finished' ? 'finished' : 'game');
      setResult(data.result ?? null);
      reportFinish(data.result);
      window.history.replaceState(null, '', `?island=webstorm&room=${data.room.code}`);
    }));
  }

  function startRace() {
    socketRef.current?.emit('room:start', { code: room?.code }, (response) => handleAck(response, (data) => {
      setRoom(data.room);
      setView('game');
    }));
  }

  function placeBlock(blockId, slot) {
    if (pending || placementsRef.current[blockId] !== undefined) return;
    setPending(true);
    socketRef.current?.emit('round:place', { code: room?.code, blockId, slot }, (response) => {
      setPending(false);
      if (!response?.ok) {
        if (response?.code === 'invalid-slot' || response?.code === 'slot-occupied') {
          setInvalidSlots((previous) => [...previous, slot]);
          window.setTimeout(() => setInvalidSlots((previous) => previous.filter((invalidSlot) => invalidSlot !== slot)), 420);
          setError(response.message ?? 'Invalid CSS Grid Slot');
          window.setTimeout(() => setError(''), 1_400);
        } else {
          setError(response?.message ?? 'That block could not be placed.');
        }
        return;
      }

      const nextPlacements = { ...placementsRef.current, [blockId]: slot };
      placementsRef.current = nextPlacements;
      setPlacements(nextPlacements);
      setSelectedBlock(null);
      setError('');

      const player = room?.players.find((participant) => participant.id === playerId);
      const currentRound = room?.rounds?.[Math.min((player?.roundNumber ?? 1) - 1, 2)];
      if (currentRound && Object.keys(nextPlacements).length === currentRound.blocks.length) {
        socketRef.current?.emit('round:submit', {
          code: room.code,
          roundNumber: player?.roundNumber ?? 1,
          solution: nextPlacements,
        }, (submission) => handleAck(submission));
      }
    });
  }

  function returnToMap() {
    setRoom(null);
    setResult(null);
    setView('map');
    setSelectedIsland(false);
    setRoomCode('');
    window.history.replaceState(null, '', window.location.pathname);
  }

  const elapsedText = `${Math.floor(elapsedSeconds / 60).toString().padStart(2, '0')}:${(elapsedSeconds % 60).toString().padStart(2, '0')}`;

  if (view === 'lobby' && room) return <LobbyScreen quest={quest} room={room} playerId={playerId} onStart={startRace} error={error} connected={connected} />;
  if (view === 'game' && room?.rounds) {
    return <GameScreen room={room} playerId={playerId} placements={placements} selectedBlock={selectedBlock} setSelectedBlock={setSelectedBlock} onPlace={placeBlock} error={error} invalidSlots={invalidSlots} pending={pending} elapsed={elapsedText} />;
  }
  if (view === 'finished' && result) return <ResultsScreen result={result} playerId={playerId} onReturn={returnToMap} />;

  return (
    <MapScreen
      name={name}
      setName={setName}
      unlocked={unlocked}
      selectedIsland={selectedIsland}
      setSelectedIsland={setSelectedIsland}
      roomCode={roomCode}
      setRoomCode={setRoomCode}
      onCreate={createRoom}
      onJoin={joinRoom}
      connected={connected}
      error={error}
    />
  );
}

