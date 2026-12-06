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
  intellij: { name: 'IntelliJ Kingdom', summary: 'The final challenge: refactor the kingdom together.', task: 'Team up to inspect three boards, match duplicate modules and clear unused code.' },
};
const labels = { BOOTH: 'Booth Experience', AVAILABLE: 'Play', LOCKED: 'Locked', COMPLETED: '✓ Completed', COMING_SOON: 'Coming Soon' };
const requirements = { webstorm: 'Complete PyCharm Valley to unlock WebStorm City.', intellij: 'Complete WebStorm City to unlock IntelliJ Kingdom.' };
const requirement = requirements.webstorm;
const booth = 'Return to the JetBrains booth to collect your physical stamps and rewards.';
const asset = (name) => '/art/' + (name === 'intellij' ? 'future' : name) + '.png';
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
  return <div className="quest-meter"><span>{count}/4 Islands Completed</span>
    <progress value={count} max="4" aria-label="Islands completed" /></div>;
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
    {getCompletedCount(progress) === 4 && <aside className="quest-notice"><strong>Adventure Complete!</strong><p>You explored all four islands. Return to the JetBrains booth to celebrate and collect your stamps.</p></aside>}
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
          {selection === id && !canPlay && <p className="island-tip" role="status">{state === 'LOCKED' ? (requirements[id] || requirement) :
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
    <ul>{['air','pycharm','webstorm','intellij'].map((id) => <li key={id}><IslandImage id={id} />
      <span><strong>{islands[id]?.name || 'JetBrains Air'}</strong><small>{id === 'air' ? 'Completed - Booth Experience' :
        getIslandState(id, progress) === 'COMPLETED' ? labels.COMPLETED : 'Incomplete'}</small></span></li>)}</ul>
    {progress.results.intellij?.standings?.length > 0 && <p className="passport-final-result">Final team result: {progress.results.intellij.standings.map((player) => `${player.nickname} ${player.totalSeconds.toFixed(2)}s`).join(' / ')}</p>}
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
      {id !== 'intellij' && <button className="quest-button" onClick={() => setMode('solo')}>Play Solo</button>}
      <button className="quest-button quest-secondary" onClick={() => setMode('multiplayer')}>{id === 'intellij' ? 'Enter the Kingdom' : 'Multiplayer'}</button>
      <button className="quest-button quest-secondary" onClick={() => navigate('')}>Back to Map</button>
    </div>
  </section>;
}

function Completion({ id, progress, result, navigate }) {
  const pycharm = id === 'pycharm';
  const webstorm = id === 'webstorm';
  const finale = id === 'intellij';
  const score = result?.score;
  return <section className={"quest-panel quest-completion island-" + id}>
    <div className="completed-art">{(pycharm ? [id] : finale ? ['air','pycharm','webstorm','intellij'] : ['air','pycharm','webstorm']).map((name) =>
      <IslandImage key={name} id={name} />)}</div>
    <span className="completion-check" aria-label="Completed">✓</span>
    <h1>{pycharm ? 'PYCHARM VALLEY COMPLETED!' : webstorm ? 'WEBSTORM CITY COMPLETED!' : 'THE ADVENTURE IS COMPLETE!'}</h1>
    <p>{pycharm ? 'WebStorm City is now unlocked.' : webstorm ? 'IntelliJ Kingdom is now unlocked - the final island.' : 'You and your team have refactored IntelliJ Kingdom and completed all four islands.'}</p>
    {!pycharm && <p>{finale ? 'Your final result is in the Explorer Passport. You made it all the way from Air Office Rush to IntelliJ Kingdom.' : booth}</p>}
    {pycharm && <p role="status">Island Unlocked!</p>}
    {Number.isFinite(score) && <p>Python Tokens collected: {score}</p>}
    {pycharm && result?.match && <p><span className="snake-blue-result">Blue {result.match.blue.score}</span> · <span className="snake-yellow-result">Yellow {result.match.yellow.score}</span></p>}
    {Number.isFinite(result?.seconds) && <p>Build time: {result.seconds.toFixed(2)}s</p>}
    {!pycharm && result?.match && <ol className="race-results">{result.match.standings.map((player) =>
      <li key={player.id}>{player.name} · {player.totalSeconds.toFixed(2)}s</li>)}</ol>}
    {finale && result?.standings && <ol className="race-results">{result.standings.map((player) => <li key={player.playerId}>{player.nickname} - {player.totalSeconds.toFixed(2)}s{player.finished ? '' : ' - time limit'}</li>)}</ol>}
    <Meter progress={progress} />
    <div className="quest-actions"><button className="quest-button" onClick={() => navigate(pycharm ? 'webstorm' : webstorm ? 'intellij' : 'passport')}>
      {pycharm ? 'Continue to WebStorm' : webstorm ? 'Continue to IntelliJ Kingdom' : 'View Final Passport'}</button>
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
  const locked = ['webstorm','intellij'].includes(route) && getIslandState(route, progress) === 'LOCKED';
  useEffect(() => {
    const onIslandComplete = (event) => {
      if (event.origin !== location.origin || event.data?.type !== 'jetbrains-quest:intellij-complete' || route !== 'intellij') return;
      finish(event.data.result || {});
    };
    addEventListener('message', onIslandComplete);
    return () => removeEventListener('message', onIslandComplete);
  }, [route]);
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
    setNotice(requirements[route] || requirement);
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
  if (!locked && ['pycharm','webstorm','intellij'].includes(route)) {
    const pycharm = route === 'pycharm';
    const intellij = route === 'intellij';
    if (mode === 'completed') return <main className="quest-shell"><Completion id={route} progress={progress} result={result} navigate={navigate} /></main>;
    if (!mode) return <main className="quest-shell"><GameIntro id={route} navigate={navigate} setMode={setMode} /></main>;
    if (intellij && mode === 'multiplayer') return <div className="quest-game intellij-game">
      <nav className="game-nav"><button className="quest-button quest-secondary" onClick={() => navigate('')}>Back to Map</button><span className="game-nav-title">{islands[route].name} - Final Island</span></nav>
      <iframe className="intellij-frame" title="IntelliJ Kingdom Smart Refactor Rush" src={'/intellij/?embed=quest' + location.search.replace(/^\?/, '&')} allow="fullscreen" />
    </div>;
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

