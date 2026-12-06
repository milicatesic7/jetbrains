import fs from "node:fs";
import path from "node:path";

import { ROWS, COLUMNS, COLORS, roleOrder, movePlayer, spawnFood } from "./snake.js";
export { ROWS, COLUMNS, TICK_MS, MATCH_DURATION_MS, COUNTDOWN_MS, COLORS, DIRECTIONS, createRoom, addGuest, setDirection } from "./snake.js";

export function calculateResults(room) {
  const blue = room.players.blue;
  const yellow = room.players.yellow;
  const alivePlayers = roleOrder.filter((role) => room.players[role]?.alive);
  const winner = alivePlayers.length === 1
    ? alivePlayers[0]
    : blue.score === yellow.score ? null : blue.score > yellow.score ? "blue" : "yellow";
  const badges = {
    blue: winner === "blue" ? "Lead Developer" : "Pair Programmer",
    yellow: winner === "yellow" ? "Lead Developer" : "Pair Programmer",
  };
  return {
    blue: { score: blue.score, length: blue.snake.length, badge: badges.blue },
    yellow: { score: yellow.score, length: yellow.snake.length, badge: badges.yellow },
    winner,
  };
}

export function persistCompletion(room, filePath) {
  const store = readPassportStore(filePath);
  for (const role of roleOrder) {
    const player = room.players[role];
    if (!player) continue;
    const passport = store.passports[player.passportId] && typeof store.passports[player.passportId] === "object"
      ? store.passports[player.passportId]
      : {};
    if (!Array.isArray(passport.completedIslands)) passport.completedIslands = [];
    if (!passport.completedIslands.includes("pycharm")) passport.completedIslands.push("pycharm");
    delete passport.stamps;
    delete passport.stamp;
    store.passports[player.passportId] = passport;
  }
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  fs.renameSync(temporaryPath, filePath);
}

function readPassportStore(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || !parsed.passports || typeof parsed.passports !== "object") {
      throw new Error("Invalid passport store format");
    }
    return parsed;
  } catch (error) {
    if (error.code === "ENOENT") return { passports: {} };
    throw error;
  }
}

export function finalizeMatch(room, filePath, now = Date.now()) {
  if (room.results) return room.results;
  const results = calculateResults(room);
  persistCompletion(room, filePath);
  room.phase = "finished";
  room.finishedAt = now;
  room.results = results;
  return room.results;
}

export function tickRoom(room, now = Date.now(), filePath) {
  if (room.phase === "countdown") {
    if (now < room.countdownEndsAt) return false;
    room.phase = "playing";
    room.startedAt = room.countdownEndsAt;
    room.endsAt = room.startedAt + room.matchDurationMs;
  }
  if (room.phase !== "playing") return false;
  if (now >= room.endsAt) {
    finishMatch(room, now, filePath);
    return true;
  }

  let foodEaten = false;
  for (const role of roleOrder) {
    const player = room.players[role];
    const opponent = room.players[role === "blue" ? "yellow" : "blue"];
    foodEaten = movePlayer(room, player, opponent) || foodEaten;
  }
  if (room.players.blue.alive && room.players.yellow.alive && (!foodEaten || spawnFood(room))) return false;
  finishMatch(room, now, filePath);
  return true;
}

function finishMatch(room, now, filePath) {
  if (filePath) {
    finalizeMatch(room, filePath, now);
    return;
  }
  room.phase = "finished";
  room.finishedAt = now;
  room.results = calculateResults(room);
}

export function publicSnapshot(room, now = Date.now()) {
  const players = {};
  for (const role of roleOrder) {
    const player = room.players[role];
    players[role] = player ? {
      connected: player.connected,
      color: COLORS[role],
      direction: player.direction,
      score: player.score,
      alive: player.alive,
      snake: player.snake.map((segment) => ({ ...segment })),
    } : null;
  }
  return {
    code: room.code,
    phase: room.phase,
    rows: ROWS,
    columns: COLUMNS,
    players,
    food: room.food ? { ...room.food } : null,
    countdown: room.phase === "countdown" ? Math.max(1, Math.ceil((room.countdownEndsAt - now) / 1_000)) : null,
    runBanner: room.phase === "playing" && now - room.startedAt < 700,
    remainingMs: room.phase === "playing" ? Math.max(0, room.endsAt - now) : room.phase === "countdown" ? room.matchDurationMs : 0,
    results: room.results,
  };
}