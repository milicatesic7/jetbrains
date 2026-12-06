import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { io as createClient } from "socket.io-client";
import { createGameServer } from "../server/index.js";

function connect(url) {
  const socket = createClient(url, { transports: ["websocket"], reconnection: false });
  return new Promise((resolve, reject) => {
    socket.once("connect", () => resolve(socket));
    socket.once("connect_error", reject);
  });
}

function emitWithAck(socket, event, payload) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${event} acknowledgement timed out`)), 1_000);
    socket.emit(event, payload, (response) => {
      clearTimeout(timeout);
      resolve(response);
    });
  });
}

function eventOnce(socket, name, timeoutMs = 3_000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(name, receive);
      reject(new Error(`${name} event timed out`));
    }, timeoutMs);
    function receive(payload) {
      clearTimeout(timeout);
      resolve(payload);
    }
    socket.once(name, receive);
  });
}

test("two Socket.IO clients create/join, resume safely, sync state, and both receive island unlocks without stamp rewards", async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "pycharm-socket-"));
  const dataFile = path.join(directory, "passports.json");
  const game = createGameServer({ dataFile, tickMs: 150, countdownMs: 120, matchDurationMs: 1_200, random: () => 0.42 });
  const address = await game.listen(0, "127.0.0.1");
  const url = `http://127.0.0.1:${address.port}`;
  const sockets = [];
  context.after(async () => {
    for (const socket of sockets) socket.disconnect();
    await game.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  const host = await connect(url);
  const guest = await connect(url);
  sockets.push(host, guest);
  const hostSnapshot = eventOnce(host, "pycharm:state");
  const hostRoom = await emitWithAck(host, "pycharm:create_room", { passportId: "host-passport" });
  assert.equal(hostRoom.ok, true);
  assert.equal(hostRoom.role, "blue");
  assert.match(hostRoom.roomCode, /^[A-Z0-9]{4}$/);
  assert.equal((await hostSnapshot).phase, "waiting");

  const guestSnapshot = eventOnce(guest, "pycharm:state");
  const hostPairedSnapshot = eventOnce(host, "pycharm:state");
  const guestRoom = await emitWithAck(guest, "pycharm:join_room", { passportId: "guest-passport", roomCode: hostRoom.roomCode });
  assert.equal(guestRoom.ok, true);
  assert.equal(guestRoom.role, "yellow");
  assert.equal((await guestSnapshot).phase, "countdown");
  const pairedState = await hostPairedSnapshot;
  assert.equal(pairedState.players.yellow.connected, true);
  assert.equal(pairedState.players.blue.color, "#3776AB");
  assert.equal(pairedState.players.yellow.color, "#FFD343");

  const guestOver = eventOnce(guest, "pycharm:game_over", 3_000);
  host.disconnect();
  const resumedHost = await connect(url);
  sockets.push(resumedHost);
  const resumedSnapshot = eventOnce(resumedHost, "pycharm:state");
  const resumed = await emitWithAck(resumedHost, "pycharm:resume", {
    passportId: "host-passport",
    roomCode: hostRoom.roomCode,
    resumeToken: hostRoom.resumeToken,
  });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.role, "blue");
  const resumedState = await resumedSnapshot;
  assert.equal(resumedState.players.blue.connected, true);
  for (const role of ["blue", "yellow"]) {
    assert.equal(resumedState.players[role].color, pairedState.players[role].color);
  }
  const hostOver = eventOnce(resumedHost, "pycharm:game_over", 3_000);

  const [hostResult, guestResult] = await Promise.all([hostOver, guestOver]);
  assert.equal(hostResult.completedIsland, "pycharm");
  assert.equal(guestResult.completedIsland, "pycharm");
  assert.equal("stamp" in hostResult, false);
  assert.equal("stamp" in guestResult, false);
  assert.equal(Number.isInteger(hostResult.results.blue.score), true);
  assert.equal(Number.isInteger(hostResult.results.yellow.score), true);
  assert.equal(game.pycharm_rooms.get(hostRoom.roomCode).phase, "finished");

  const passports = JSON.parse(fs.readFileSync(dataFile, "utf8")).passports;
  assert.deepEqual(passports["host-passport"].completedIslands, ["pycharm"]);
  assert.deepEqual(passports["guest-passport"].completedIslands, ["pycharm"]);
  assert.equal("stamps" in passports["host-passport"], false);
  assert.equal("stamps" in passports["guest-passport"], false);
});