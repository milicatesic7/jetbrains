import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { createProfileStore } from './profiles.js';
import { createRoomManager } from './room-manager.js';

const directory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.join(directory, '..');
const clientBuildDirectory = path.join(projectDirectory, 'dist');
const port = Number.parseInt(process.env.PORT ?? '3001', 10);

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const profileStore = createProfileStore();
const roomManager = createRoomManager({ io, profileStore });

if (fs.existsSync(clientBuildDirectory)) {
  app.use(express.static(clientBuildDirectory));
  app.get('/{*path}', (request, response) => {
    response.sendFile(path.join(clientBuildDirectory, 'index.html'));
  });
} else {
  app.get('/', (request, response) => {
    response.status(503).send('Build the client with npm run build, or run the Vite dev server with npm run dev.');
  });
}

server.listen(port, '0.0.0.0', () => {
  console.log(`WebStorm Layout Sprint server listening on http://0.0.0.0:${port}`);
});

function shutdown() {
  roomManager.close();
  io.close(() => server.close());
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);