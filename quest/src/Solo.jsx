import React, { useEffect, useRef, useState } from 'react';
import { Arena, DirectionControls } from '../games/pycharm/client/Game.jsx';
import { COLUMNS, ROWS, createRoom, movePlayer, setDirection, spawnFood } from '../games/pycharm/server/snake.js';
import { GameScreen } from '../games/webstorm/src/Game.jsx';
import { generateRounds, isCorrectPlacement, isCompleteSolution } from '../games/webstorm/server/game.js';

const configuredGoal = Number(import.meta.env.VITE_QUEST_SNAKE_GOAL);
const goal = Number.isInteger(configuredGoal) && configuredGoal >= 1 &&
  configuredGoal <= ROWS * COLUMNS - 4 ? configuredGoal : 5;
const keys = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right' };

export function SoloSnake({ onComplete }) {
  const room = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [crashed, setCrashed] = useState(false);
  const [board, setBoard] = useState(null);

  function draw() {
    setBoard({ rows: ROWS, columns: COLUMNS, food: room.current.food,
      players: { blue: { ...room.current.players.blue } } });
  }

  function start() {
    room.current = createRoom('SOLO', '', {});
    spawnFood(room.current);
    setCrashed(false);
    draw();
    setPlaying(true);
  }

  function steer(direction) {
    if (playing) setDirection(room.current, 'blue', direction);
  }

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      const player = room.current.players.blue;
      if (movePlayer(room.current, player)) spawnFood(room.current);
      draw();
      if (player.score >= goal) {
        clearInterval(timer);
        setPlaying(false);
        onComplete({ score: player.score, mode: 'solo' });
      } else if (!player.alive) {
        clearInterval(timer);
        setPlaying(false);
        setCrashed(true);
      }
    }, 260);
    function keydown(event) {
      if (!keys[event.key] || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      steer(keys[event.key]);
    }
    window.addEventListener('keydown', keydown);
    return () => { clearInterval(timer); window.removeEventListener('keydown', keydown); };
  }, [playing]);

  return <section className="quest-snake">
    <h1>PyCharm Valley</h1>
    <p>Collect {goal} Python Tokens. Swipe the board or use the arrows.</p>
    {board && <><p role="status">Python Tokens {board.players.blue.score} / {goal}</p>
      <Arena state={board} onDirection={steer} role="blue" solo /></>}
    {playing ? <DirectionControls onDirection={steer} /> :
      <><p role="status">{crashed ? 'Your snake crashed.' : ''}</p>
      <button className="quest-button" onClick={start}>{crashed ? 'Retry' : 'Start Snake'}</button></>}
  </section>;
}

export function SoloLayout({ onComplete, passportId }) {
  const [rounds] = useState(() => generateRounds(String(Date.now())));
  const [roundIndex, setRoundIndex] = useState(0);
  const [roundComplete, setRoundComplete] = useState(false);
  const [placements, setPlacements] = useState({});
  const [selectedBlock, setSelectedBlock] = useState(null);
  const [invalidSlots, setInvalidSlots] = useState([]);
  const roundStarted = useRef(performance.now());
  const roundTimes = useRef([]);
  const round = rounds[roundIndex];
  const room = { code: 'SOLO', players: [{ id: passportId, roundNumber: roundIndex + 1,
    status: roundComplete ? 'intermission' : 'racing' }], rounds };

  useEffect(() => {
    if (!roundComplete) return;
    const timer = setTimeout(() => {
      roundStarted.current = performance.now();
      setRoundIndex((index) => index + 1);
      setPlacements({});
      setSelectedBlock(null);
      setInvalidSlots([]);
      setRoundComplete(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, [roundComplete]);

  function place(blockId, slot) {
    if (roundComplete || Object.hasOwn(placements, blockId)) return;
    if (!isCorrectPlacement(round, blockId, slot)) {
      setInvalidSlots([slot]);
      return;
    }
    const solution = { ...placements, [blockId]: slot };
    setPlacements(solution);
    setSelectedBlock(null);
    setInvalidSlots([]);
    if (!isCompleteSolution(round, solution)) return;

    roundTimes.current.push((performance.now() - roundStarted.current) / 1000);
    if (roundIndex < rounds.length - 1) {
      setRoundComplete(true);
      return;
    }
    onComplete({
      mode: 'solo',
      blocks: rounds.reduce((count, stage) => count + stage.blocks.length, 0),
      seconds: roundTimes.current.reduce((total, seconds) => total + seconds, 0),
      roundTimes: roundTimes.current,
    });
  }

  return <GameScreen solo room={room} playerId={passportId} placements={placements}
    selectedBlock={selectedBlock} setSelectedBlock={setSelectedBlock} onPlace={place}
    error={invalidSlots.length ? 'Place the component at its matching target.' : ''}
    invalidSlots={invalidSlots} pending={false} />;
}
