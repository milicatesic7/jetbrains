import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { Server } from 'socket.io';
import { io as createClient } from 'socket.io-client';
import { createRoomManager } from './room-manager.js';

async function createHarness(context) {
  const httpServer = createServer();
  const io = new Server(httpServer);
  let now = 1_000_000;
  let timerId = 0;
  const timers = new Map();
  const unlocked = new Map();
  const profileStore = {
    unlockWebstorm(id, name) {
      unlocked.set(id, { name, unlockedIslands: ['webstorm'], completedIslands: ['webstorm'] });
    },
  };
  const manager = createRoomManager({
    io,
    profileStore,
    now: () => now,
    scheduleTimeout(callback, delay) {
      const id = ++timerId;
      timers.set(id, { at: now + delay, callback });
      return id;
    },
    cancelTimeout(id) {
      timers.delete(id);
    },
    createCode: () => 'WS88',
    logError: (message) => assert.fail(message),
  });

  await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  const clients = [];

  context.after(async () => {
    manager.close();
    clients.forEach((client) => client.disconnect());
    await new Promise((resolve) => io.close(resolve));
  });

  async function connect() {
    const client = createClient(`http://127.0.0.1:${address.port}`, { transports: ['websocket'] });
    clients.push(client);
    await new Promise((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  }

  function advance(milliseconds) {
    const target = now + milliseconds;
    while (true) {
      const next = [...timers.entries()].sort((left, right) => left[1].at - right[1].at || left[0] - right[0])[0];
      if (!next || next[1].at > target) break;
      now = next[1].at;
      timers.delete(next[0]);
      next[1].callback();
    }
    now = target;
  }

  function emit(client, event, payload) {
    return new Promise((resolve) => client.emit(event, payload, resolve));
  }

  return { connect, emit, advance, unlocked, manager };
}

test('requires a nickname before creating or joining a room', async (context) => {
  const harness = await createHarness(context);
  const host = await harness.connect();
  const guest = await harness.connect();

  const missingHostName = await harness.emit(host, 'room:create', { playerId: 'player-host', name: '   ' });
  assert.equal(missingHostName.code, 'name-required');

  const created = await harness.emit(host, 'room:create', { playerId: 'player-host', name: '  Layout Pro  ' });
  assert.equal(created.ok, true);
  assert.equal(created.room.players[0].name, 'Layout Pro');

  const missingGuestName = await harness.emit(guest, 'room:join', { code: 'WS88', playerId: 'player-guest', name: '' });
  assert.equal(missingGuestName.code, 'name-required');
  assert.equal(harness.manager.rooms.get('WS88').players.size, 1);

  const joined = await harness.emit(guest, 'room:join', { code: 'WS88', playerId: 'player-guest', name: '  Pixel  ' });
  assert.equal(joined.ok, true);
  assert.equal(joined.room.players[1].name, 'Pixel');
});

test('simulated players validate layouts, progress through all rounds, and both unlock WebStorm', async (context) => {
  const harness = await createHarness(context);
  const host = await harness.connect();
  const guest = await harness.connect();
  const created = await harness.emit(host, 'room:create', { playerId: 'player-host', name: 'Architect', fastMode: true });
  assert.equal(created.ok, true);
  assert.equal(created.room.code, 'WS88');

  const joined = await harness.emit(guest, 'room:join', { code: 'ws88', playerId: 'player-guest', name: 'Engineer' });
  assert.equal(joined.ok, true);
  assert.equal(joined.room.players.length, 2);

  const started = await harness.emit(host, 'room:start', { code: 'WS88' });
  assert.equal(started.ok, true);
  assert.deepEqual(started.room.rounds.map((round) => round.blocks.length), [4, 6, 8]);
  const guestRaceState = await harness.emit(guest, 'room:join', { code: 'WS88', playerId: 'player-guest', name: 'Engineer' });
  assert.deepEqual(guestRaceState.room.rounds, started.room.rounds);

  const layouts = started.room.rounds;
  const wrongPlacement = await harness.emit(host, 'round:place', {
    code: 'WS88',
    blockId: layouts[0].blocks[0].id,
    slot: (layouts[0].blocks[0].slot + 1) % 16,
  });
  assert.equal(wrongPlacement.code, 'invalid-slot');

  async function completeMatch(client, roundDuration) {
    for (let roundIndex = 0; roundIndex < layouts.length; roundIndex += 1) {
      const solution = {};
      for (const block of layouts[roundIndex].blocks) {
        const placed = await harness.emit(client, 'round:place', { code: 'WS88', blockId: block.id, slot: block.slot });
        assert.equal(placed.ok, true);
        solution[block.id] = block.slot;
      }

      if (roundIndex === 0 && client === host) {
        const invalidSolution = { ...solution, [layouts[0].blocks[0].id]: (layouts[0].blocks[0].slot + 1) % 16 };
        const rejected = await harness.emit(client, 'round:submit', { code: 'WS88', roundNumber: 1, solution: invalidSolution });
        assert.equal(rejected.code, 'invalid-solution');
      }

      harness.advance(roundDuration);
      const submitted = await harness.emit(client, 'round:submit', { code: 'WS88', roundNumber: roundIndex + 1, solution });
      assert.equal(submitted.ok, true);
      if (roundIndex < layouts.length - 1) {
        assert.equal(submitted.status, 'intermission');
        assert.equal(harness.unlocked.size, 0);
        harness.advance(2_000);
      }
    }
  }

  await completeMatch(host, 1_230);
  assert.equal(harness.unlocked.size, 0);
  const finishedEvent = new Promise((resolve) => guest.once('match:finished', resolve));
  await completeMatch(guest, 2_340);
  const result = await finishedEvent;

  assert.equal(result.timedOut, false);
  assert.equal(result.unlockedIsland, 'webstorm');
  assert.deepEqual(result.standings.map((player) => player.id), ['player-host', 'player-guest']);
  assert.ok(result.standings.every((player) => player.roundTimes.length === 3
    && player.roundTimes.every((seconds) => Number.isFinite(seconds) && Number(seconds.toFixed(2)) === seconds)));
  assert.equal(harness.unlocked.size, 2);
  for (const profile of harness.unlocked.values()) {
    assert.deepEqual(profile.unlockedIslands, ['webstorm']);
    assert.deepEqual(profile.completedIslands, ['webstorm']);
  }
});

test('room capacity is four and the safety timeout unlocks every joined profile', async (context) => {
  const harness = await createHarness(context);
  const clients = await Promise.all(Array.from({ length: 5 }, () => harness.connect()));
  const created = await harness.emit(clients[0], 'room:create', { playerId: 'host', name: 'Host', fastMode: true });
  assert.equal(created.ok, true);

  for (let index = 1; index < 4; index += 1) {
    const joined = await harness.emit(clients[index], 'room:join', { code: 'WS88', playerId: `guest-${index}`, name: `Guest ${index}` });
    assert.equal(joined.ok, true);
  }
  const full = await harness.emit(clients[4], 'room:join', { code: 'WS88', playerId: 'guest-4', name: 'Extra' });
  assert.equal(full.code, 'room-full');

  const started = await harness.emit(clients[0], 'room:start', { code: 'WS88' });
  assert.equal(started.ok, true);
  const finished = new Promise((resolve) => clients[0].once('match:finished', resolve));
  harness.advance(180_000);
  const result = await finished;
  assert.equal(result.timedOut, true);
  assert.equal(result.standings.length, 4);
  assert.equal(harness.unlocked.size, 4);
  assert.ok(result.standings.every((player) => player.title));
});