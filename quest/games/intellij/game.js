const { randomBytes } = require('node:crypto');

const ROUND_LAYOUTS = [
  { columns: 4, rows: 4, pairs: 3, unused: 4 },
  { columns: 4, rows: 5, pairs: 4, unused: 4 },
  { columns: 5, rows: 5, pairs: 5, unused: 5 },
];
const MODULES = [
  { name: 'Service', color: 'orange', icon: '⬡' },
  { name: 'Controller', color: 'blue', icon: '⌘' },
  { name: 'Model', color: 'purple', icon: '◇' },
  { name: 'View', color: 'pink', icon: '▦' },
  { name: 'Utility', color: 'teal', icon: '⌁' },
];
const PLACEMENTS = [
  'Principal Architect',
  'Lead Refactorer',
  'Code Inspector',
  'Kingdom Explorer',
];

function hashSeed(value) {
  let hash = 2166136261;
  for (const character of String(value)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomGenerator(seed) {
  let state = hashSeed(seed);
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createBoard(seed, roundIndex, fast = false) {
  const layout = fast
    ? { columns: 3, rows: 3, pairs: 2, unused: 2 }
    : ROUND_LAYOUTS[roundIndex];
  const tiles = [];

  for (let pair = 0; pair < layout.pairs; pair += 1) {
    const module = MODULES[pair % MODULES.length];
    for (let copy = 0; copy < 2; copy += 1) {
      tiles.push({
        kind: 'duplicate',
        pairId: `r${roundIndex + 1}-p${pair + 1}`,
        name: module.name,
        color: module.color,
        icon: module.icon,
      });
    }
  }
  for (let index = 0; index < layout.unused; index += 1) {
    tiles.push({ kind: 'unused', name: 'Unused', color: 'gray', icon: '⌫' });
  }
  while (tiles.length < layout.columns * layout.rows) {
    tiles.push({ kind: 'anchor', name: 'Valid', color: 'green', icon: '✓' });
  }

  const random = randomGenerator(`${seed}:${roundIndex}:${fast ? 'fast' : 'full'}`);
  for (let index = tiles.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [tiles[index], tiles[swapIndex]] = [tiles[swapIndex], tiles[index]];
  }

  return {
    round: roundIndex + 1,
    columns: layout.columns,
    rows: layout.rows,
    tiles: tiles.map((tile, index) => ({ id: `r${roundIndex + 1}-t${index + 1}`, ...tile })),
  };
}

function createBoards(seed, fast = false) {
  return ROUND_LAYOUTS.map((_, index) => createBoard(seed, index, fast));
}

function createRoomManager({
  io,
  persistUnlocks = async () => {},
  now = Date.now,
  timeoutMs = 150_000,
  intermissionMs = 2_000,
  makeCode = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = randomBytes(4);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
  },
} = {}) {
  const rooms = new Map();

  const publicPlayer = (player, room) => ({
    id: player.id,
    nickname: player.nickname,
    avatar: player.avatar,
    connected: player.connected,
    round: player.currentRound === null ? 0 : player.currentRound + 1,
    remaining: player.status === 'playing' ? countRemaining(room, player) : 0,
    elapsedSeconds: player.finishedAt
      ? Number(((player.finishedAt - room.startedAt) / 1000).toFixed(2))
      : room.startedAt
        ? Number(((now() - room.startedAt) / 1000).toFixed(2))
        : 0,
    phase: player.status,
  });

  function countRemaining(room, player) {
    if (player.currentRound === null || !player.tileStates) return 0;
    const board = room.boards[player.currentRound];
    const pendingPairs = new Set();
    let unused = 0;
    board.tiles.forEach((tile, index) => {
      if (tile.kind === 'duplicate' && player.tileStates[index] !== 'merged' && player.tileStates[index] !== 'merged-hidden') {
        pendingPairs.add(tile.pairId);
      }
      if (tile.kind === 'unused' && player.tileStates[index] === 'pending') unused += 1;
    });
    return pendingPairs.size + unused;
  }

  function playerForSocket(socket) {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.data.playerId);
    return room && player ? { room, player } : null;
  }

  function stateFor(room) {
    return {
      code: room.code,
      status: room.status,
      fast: room.fast,
      startedAt: room.startedAt,
      deadlineAt: room.deadlineAt,
      maxPlayers: 4,
      players: Array.from(room.players.values(), (player) => publicPlayer(player, room)),
    };
  }

  function emitRoomState(room) {
    io.to(room.code).emit('room:state', stateFor(room));
  }

  function emitProgress(room) {
    io.to(room.code).emit('game:progress', stateFor(room));
  }

  function emitPlayerState(socket, room, player, feedback = null) {
    if (!socket || !player.tileStates || player.currentRound === null) return;
    socket.emit('player:state', {
      round: player.currentRound + 1,
      tileStates: player.tileStates,
      selectedTile: player.selectedTile,
      remaining: countRemaining(room, player),
      phase: player.status,
      elapsedSeconds: Number(((now() - room.startedAt) / 1000).toFixed(2)),
      roundStartedAt: player.roundStartedAt,
      feedback,
    });
  }

  function registerProfile(socket, payload, store) {
    const id = typeof payload?.id === 'string' ? payload.id.trim().slice(0, 80) : '';
    const nickname = typeof payload?.nickname === 'string' ? payload.nickname.trim().slice(0, 18) : '';
    const avatar = typeof payload?.avatar === 'string' ? payload.avatar.trim().slice(0, 12) : '';
    if (!id || !nickname || !avatar) throw new Error('Choose a nickname and avatar to continue.');
    const profile = store.saveProfile({ id, nickname, avatar });
    socket.data.playerId = profile.id;
    socket.emit('profile:state', profile);
    return profile;
  }

  function joinRoom(socket, room, profile) {
    if (room.status !== 'lobby' && !room.players.has(profile.id)) {
      throw new Error('This game has already started.');
    }
    let player = room.players.get(profile.id);
    if (!player && room.players.size >= 4) throw new Error('This room already has 4 players.');
    if (!player) {
      player = {
        id: profile.id,
        nickname: profile.nickname,
        avatar: profile.avatar,
        connected: true,
        socketId: socket.id,
        currentRound: null,
        tileStates: null,
        selectedTile: null,
        roundStartedAt: null,
        roundTimes: [],
        finishedAt: null,
        status: 'lobby',
        intermissionTimer: null,
      };
      room.players.set(player.id, player);
    } else {
      const previousSocket = io.sockets.sockets.get(player.socketId);
      if (previousSocket && previousSocket.id !== socket.id) {
        previousSocket.leave(room.code);
        previousSocket.data.roomCode = null;
      }
      player.nickname = profile.nickname;
      player.avatar = profile.avatar;
      player.connected = true;
      player.socketId = socket.id;
    }
    socket.data.playerId = profile.id;
    socket.data.roomCode = room.code;
    socket.join(room.code);
    socket.emit('room:joined', { code: room.code });
    emitRoomState(room);
    if (room.status === 'running') {
      socket.emit('game:started', { code: room.code, seed: room.seed, boards: room.boards, startedAt: room.startedAt });
      emitPlayerState(socket, room, player);
    } else if (room.status === 'complete') {
      socket.emit('game:completed', room.result);
    }
  }

  function removeFromLobby(socket) {
    const current = playerForSocket(socket);
    if (!current) return;
    const { room, player } = current;
    socket.leave(room.code);
    socket.data.roomCode = null;
    if (room.status === 'lobby') {
      room.players.delete(player.id);
      if (!room.players.size) rooms.delete(room.code);
      else emitRoomState(room);
    } else {
      player.connected = false;
      emitProgress(room);
    }
  }

  async function finishRoom(room, reason) {
    if (!room || room.status !== 'running') return;
    room.status = 'completing';
    clearTimeout(room.timeout);
    for (const player of room.players.values()) clearTimeout(player.intermissionTimer);
    const finishedAt = now();
    const standings = Array.from(room.players.values())
      .map((player) => {
        const totalMs = player.finishedAt
          ? player.finishedAt - room.startedAt
          : Math.min(finishedAt - room.startedAt, timeoutMs);
        return {
          playerId: player.id,
          nickname: player.nickname,
          avatar: player.avatar,
          totalSeconds: Number((totalMs / 1000).toFixed(2)),
          roundTimes: player.roundTimes.map((seconds) => Number(seconds.toFixed(2))),
          finished: Boolean(player.finishedAt),
        };
      })
      .sort((left, right) => left.totalSeconds - right.totalSeconds);
    standings.forEach((entry, index) => {
      entry.place = index + 1;
      entry.title = PLACEMENTS[index];
    });

    try {
      await persistUnlocks(Array.from(room.players.keys()));
    } catch (error) {
      room.status = 'running';
      room.timeout = setTimeout(() => finishRoom(room, 'timeout'), 1_000);
      io.to(room.code).emit('room:error', { message: 'Could not save island unlocks. Retrying shortly.' });
      return;
    }

    room.status = 'complete';
    room.result = {
      reason,
      island: 'intellij',
      unlockedPlayers: Array.from(room.players.keys()),
      standings,
    };
    for (const player of room.players.values()) player.status = 'complete';
    emitProgress(room);
    io.to(room.code).emit('game:completed', room.result);
  }

  function finishRound(room, player) {
    const completedAt = now();
    const seconds = Number(((completedAt - player.roundStartedAt) / 1000).toFixed(2));
    player.roundTimes.push(seconds);
    player.selectedTile = null;
    if (player.currentRound === 2) {
      player.status = 'finished';
      player.finishedAt = completedAt;
      io.to(room.code).emit('round:completed', {
        playerId: player.id,
        round: 3,
        seconds,
        final: true,
      });
      emitProgress(room);
      if (Array.from(room.players.values()).every((participant) => participant.status === 'finished')) {
        void finishRoom(room, 'all-finished');
      }
      return;
    }

    player.status = 'intermission';
    io.to(room.code).emit('round:completed', {
      playerId: player.id,
      round: player.currentRound + 1,
      seconds,
      final: false,
    });
    emitPlayerState(io.sockets.sockets.get(player.socketId), room, player);
    emitProgress(room);
    player.intermissionTimer = setTimeout(() => {
      if (room.status !== 'running' || player.status !== 'intermission') return;
      player.currentRound += 1;
      player.tileStates = room.boards[player.currentRound].tiles.map(() => 'pending');
      player.roundStartedAt = now();
      player.selectedTile = null;
      player.status = 'playing';
      const socket = io.sockets.sockets.get(player.socketId);
      emitPlayerState(socket, room, player);
      emitProgress(room);
    }, intermissionMs);
  }

  function startRoom(socket) {
    const current = playerForSocket(socket);
    if (!current) throw new Error('Join a room before starting.');
    const { room } = current;
    if (room.status !== 'lobby') throw new Error('This game has already started.');
    if (Array.from(room.players.values()).filter((player) => player.connected).length < 2) {
      throw new Error('At least 2 connected players are required to start.');
    }
    room.status = 'running';
    room.startedAt = now();
    room.deadlineAt = room.startedAt + timeoutMs;
    room.boards = createBoards(room.seed, room.fast);
    for (const player of room.players.values()) {
      player.currentRound = 0;
      player.tileStates = room.boards[0].tiles.map(() => 'pending');
      player.roundStartedAt = room.startedAt;
      player.status = 'playing';
    }
    room.timeout = setTimeout(() => void finishRoom(room, 'timeout'), timeoutMs);
    io.to(room.code).emit('game:started', {
      code: room.code,
      seed: room.seed,
      boards: room.boards,
      startedAt: room.startedAt,
      deadlineAt: room.deadlineAt,
    });
    for (const player of room.players.values()) {
      emitPlayerState(io.sockets.sockets.get(player.socketId), room, player);
    }
    emitProgress(room);
    emitRoomState(room);
  }

  function tapTile(socket, payload) {
    const current = playerForSocket(socket);
    if (!current) throw new Error('Join a room before playing.');
    const { room, player } = current;
    if (room.status !== 'running' || player.status !== 'playing') throw new Error('Your board is not active right now.');
    const tileIndex = Number(payload?.tileIndex);
    const board = room.boards[player.currentRound];
    if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= board.tiles.length) {
      throw new Error('That tile is not on this board.');
    }
    const tile = board.tiles[tileIndex];
    let feedback = 'selected';
    if (tile.kind === 'anchor') {
      feedback = 'anchor';
    } else if (tile.kind === 'unused') {
      if (player.tileStates[tileIndex] === 'pending') {
        player.tileStates[tileIndex] = 'cleared';
        feedback = 'cleaned';
      }
    } else if (player.tileStates[tileIndex] === 'pending') {
      if (player.selectedTile === tileIndex) {
        player.selectedTile = null;
        feedback = 'deselected';
      } else if (player.selectedTile === null) {
        player.selectedTile = tileIndex;
      } else {
        const selected = player.selectedTile;
        if (board.tiles[selected].pairId === tile.pairId) {
          player.tileStates[selected] = 'merged';
          player.tileStates[tileIndex] = 'merged-hidden';
          player.selectedTile = null;
          feedback = 'merged';
        } else {
          player.selectedTile = tileIndex;
          feedback = 'mismatch';
        }
      }
    }
    const target = io.sockets.sockets.get(player.socketId);
    emitPlayerState(target, room, player, { kind: feedback, tileIndex });
    emitProgress(room);
    if (countRemaining(room, player) === 0) finishRound(room, player);
  }

  function attach(socket, store) {
    socket.on('profile:register', (payload = {}) => {
      try {
        registerProfile(socket, payload, store);
      } catch (error) {
        socket.emit('room:error', { message: error.message });
      }
    });
    socket.on('room:create', (payload = {}) => {
      try {
        const profile = registerProfile(socket, payload, store);
        let code = makeCode();
        while (rooms.has(code)) code = makeCode();
        const room = {
          code,
          seed: randomBytes(6).toString('hex'),
          fast: payload.fast === true,
          status: 'lobby',
          players: new Map(),
          startedAt: null,
          deadlineAt: null,
          timeout: null,
          boards: null,
          result: null,
        };
        rooms.set(code, room);
        joinRoom(socket, room, profile);
        socket.emit('room:created', { code });
      } catch (error) {
        socket.emit('room:error', { message: error.message });
      }
    });
    socket.on('room:join', (payload = {}) => {
      try {
        const profile = registerProfile(socket, payload, store);
        const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error('Enter a valid 4-character room code.');
        const room = rooms.get(code);
        if (!room) throw new Error('Room not found. Check the code and try again.');
        joinRoom(socket, room, profile);
      } catch (error) {
        socket.emit('room:error', { message: error.message });
      }
    });
    socket.on('room:start', () => {
      try {
        startRoom(socket);
      } catch (error) {
        socket.emit('room:error', { message: error.message });
      }
    });
    socket.on('tile:tap', (payload = {}) => {
      try {
        tapTile(socket, payload);
      } catch (error) {
        socket.emit('room:error', { message: error.message });
      }
    });
    socket.on('room:leave', () => removeFromLobby(socket));
    socket.on('disconnect', () => removeFromLobby(socket));
  }

  function close() {
    for (const room of rooms.values()) {
      clearTimeout(room.timeout);
      for (const player of room.players.values()) clearTimeout(player.intermissionTimer);
    }
    rooms.clear();
  }

  return { attach, close, rooms };
}

module.exports = { createBoard, createBoards, createRoomManager, ROUND_LAYOUTS };