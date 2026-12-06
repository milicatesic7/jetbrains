const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { io } = require('socket.io-client');
const { createServer } = require('../server');

const temporaryDirectory = fs.mkdtempSync(path.join(__dirname, '..', '.test-data-'));

function waitFor(socket, eventName, predicate = () => true, timeout = 5_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, listener);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeout);
    function listener(payload) {
      if (!predicate(payload)) return;
      clearTimeout(timer);
      socket.off(eventName, listener);
      resolve(payload);
    }
    socket.on(eventName, listener);
  });
}

async function connectClient(url) {
  const socket = io(url, { transports: ['websocket'], reconnection: false });
  await waitFor(socket, 'connect');
  return socket;
}

function profile(id) {
  return { id, nickname: `Player ${id}`, avatar: '🦊' };
}

async function tap(socket, tileIndex) {
  const state = waitFor(socket, 'player:state', (next) => next.feedback?.tileIndex === tileIndex);
  socket.emit('tile:tap', { tileIndex });
  return state;
}

async function solveRound(socket, playerId, board, round) {
  const completed = waitFor(socket, 'round:completed', (event) => event.playerId === playerId && event.round === round);
  const nextRound = round < 3
    ? waitFor(socket, 'player:state', (state) => state.round === round + 1 && state.phase === 'playing')
    : null;
  const pairs = new Map();
  board.tiles.forEach((tile, index) => {
    if (tile.kind !== 'duplicate') return;
    const indices = pairs.get(tile.pairId) || [];
    indices.push(index);
    pairs.set(tile.pairId, indices);
  });
  for (const pair of pairs.values()) {
    await tap(socket, pair[0]);
    await tap(socket, pair[1]);
  }
  for (const [index, tile] of board.tiles.entries()) {
    if (tile.kind === 'unused') await tap(socket, index);
  }
  await completed;
  if (nextRound) await nextRound;
}

test('two simulated clients play through all rounds and persist island unlocks for the whole room', async (t) => {
  const server = createServer({ dataFile: path.join(temporaryDirectory, 'players.json') });
  const address = await server.listen(0);
  const url = `http://127.0.0.1:${address.port}`;
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await server.close();
  });

  const first = await connectClient(url);
  clients.push(first);
  const created = waitFor(first, 'room:created');
  first.emit('room:create', { ...profile('one'), fast: true });
  const { code } = await created;
  assert.match(code, /^[A-Z0-9]{4}$/);
  const tooFewPlayers = waitFor(first, 'room:error', (error) => error.message.includes('At least 2'));
  first.emit('room:start');
  await tooFewPlayers;

  const second = await connectClient(url);
  clients.push(second);
  const joined = waitFor(second, 'room:joined');
  const fullLobby = waitFor(first, 'room:state', (state) => state.players.length === 2);
  second.emit('room:join', { ...profile('two'), code });
  await Promise.all([joined, fullLobby]);

  const extraClients = [];
  for (const id of ['three', 'four']) {
    const extra = await connectClient(url);
    clients.push(extra);
    extraClients.push(extra);
    const joinedExtra = waitFor(extra, 'room:joined');
    const fullState = waitFor(first, 'room:state', (state) => state.players.length === clients.length);
    extra.emit('room:join', { ...profile(id), code });
    await Promise.all([joinedExtra, fullState]);
  }
  const fifth = await connectClient(url);
  clients.push(fifth);
  const roomFull = waitFor(fifth, 'room:error', (error) => error.message.includes('4 players'));
  fifth.emit('room:join', { ...profile('five'), code });
  await roomFull;
  const backToTwo = waitFor(first, 'room:state', (state) => state.players.length === 2);
  extraClients.forEach((client) => client.disconnect());
  await backToTwo;

  const startedByFirst = waitFor(first, 'game:started');
  const startedBySecond = waitFor(second, 'game:started');
  const initialPlayerState = waitFor(first, 'player:state', (state) => state.round === 1);
  first.emit('room:start');
  const [gameOne, gameTwo] = await Promise.all([startedByFirst, startedBySecond]);
  await initialPlayerState;
  assert.deepEqual(gameOne.boards, gameTwo.boards);
  assert.ok(gameOne.boards.every((board) => board.columns === 3 && board.rows === 3));

  const firstResult = waitFor(first, 'game:completed');
  const secondResult = waitFor(second, 'game:completed');
  await Promise.all([
    (async () => {
      for (let round = 1; round <= 3; round += 1) {
        await solveRound(first, 'one', gameOne.boards[round - 1], round);
      }
    })(),
    (async () => {
      for (let round = 1; round <= 3; round += 1) {
        await solveRound(second, 'two', gameTwo.boards[round - 1], round);
      }
    })(),
  ]);

  const results = await Promise.all([firstResult, secondResult]);
  for (const result of results) {
    assert.equal(result.island, 'intellij');
    assert.equal(result.unlockedPlayers.length, 2);
    assert.equal(result.standings.length, 2);
    assert.deepEqual(result.standings.map((standing) => standing.roundTimes.length), [3, 3]);
    assert.ok(result.standings.every((standing) => standing.totalSeconds >= 0 && standing.roundTimes.every(Number.isFinite)));
  }

  const saved = JSON.parse(fs.readFileSync(path.join(temporaryDirectory, 'players.json'), 'utf8'));
  for (const id of ['one', 'two']) {
    assert.ok(saved.players[id].unlockedIslands.includes('intellij'));
    assert.ok(saved.players[id].completedIslands.includes('intellij'));
    assert.equal(Object.hasOwn(saved.players[id], 'stamps'), false);
  }
});

test('150-second safety timeout completes the room and unlocks all participants', async (t) => {
  const server = createServer({
    dataFile: path.join(temporaryDirectory, 'timeout-players.json'),
    timeoutMs: 40,
  });
  const address = await server.listen(0);
  const url = `http://127.0.0.1:${address.port}`;
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await server.close();
  });

  const first = await connectClient(url);
  clients.push(first);
  const created = waitFor(first, 'room:created');
  first.emit('room:create', profile('timeout-one'));
  const { code } = await created;
  const second = await connectClient(url);
  clients.push(second);
  const joined = waitFor(second, 'room:joined');
  second.emit('room:join', { ...profile('timeout-two'), code });
  await joined;

  const completed = waitFor(first, 'game:completed', (result) => result.reason === 'timeout');
  const gameStarted = waitFor(second, 'game:started');
  first.emit('room:start');
  await gameStarted;
  const result = await completed;
  assert.deepEqual(new Set(result.unlockedPlayers), new Set(['timeout-one', 'timeout-two']));
  assert.ok(result.standings.every((standing) => !standing.finished));

  const saved = JSON.parse(fs.readFileSync(path.join(temporaryDirectory, 'timeout-players.json'), 'utf8'));
  for (const id of ['timeout-one', 'timeout-two']) {
    assert.ok(saved.players[id].unlockedIslands.includes('intellij'));
    assert.ok(saved.players[id].completedIslands.includes('intellij'));
  }
});

test.after(() => fs.rmSync(temporaryDirectory, { recursive: true, force: true }));