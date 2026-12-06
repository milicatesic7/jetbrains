export const ROWS = 22;
export const COLUMNS = 15;
export const TICK_MS = 150;
export const MATCH_DURATION_MS = 90_000;
export const COUNTDOWN_MS = 3_000;
export const COLORS = Object.freeze({ blue: "#3776AB", yellow: "#FFD343" });
export const DIRECTIONS = Object.freeze({
  up: { row: -1, col: 0 },
  down: { row: 1, col: 0 },
  left: { row: 0, col: -1 },
  right: { row: 0, col: 1 },
});

const OPPOSITE = Object.freeze({ up: "down", down: "up", left: "right", right: "left" });
export const roleOrder = ["blue", "yellow"];

function isInside(row, col) {
  return row >= 0 && row < ROWS && col >= 0 && col < COLUMNS;
}

function playerStart(role) {
  if (role === "blue") {
    return { snake: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 3 }], direction: "down" };
  }
  return {
    snake: [
      { row: ROWS - 1, col: COLUMNS - 1 },
      { row: ROWS - 1, col: COLUMNS - 2 },
      { row: ROWS - 1, col: COLUMNS - 3 },
      { row: ROWS - 1, col: COLUMNS - 4 },
    ],
    direction: "up",
  };
}

function createPlayer(role, passportId, credentials) {
  const start = playerStart(role);
  return {
    role,
    passportId,
    resumeToken: credentials.resumeToken,
    socketId: credentials.socketId,
    connected: true,
    disconnectedAt: null,
    snake: start.snake,
    direction: start.direction,
    nextDirection: start.direction,
    score: 0,
    alive: true,
  };
}

export function createRoom(code, passportId, credentials, now = Date.now(), options = {}) {
  const room = {
    code,
    phase: "waiting",
    createdAt: now,
    finishedAt: null,
    countdownEndsAt: null,
    startedAt: null,
    endsAt: null,
    countdownMs: options.countdownMs ?? COUNTDOWN_MS,
    matchDurationMs: options.matchDurationMs ?? MATCH_DURATION_MS,
    random: options.random ?? Math.random,
    players: { blue: createPlayer("blue", passportId, credentials), yellow: null },
    food: null,
    results: null,
  };
  return room;
}

export function addGuest(room, passportId, credentials, now = Date.now()) {
  if (room.phase !== "waiting" || room.players.yellow) return false;
  room.players.yellow = createPlayer("yellow", passportId, credentials);
  room.phase = "countdown";
  room.countdownEndsAt = now + room.countdownMs;
  spawnFood(room);
  return true;
}

export function setDirection(room, role, direction) {
  const player = room.players[role];
  if (!player || !DIRECTIONS[direction] || OPPOSITE[player.direction] === direction) return false;
  player.nextDirection = direction;
  return true;
}

export function spawnFood(room) {
  const openCells = [];
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLUMNS; col += 1) {
      const occupied = roleOrder.some((role) => room.players[role]?.snake.some((part) => part.row === row && part.col === col));
      if (!occupied) openCells.push({ row, col });
    }
  }
  if (openCells.length === 0) {
    room.food = null;
    return false;
  }
  const index = Math.min(openCells.length - 1, Math.floor(room.random() * openCells.length));
  room.food = openCells[index];
  return true;
}

export function movePlayer(room, player, opponent) {
  if (!player?.alive) return false;
  if (OPPOSITE[player.direction] !== player.nextDirection) player.direction = player.nextDirection;
  const vector = DIRECTIONS[player.direction];
  const head = player.snake[0];
  const next = { row: head.row + vector.row, col: head.col + vector.col };
  const eating = room.food?.row === next.row && room.food?.col === next.col;
  const ownBody = eating ? player.snake : player.snake.slice(0, -1);
  const hitsWall = !isInside(next.row, next.col);
  const hitsOpponent = opponent?.snake.some((segment) => segment.row === next.row && segment.col === next.col) ?? false;
  const hitsSelf = ownBody.some((segment) => segment.row === next.row && segment.col === next.col);

  if (hitsWall || hitsOpponent || hitsSelf) {
    player.alive = false;
    return false;
  }

  player.snake = eating ? [next, ...player.snake] : [next, ...player.snake.slice(0, -1)];
  if (eating) {
    player.score += 1;
    room.food = null;
  }
  return eating;
}

