import crypto from "node:crypto";
import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import {
  COUNTDOWN_MS,
  MATCH_DURATION_MS,
  TICK_MS,
  addGuest,
  createRoom,
  publicSnapshot,
  setDirection,
  tickRoom,
} from "./game.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const PASSPORT_FILE = path.join(ROOT, "data", "passports.json");
const PASSPORT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;
const ROOM_CODE_PATTERN = /^[A-Z0-9]{4}$/;
const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const WAITING_ROOM_TTL_MS = 30 * 60 * 1_000;
const FINISHED_ROOM_TTL_MS = 5 * 60 * 1_000;

function roomCode(pycharm_rooms) {
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    const code = Array.from({ length: 4 }, () => ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)]).join("");
    if (!pycharm_rooms.has(code)) return code;
  }
  throw new Error("Unable to allocate a unique room code");
}

function passportIdFrom(payload) {
  const passportId = payload?.passportId;
  return typeof passportId === "string" && PASSPORT_ID_PATTERN.test(passportId) ? passportId : null;
}

function sendError(socket, message) {
  socket.emit("pycharm:error", { message });
  return { ok: false, error: message };
}

export function createGameServer({
  dataFile = PASSPORT_FILE,
  publicDir = PUBLIC_DIR,
  tickMs = TICK_MS,
  countdownMs = COUNTDOWN_MS,
  matchDurationMs = MATCH_DURATION_MS,
  random = Math.random,
} = {}) {
  const app = express();
  app.use(express.static(publicDir));
  app.get("*", (_request, response) => {
    response.sendFile(path.join(publicDir, "index.html"), (error) => {
      if (error && !response.headersSent) response.status(503).send("Build the client first with npm run build.");
    });
  });

  const server = createServer(app);
  const io = new Server(server);
  const pycharm_rooms = new Map();

  function broadcastState(room, now = Date.now()) {
    io.to(room.code).emit("pycharm:state", publicSnapshot(room, now));
  }

  function attachPlayer(socket, room, role, passportId, resumeToken) {
    const player = room.players[role];
    player.passportId = passportId;
    player.resumeToken = resumeToken;
    player.socketId = socket.id;
    player.connected = true;
    player.disconnectedAt = null;
    socket.data.roomCode = room.code;
    socket.data.role = role;
    socket.join(room.code);
  }

  function reply(socket, acknowledgement, payload) {
    if (typeof acknowledgement === "function") acknowledgement(payload);
    return payload;
  }

  io.on("connection", (socket) => {
    socket.on("pycharm:create_room", (payload = {}, acknowledgement) => {
      const passportId = passportIdFrom(payload);
      if (!passportId) return reply(socket, acknowledgement, sendError(socket, "A valid passport ID is required."));

      let code;
      try {
        code = roomCode(pycharm_rooms);
      } catch (error) {
        return reply(socket, acknowledgement, sendError(socket, error.message));
      }
      const resumeToken = crypto.randomUUID();
      const room = createRoom(code, passportId, { resumeToken, socketId: socket.id }, Date.now(), {
        countdownMs,
        matchDurationMs,
        random,
      });
      pycharm_rooms.set(code, room);
      attachPlayer(socket, room, "blue", passportId, resumeToken);
      const response = { ok: true, roomCode: code, role: "blue", resumeToken };
      reply(socket, acknowledgement, response);
      broadcastState(room);
      return response;
    });

    socket.on("pycharm:join_room", (payload = {}, acknowledgement) => {
      const passportId = passportIdFrom(payload);
      const code = typeof payload.roomCode === "string" ? payload.roomCode.toUpperCase() : "";
      if (!passportId) return reply(socket, acknowledgement, sendError(socket, "A valid passport ID is required."));
      if (!ROOM_CODE_PATTERN.test(code)) return reply(socket, acknowledgement, sendError(socket, "Enter a valid four-character room code."));
      const room = pycharm_rooms.get(code);
      if (!room || room.phase !== "waiting" || room.players.yellow) {
        return reply(socket, acknowledgement, sendError(socket, "That room is unavailable. Check the code or create a new room."));
      }

      const resumeToken = crypto.randomUUID();
      if (!addGuest(room, passportId, { resumeToken, socketId: socket.id }, Date.now())) {
        return reply(socket, acknowledgement, sendError(socket, "That room is no longer waiting for a player."));
      }
      attachPlayer(socket, room, "yellow", passportId, resumeToken);
      const response = { ok: true, roomCode: code, role: "yellow", resumeToken };
      reply(socket, acknowledgement, response);
      broadcastState(room);
      return response;
    });

    socket.on("pycharm:resume", (payload = {}, acknowledgement) => {
      const code = typeof payload.roomCode === "string" ? payload.roomCode.toUpperCase() : "";
      const room = pycharm_rooms.get(code);
      if (!room || typeof payload.resumeToken !== "string") {
        return reply(socket, acknowledgement, sendError(socket, "This game session can no longer be resumed."));
      }
      const role = ["blue", "yellow"].find((candidate) => room.players[candidate]?.resumeToken === payload.resumeToken);
      const player = role && room.players[role];
      if (!player || player.passportId !== payload.passportId) {
        return reply(socket, acknowledgement, sendError(socket, "This game session can no longer be resumed."));
      }

      const previousSocket = io.sockets.sockets.get(player.socketId);
      if (previousSocket && previousSocket.id !== socket.id) {
        previousSocket.data.roomCode = null;
        previousSocket.data.role = null;
        previousSocket.disconnect(true);
      }
      attachPlayer(socket, room, role, player.passportId, player.resumeToken);
      const response = { ok: true, roomCode: code, role, resumeToken: player.resumeToken };
      reply(socket, acknowledgement, response);
      broadcastState(room);
      return response;
    });

    socket.on("pycharm:input", (payload = {}) => {
      const room = pycharm_rooms.get(socket.data.roomCode);
      const role = socket.data.role;
      if (!room || room.phase !== "playing" || !role || room.players[role]?.socketId !== socket.id) return;
      setDirection(room, role, payload.direction);
    });

    socket.on("disconnect", () => {
      const room = pycharm_rooms.get(socket.data.roomCode);
      const player = room?.players[socket.data.role];
      if (!player || player.socketId !== socket.id) return;
      player.connected = false;
      player.disconnectedAt = Date.now();
      broadcastState(room);
    });
  });

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of pycharm_rooms) {
      if (room.phase === "waiting") {
        if (now - room.createdAt >= WAITING_ROOM_TTL_MS) pycharm_rooms.delete(code);
        continue;
      }
      if (room.phase === "finished") {
        if (room.finishedAt !== null && now - room.finishedAt >= FINISHED_ROOM_TTL_MS) pycharm_rooms.delete(code);
        continue;
      }
      try {
        const finished = tickRoom(room, now, dataFile);
        broadcastState(room, now);
        if (finished) {
          io.to(room.code).emit("pycharm:game_over", {
            roomCode: room.code,
            results: room.results,
            completedIsland: "pycharm",
          });
        }
      } catch (error) {
        console.error(`Unable to advance PyCharm room ${room.code}:`, error);
        io.to(room.code).emit("pycharm:error", { message: "The match could not be saved. Please contact the event team." });
      }
    }
  }, tickMs);
  timer.unref();

  return {
    app,
    server,
    io,
    pycharm_rooms,
    listen(port = Number(process.env.PORT) || 3000, host = process.env.HOST || "0.0.0.0") {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          resolve(server.address());
        });
      });
    },
    close() {
      clearInterval(timer);
      return new Promise((resolve) => io.close(resolve));
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const game = createGameServer();
  game.listen().then(({ port }) => {
    console.log(`PyCharm Valley is ready at http://localhost:${port}`);
  }).catch((error) => {
    console.error("Unable to start PyCharm Valley:", error);
    process.exitCode = 1;
  });
}