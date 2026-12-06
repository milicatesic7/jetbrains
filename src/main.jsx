import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QrPage } from './QrPage.jsx';
import { App as Snake } from '../games/pycharm/client/Game.jsx';
import { App as Layout } from '../games/webstorm/src/Game.jsx';
import snakeCss from '../games/pycharm/client/styles.css?inline';
import layoutCss from '../games/webstorm/src/style.css?inline';
import { SoloSnake, SoloLayout } from './Solo.jsx';
import { KEY, completeIsland, getCompletedCount, getIslandState, loadProgress, resetProgress } from './progress.js';
import './quest.css';
import './game-theme.css';

const islands = {
  air: { name: 'JetBrains Air', summary: 'Your adventure begins at the booth.' },
  pycharm: { name: 'PyCharm Valley', summary: 'Explore the world of Python.', task: 'Guide your snake, collect Python Tokens and complete your adventure.' },
  webstorm: { name: 'WebStorm City', summary: 'Build a website by arranging its components.', task: 'Place each block in its correct position to complete the layout.' },
  future: { name: 'Uncharted Island', summary: 'More adventures coming soon.' },
};
const labels = { BOOTH: 'Booth Experience', AVAILABLE: 'Play', LOCKED: 'Locked', COMPLETED: '✓ Completed', COMING_SOON: 'Coming Soon' };
const requirement = 'Complete PyCharm Valley to unlock WebStorm City.';
const booth = 'Return to the JetBrains booth to collect your physical stamps and rewards.';
const asset = (name) => '/art/' + name + '.png';
const showProgressReset = import.meta.env.VITE_QUEST_ENABLE_RESET === undefined
  ? import.meta.env.DEV : import.meta.env.VITE_QUEST_ENABLE_RESET === 'true';

function IslandImage({ id, locked = false }) {
  return <span className={'island-image' + (locked ? ' island-locked' : '')}>
    <img src={asset(id)} alt="" />
    {locked && <img className="island-lock" src={asset('lock')} alt="" width="32" height="38" />}
  </span>;
}

function Meter({ progress }) {
  const count = getCompletedCount(progress);
  return <div className="quest-meter"><span>{count}/3 Islands Completed</span>
    <progress value={count} max="3" aria-label="Islands completed" /></div>;
}

function MapScreen({ progress, notice, navigate }) {
  const [selection, setSelection] = useState('');
  return <>
    <header className="map-header">
      <div className="quest-brand"><span className="brand-jb" aria-hidden="true">JB</span><h1>JetBrains Quest</h1></div>
      <button className="quest-button quest-secondary" onClick={() => navigate('passport')}>Explorer Passport</button>
      <Meter progress={progress} />
    </header>
    {notice && <div className="quest-notice" role="status">{notice}</div>}
    {getCompletedCount(progress) === 3 && <aside className="quest-notice"><strong>Adventure Complete!</strong><p>Return to the JetBrains booth to collect your stamps and rewards.</p></aside>}
    <section className="island-map" aria-label="JetBrains islands">
      <img src={asset("star")} className="map-landmark" width="29" height="29" alt="" />
      {Object.entries(islands).map(([id, island]) => {
        const state = getIslandState(id, progress);
        const canPlay = state === 'AVAILABLE' || state === 'COMPLETED';
        return <div key={id} className={'map-stop stop-' + id}>
          <button className="island-button" aria-expanded={canPlay ? undefined : selection === id}
            onClick={() => canPlay ? navigate(id) : setSelection(selection === id ? '' : id)}>
            <IslandImage id={id} locked={state === 'LOCKED' || state === 'COMING_SOON'} />
            <span className="island-label"><strong>{island.name}</strong><span className={'flag flag-' + state.toLowerCase()}>{labels[state]}</span></span>
          </button>
          {selection === id && !canPlay && <p className="island-tip" role="status">{state === 'LOCKED' ? requirement :
            state === 'BOOTH' ? 'JetBrains Air — Your adventure begins at the booth.' : island.summary}</p>}
        </div>;
      })}
    </section>
  </>;
}

function Passport({ progress, navigate, onReset }) {
  return <section className="quest-panel passport">
    <h1>Explorer Passport</h1>
    <p className="passport-reference">Passport {progress.passportId.slice(-8).toUpperCase()}</p>
    <Meter progress={progress} />
    <ul>{['air','pycharm','webstorm'].map((id) => <li key={id}><IslandImage id={id} />
      <span><strong>{islands[id].name}</strong><small>{id === 'air' ? labels.BOOTH :
        getIslandState(id, progress) === 'COMPLETED' ? labels.COMPLETED : 'Incomplete'}</small></span></li>)}</ul>
    <h2>Return to the Booth</h2>
    <p>Show this screen at the JetBrains booth to collect your physical stamps.</p>
    <button className="quest-button quest-secondary" onClick={() => navigate('')}>Back to Map</button>
    {showProgressReset && <div className="quest-actions">
      <button className="quest-button quest-secondary" onClick={onReset}>Reset Progress</button>
    </div>}
  </section>;
}

function GameIntro({ id, navigate, setMode }) {
  const island = islands[id];
  return <section className={"quest-panel quest-intro island-" + id}>
    <IslandImage id={id} />
    <h1>{island.name}</h1><p>{island.summary}</p><p>{island.task}</p>
    <div className="quest-actions">
      <button className="quest-button" onClick={() => setMode('solo')}>Play Solo</button>
      <button className="quest-button quest-secondary" onClick={() => setMode('multiplayer')}>Multiplayer</button>
      <button className="quest-button quest-secondary" onClick={() => navigate('')}>Back to Map</button>
    </div>
  </section>;
}

function Completion({ id, progress, result, navigate }) {
  const pycharm = id === 'pycharm';
  const score = result?.score;
  return <section className={"quest-panel quest-completion island-" + id}>
    <div className="completed-art">{(pycharm ? [id] : ['air','pycharm','webstorm']).map((name) =>
      <IslandImage key={name} id={name} />)}</div>
    <span className="completion-check" aria-label="Completed">✓</span>
    <h1>{pycharm ? 'PYCHARM VALLEY COMPLETED!' : 'ADVENTURE COMPLETE!'}</h1>
    <p>{pycharm ? 'WebStorm City is now unlocked.' : 'You have explored all currently available islands.'}</p>
    {!pycharm && <p>{booth}</p>}
    {pycharm && <p role="status">Island Unlocked!</p>}
    {Number.isFinite(score) && <p>Python Tokens collected: {score}</p>}
    {pycharm && result?.match && <p><span className="snake-blue-result">Blue {result.match.blue.score}</span> · <span className="snake-yellow-result">Yellow {result.match.yellow.score}</span></p>}
    {Number.isFinite(result?.seconds) && <p>Build time: {result.seconds.toFixed(2)}s</p>}
    {!pycharm && result?.match && <ol className="race-results">{result.match.standings.map((player) =>
      <li key={player.id}>{player.name} · {player.totalSeconds.toFixed(2)}s</li>)}</ol>}
    <Meter progress={progress} />
    <div className="quest-actions"><button className="quest-button" onClick={() => navigate(pycharm ? 'webstorm' : 'passport')}>
      {pycharm ? 'Continue to WebStorm' : 'View Passport'}</button>
      <button className="quest-button quest-secondary" onClick={() => navigate('')}>Back to Map</button></div>
  </section>;
}

const routeFromLocation = () => location.pathname.replace(/^\/quest\/?/, '').replace(/\/$/, '');
const roomFromLocation = () => /^[a-z0-9]{4}$/i.test(new URLSearchParams(location.search).get('room') ?? '');

function Quest() {
  const [progress, setProgress] = useState(loadProgress);
  const [route, setRoute] = useState(routeFromLocation);
  const [mode, setMode] = useState(() => roomFromLocation() ? 'multiplayer' : '');
  const [result, setResult] = useState(null);
  const [notice, setNotice] = useState('');
  const locked = route === 'webstorm' && getIslandState(route, progress) === 'LOCKED';
  useEffect(() => {
    const pop = () => {
      setRoute(routeFromLocation());
      setMode(roomFromLocation() ? 'multiplayer' : '');
      setResult(null);
      setNotice('');
      setProgress(loadProgress());
    };
    const storage = (event) => {
      if (event.key === KEY || event.key === null) setProgress(loadProgress(event.key === KEY));
    };
    addEventListener('popstate', pop);
    addEventListener('storage', storage);
    addEventListener('pageshow', pop);
    return () => {
      removeEventListener('popstate', pop);
      removeEventListener('storage', storage);
      removeEventListener('pageshow', pop);
    };
  }, []);
  useEffect(() => {
    if (!locked) return;
    history.replaceState(null, '', '/quest');
    setNotice(requirement);
    setRoute('');
    setMode('');
  }, [locked]);

  function navigate(next) {
    history.pushState(null, '', '/quest' + (next ? '/' + next : ''));
    setRoute(next);
    setMode('');
    setResult(null);
    setNotice('');
    scrollTo(0, 0);
  }

  function finish(details) {
    const updated = completeIsland(route, details);
    setProgress(updated);
    setResult(details);
    setMode('completed');
    history.replaceState(null, '', location.pathname);
    scrollTo(0, 0);
  }

  function resetAdventure() {
    if (!window.confirm('Are you sure you want to reset your adventure?')) return;
    setProgress(resetProgress());
    navigate('');
  }

  if (route === 'qr') return <main className="quest-shell quest-qr-shell"><QrPage /></main>;
  if (route === 'passport') return <main className="quest-shell"><Passport progress={progress} navigate={navigate} onReset={resetAdventure} /></main>;
  if (!locked && (route === 'pycharm' || route === 'webstorm')) {
    const pycharm = route === 'pycharm';
    if (mode === 'completed') return <main className="quest-shell"><Completion id={route} progress={progress} result={result} navigate={navigate} /></main>;
    if (!mode) return <main className="quest-shell"><GameIntro id={route} navigate={navigate} setMode={setMode} /></main>;
    const Game = mode === 'solo' ? (pycharm ? SoloSnake : SoloLayout) : (pycharm ? Snake : Layout);
    return <div className={'quest-game ' + (pycharm ? 'snake-game' : 'layout-game')}>
      <style>{pycharm ? snakeCss : layoutCss}</style>
      <nav className="game-nav"><button className="quest-button quest-secondary" onClick={() => navigate('')}>← Back to Map</button><span className="game-nav-title">{islands[route].name}</span></nav>
      <Game onComplete={finish} passportId={progress.passportId}
        quest={{ onComplete: finish, passportId: progress.passportId, socketPath: '/' + route + '-socket' }} />
    </div>;
  }
  return <main className="quest-shell quest-world"><MapScreen progress={progress} navigate={navigate} notice={locked ? requirement : notice} /></main>;
}

createRoot(document.getElementById('root')).render(<Quest />);

