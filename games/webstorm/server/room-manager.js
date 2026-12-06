import { randomInt, randomUUID } from 'node:crypto';
import { generateRounds, isCompleteSolution, isCorrectPlacement } from './game.js';

const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;
const SAFETY_TIMEOUT_MS = 180_000;
const INTERMISSION_MS = 2_000;
const ROOM_TTL_MS = 30 * 60 * 1000;
const AVATARS = ['◆', '●', '▲', '✦', '⬟', '✿'];
const RANK_TITLES = ['Frontend Architect', 'UI Engineer', 'Component Crafter', 'Web Explorer'];
const ROOM_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function makeRoomCode(rooms) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const value = randomInt(ROOM_ALPHABET.length ** 2);
    const code = `WS${ROOM_ALPHABET[Math.floor(value / ROOM_ALPHABET.length)]}${ROOM_ALPHABET[value % ROOM_ALPHABET.length]}`;
    if (!rooms.has(code)) return code;
  }
  throw new Error('Could not generate an available room code');
}

function safePlayerId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value) ? value : randomUUID();
}

function safePlayerName(value) {
  if (typeof value !== 'string') return '';
  const name = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
  return name;
}

function roundedSeconds(milliseconds) {
  return Math.round((milliseconds / 1000) * 100) / 100;
}

function blocksOverlap(firstBlock, firstSlot, secondBlock, secondSlot) {
  const firstColumn = firstSlot % 4;
  const firstRow = Math.floor(firstSlot / 4);
  const secondColumn = secondSlot % 4;
  const secondRow = Math.floor(secondSlot / 4);
  return firstColumn < secondColumn + secondBlock.columnSpan
    && firstColumn + firstBlock.columnSpan > secondColumn
    && firstRow < secondRow + secondBlock.rowSpan
    && firstRow + firstBlock.rowSpan > secondRow;
}

export function createRoomManager({
  io,
  profileStore,
  now = Date.now,
  scheduleTimeout = setTimeout,
  cancelTimeout = clearTimeout,
  createCode = makeRoomCode,
  logError = console.error,
}) {
  const webstorm_rooms = new Map();
  const scheduled = new Set();

  function schedule(callback, delay) {
    const timer = scheduleTimeout(() => {
      scheduled.delete(timer);
      callback();
    }, delay);
    scheduled.add(timer);
    return timer;
  }

  function clearScheduled(timer) {
    if (!timer) return;
    cancelTimeout(timer);
    scheduled.delete(timer);
  }

  function roomFor(code) {
    return typeof code === 'string' ? webstorm_rooms.get(code.toUpperCase()) : undefined;
  }

  function totalTime(player, at = now()) {
    const completed = player.roundTimes.reduce((sum, seconds) => sum + seconds, 0);
    const current = player.status === 'racing' && player.roundStartedAt !== null
      ? roundedSeconds(at - player.roundStartedAt)
      : 0;
    return roundedSeconds((completed + current) * 1000);
  }

  function snapshot(room) {
    return {
      code: room.code,
      hostPlayerId: room.hostPlayerId,
      status: room.status,
      fastMode: room.fastMode,
      seed: room.seed,
      startedAt: room.startedAt,
      rounds: room.status === 'lobby' ? undefined : room.rounds,
      players: [...room.players.values()].map((player) => {
        const round = room.rounds[Math.min(player.roundIndex, room.rounds.length - 1)];
        return {
          id: player.id,
          name: player.name,
          avatar: AVATARS[player.avatarIndex],
          connected: player.connected,
          status: player.status,
          roundNumber: Math.min(player.roundIndex + 1, 3),
          blockCount: round.blocks.length,
          placedCount: Object.keys(player.placements).length,
          totalSeconds: totalTime(player),
        };
      }),
    };
  }

  function broadcast(room) {
    io.to(room.code).emit('room:updated', snapshot(room));
  }

  function errorAck(ack, code, message) {
    if (typeof ack === 'function') ack({ ok: false, code, message });
  }

  function pruneFinishedRooms() {
    const cutoff = now() - ROOM_TTL_MS;
    for (const [code, room] of webstorm_rooms) {
      if (room.status === 'finished' && room.finishedAt < cutoff) webstorm_rooms.delete(code);
    }
  }

  function joinRoom(socket, data, ack) {
    const code = typeof data?.code === 'string' ? data.code.trim().toUpperCase() : '';
    const room = roomFor(code);
    if (!room) return errorAck(ack, 'room-not-found', 'That room code was not found.');
    const name = safePlayerName(data?.name);
    if (!name) return errorAck(ack, 'name-required', 'Enter a nickname before joining the room.');

    const id = safePlayerId(data?.playerId);
    let player = room.players.get(id);
    if (!player && room.status !== 'lobby') {
      return errorAck(ack, 'race-started', 'This race has already started.');
    }
    if (!player && room.players.size >= MAX_PLAYERS) {
      return errorAck(ack, 'room-full', 'This room already has four players.');
    }

    if (!player) {
      player = {
        id,
        name,
        avatarIndex: room.players.size % AVATARS.length,
        socketId: socket.id,
        connected: true,
        status: 'lobby',
        roundIndex: 0,
        placements: {},
        roundTimes: [],
        roundStartedAt: null,
      };
      room.players.set(id, player);
    } else {
      player.socketId = socket.id;
      player.connected = true;
      player.name = name;
    }

    if (room.status === 'lobby' && !room.players.get(room.hostPlayerId)?.connected) room.hostPlayerId = id;

    socket.data.roomCode = room.code;
    socket.data.playerId = id;
    socket.join(room.code);
    broadcast(room);
    const response = { ok: true, room: snapshot(room), playerId: id, placements: { ...player.placements } };
    if (room.status === 'finished') response.result = room.result;
    if (typeof ack === 'function') ack(response);
    if (room.status === 'finished') socket.emit('match:finished', room.result);
  }

  function finishRoom(room, timedOut = false) {
    if (room.status === 'finished') return;
    clearScheduled(room.safetyTimer);
    clearScheduled(room.tickTimer);
    room.safetyTimer = null;
    room.tickTimer = null;
    room.status = 'finished';
    room.finishedAt = now();

    const standings = [...room.players.values()]
      .map((player) => ({
        id: player.id,
        name: player.name,
        avatar: AVATARS[player.avatarIndex],
        totalSeconds: totalTime(player, room.finishedAt),
        roundTimes: [...player.roundTimes],
      }))
      .sort((left, right) => left.totalSeconds - right.totalSeconds || left.id.localeCompare(right.id))
      .map((player, index) => ({
        ...player,
        place: index + 1,
        title: RANK_TITLES[index] ?? 'Web Explorer',
      }));

    for (const player of room.players.values()) {
      player.status = 'finished';
      try {
        profileStore.unlockWebstorm(player.id, player.name);
      } catch (error) {
        logError(`Unable to persist WebStorm unlock for ${player.id}: ${error.message}`);
      }
    }

    room.result = { code: room.code, timedOut, standings, unlockedIsland: 'webstorm' };
    broadcast(room);
    io.to(room.code).emit('match:finished', room.result);
  }

  function startRace(socket, data, ack) {
    const room = roomFor(data?.code);
    const id = socket.data.playerId;
    const player = room?.players.get(id);
    if (!room || !player || player.socketId !== socket.id) return errorAck(ack, 'not-in-room', 'Join this room before starting.');
    if (room.status !== 'lobby') return errorAck(ack, 'already-started', 'This race has already started.');
    if (room.hostPlayerId !== id) return errorAck(ack, 'host-only', 'Only the room host can start the race.');
    const connectedPlayers = [...room.players.values()].filter((participant) => participant.connected).length;
    if (room.players.size < MIN_PLAYERS || connectedPlayers < MIN_PLAYERS) {
      return errorAck(ack, 'need-players', 'At least two players must be connected to start.');
    }

    room.status = 'racing';
    room.startedAt = now();
    for (const participant of room.players.values()) {
      participant.status = 'racing';
      participant.roundStartedAt = room.startedAt;
    }
    room.safetyTimer = schedule(() => finishRoom(room, true), SAFETY_TIMEOUT_MS);
    queueProgressTick(room);
    broadcast(room);
    if (typeof ack === 'function') ack({ ok: true, room: snapshot(room) });
  }

  function queueProgressTick(room) {
    room.tickTimer = schedule(() => {
      room.tickTimer = null;
      if (room.status !== 'racing') return;
      broadcast(room);
      queueProgressTick(room);
    }, 1_000);
  }

  function placeBlock(socket, data, ack) {
    const room = roomFor(data?.code);
    const id = socket.data.playerId;
    const player = room?.players.get(id);
    if (!room || !player || player.socketId !== socket.id || socket.data.roomCode !== room.code) {
      return errorAck(ack, 'not-in-room', 'Join this room before placing blocks.');
    }
    if (room.status !== 'racing' || player.status !== 'racing') {
      return errorAck(ack, 'not-racing', 'Your round is not accepting placements.');
    }

    const round = room.rounds[player.roundIndex];
    const { blockId, slot } = data ?? {};
    if (Object.hasOwn(player.placements, blockId)) {
      return errorAck(ack, 'block-already-placed', 'That block has already been placed.');
    }
    if (!isCorrectPlacement(round, blockId, slot)) {
      return errorAck(ack, 'invalid-slot', 'Invalid CSS Grid Slot');
    }
    const block = round.blocks.find((roundBlock) => roundBlock.id === blockId);
    const overlapsPlacedBlock = round.blocks.some((placedBlock) => {
      const placedSlot = player.placements[placedBlock.id];
      return placedSlot !== undefined && blocksOverlap(block, slot, placedBlock, placedSlot);
    });
    if (overlapsPlacedBlock) {
      return errorAck(ack, 'slot-occupied', 'That grid area is already occupied.');
    }

    player.placements[blockId] = slot;
    broadcast(room);
    if (typeof ack === 'function') ack({ ok: true, placedCount: Object.keys(player.placements).length });
  }

  function submitRound(socket, data, ack) {
    const room = roomFor(data?.code);
    const player = room?.players.get(socket.data.playerId);
    if (!room || !player || player.socketId !== socket.id || socket.data.roomCode !== room.code) {
      return errorAck(ack, 'not-in-room', 'Join this room before submitting.');
    }
    if (room.status !== 'racing' || player.status !== 'racing') {
      return errorAck(ack, 'not-racing', 'Your round is not ready to submit.');
    }

    const round = room.rounds[player.roundIndex];
    if (data?.roundNumber !== player.roundIndex + 1
      || !isCompleteSolution(round, data?.solution)
      || !isCompleteSolution(round, player.placements)) {
      return errorAck(ack, 'invalid-solution', 'The submitted layout does not match the target.');
    }

    player.roundTimes.push(roundedSeconds(now() - player.roundStartedAt));
    player.roundStartedAt = null;
    if (player.roundIndex === room.rounds.length - 1) {
      player.status = 'finished';
      broadcast(room);
      if (typeof ack === 'function') ack({ ok: true, status: 'finished', roundTimes: [...player.roundTimes] });
      if ([...room.players.values()].every((participant) => participant.status === 'finished')) finishRoom(room);
      return;
    }

    player.status = 'intermission';
    const completedRound = player.roundIndex + 1;
    broadcast(room);
    if (typeof ack === 'function') ack({ ok: true, status: 'intermission', roundTime: player.roundTimes.at(-1) });
    player.intermissionTimer = schedule(() => {
      if (room.status !== 'racing' || player.status !== 'intermission') return;
      player.roundIndex += 1;
      player.placements = {};
      player.status = 'racing';
      player.roundStartedAt = now();
      player.intermissionTimer = null;
      io.to(player.socketId).emit('round:ready', {
        roundNumber: player.roundIndex + 1,
        completedRound,
        intermissionMs: INTERMISSION_MS,
      });
      broadcast(room);
    }, INTERMISSION_MS);
  }

  io.on('connection', (socket) => {
    socket.on('room:create', (data, ack) => {
      const name = safePlayerName(data?.name);
      if (!name) return errorAck(ack, 'name-required', 'Enter a nickname before creating a room.');
      pruneFinishedRooms();
      let code;
      try {
        code = createCode(webstorm_rooms);
      } catch (error) {
        return errorAck(ack, 'room-unavailable', error.message);
      }

      const id = safePlayerId(data?.playerId);
      const room = {
        code,
        hostPlayerId: id,
        seed: randomUUID(),
        fastMode: false,
        status: 'lobby',
        createdAt: now(),
        startedAt: null,
        finishedAt: null,
        rounds: null,
        players: new Map(),
        safetyTimer: null,
        result: null,
        tickTimer: null,
      };
      room.rounds = generateRounds(room.seed);
      room.players.set(id, {
        id,
        name,
        avatarIndex: 0,
        socketId: socket.id,
        connected: true,
        status: 'lobby',
        roundIndex: 0,
        placements: {},
        roundTimes: [],
        roundStartedAt: null,
      });
      webstorm_rooms.set(code, room);
      socket.data.roomCode = code;
      socket.data.playerId = id;
      socket.join(code);
      broadcast(room);
      if (typeof ack === 'function') ack({ ok: true, room: snapshot(room), playerId: id });
    });

    socket.on('room:join', (data, ack) => joinRoom(socket, data, ack));
    socket.on('room:start', (data, ack) => startRace(socket, data, ack));
    socket.on('round:place', (data, ack) => placeBlock(socket, data, ack));
    socket.on('round:submit', (data, ack) => submitRound(socket, data, ack));

    socket.on('disconnect', () => {
      const room = roomFor(socket.data.roomCode);
      const player = room?.players.get(socket.data.playerId);
      if (!room || !player || player.socketId !== socket.id) return;
      player.connected = false;
      if (room.hostPlayerId === player.id && room.status === 'lobby') {
        room.hostPlayerId = [...room.players.values()].find((participant) => participant.connected)?.id ?? player.id;
      }
      broadcast(room);
    });
  });

  return {
    rooms: webstorm_rooms,
    close() {
      for (const timer of scheduled) cancelTimeout(timer);
      scheduled.clear();
    },
  };
}