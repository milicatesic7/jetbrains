import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  COLUMNS,
  ROWS,
  addGuest,
  createRoom,
  finalizeMatch,
  publicSnapshot,
  setDirection,
  tickRoom,
} from "../server/game.js";

function roomWithPlayers(options = {}) {
  const room = createRoom("PY42", "passport-blue", { resumeToken: "blue-token", socketId: "blue-socket" }, 0, options);
  assert.equal(addGuest(room, "passport-yellow", { resumeToken: "yellow-token", socketId: "yellow-socket" }, 0), true);
  return room;
}

test("rooms start countdown with two snakes and food on an open cell", () => {
  const room = roomWithPlayers();
  const snapshot = publicSnapshot(room, 0);

  assert.equal(snapshot.phase, "countdown");
  assert.equal(snapshot.rows, ROWS);
  assert.equal(snapshot.columns, COLUMNS);
  assert.equal(snapshot.players.blue.snake.length, 4);
  assert.equal(snapshot.players.yellow.snake.length, 4);
  assert.equal(snapshot.players.blue.score, 0);
  assert.ok(snapshot.food.row >= 0 && snapshot.food.row < ROWS);
  assert.ok(snapshot.food.col >= 0 && snapshot.food.col < COLUMNS);
  assert.equal(Object.values(snapshot.players).some((player) => player.snake.some((part) => part.row === snapshot.food.row && part.col === snapshot.food.col)), false);
  assert.equal(snapshot.countdown, 3);
});

test("direction intents reject immediate 180-degree reversal", () => {
  const room = roomWithPlayers();
  assert.equal(setDirection(room, "blue", "up"), false);
  assert.equal(setDirection(room, "blue", "left"), true);
  assert.equal(room.players.blue.nextDirection, "left");
  assert.equal(setDirection(room, "blue", "sideways"), false);
});

test("eating food grows the snake, increases its score, and respawns food", () => {
  const room = roomWithPlayers({ countdownMs: 0 });
  room.food = { row: 1, col: 0 };
  tickRoom(room, 0);

  assert.equal(room.players.blue.snake.length, 5);
  assert.equal(room.players.blue.score, 1);
  assert.notDeepEqual(room.food, { row: 1, col: 0 });
  assert.equal(room.players.blue.snake.some((part) => part.row === room.food.row && part.col === room.food.col), false);
});

test("wall collisions end the match and award the surviving snake", () => {
  const room = roomWithPlayers({ countdownMs: 0 });
  tickRoom(room, 0);
  room.players.blue.snake = [{ row: 0, col: 0 }, { row: 1, col: 0 }, { row: 1, col: 1 }, { row: 0, col: 1 }];
  room.players.blue.direction = "up";
  room.players.blue.nextDirection = "up";
  assert.equal(tickRoom(room, 150), true);

  assert.equal(room.phase, "finished");
  assert.equal(room.players.blue.alive, false);
  assert.equal(room.players.yellow.alive, true);
  assert.equal(publicSnapshot(room, 150).results.winner, "yellow");
});

test("hitting the opponent's body ends the match", () => {
  const room = roomWithPlayers({ countdownMs: 0 });
  tickRoom(room, 0);
  room.players.blue.snake = [{ row: 9, col: 7 }, { row: 8, col: 7 }, { row: 8, col: 6 }, { row: 8, col: 5 }];
  room.players.blue.direction = "right";
  room.players.blue.nextDirection = "right";
  room.players.yellow.snake = [{ row: 10, col: 9 }, { row: 10, col: 8 }, { row: 9, col: 8 }, { row: 9, col: 9 }];
  room.players.yellow.direction = "right";
  room.players.yellow.nextDirection = "right";

  assert.equal(tickRoom(room, 150), true);
  assert.equal(room.phase, "finished");
  assert.equal(room.players.blue.alive, false);
  assert.equal(room.players.yellow.alive, true);
  assert.equal(room.results.winner, "yellow");
});

test("match completion unlocks PyCharm for both players and removes legacy stamp data, idempotently", (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pycharm-arena-"));
  const filePath = path.join(directory, "passports.json");
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.writeFileSync(filePath, JSON.stringify({ passports: {
    "passport-blue": { completedIslands: ["other-island"], stamps: ["old-stamp"], stamp: { id: "old-stamp" } },
    "passport-yellow": { stamps: ["old-stamp"] },
  } }));
  const room = roomWithPlayers({ countdownMs: 0, matchDurationMs: 10 });
  tickRoom(room, 0, filePath);
  assert.equal(tickRoom(room, 10, filePath), true);
  const firstResults = room.results;
  finalizeMatch(room, filePath);
  assert.equal(room.results, firstResults);

  const saved = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.deepEqual(saved.passports["passport-blue"].completedIslands, ["other-island", "pycharm"]);
  assert.deepEqual(saved.passports["passport-yellow"].completedIslands, ["pycharm"]);
  for (const passportId of ["passport-blue", "passport-yellow"]) {
    assert.equal("stamps" in saved.passports[passportId], false);
    assert.equal("stamp" in saved.passports[passportId], false);
  }
});