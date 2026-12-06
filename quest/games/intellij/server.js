const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { Server } = require('socket.io');
const { createRoomManager } = require('./game');
const { createPlayerStore } = require('./store');

function createServer({ dataFile, timeoutMs, intermissionMs } = {}) {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, { cors: { origin: true } });
  const store = createPlayerStore(dataFile);
  const manager = createRoomManager({
    io,
    persistUnlocks: (playerIds) => store.unlockIslandForPlayers(playerIds, 'intellij'),
    timeoutMs,
    intermissionMs,
  });
  const distPath = path.join(__dirname, 'dist');

  app.get('/health', (_request, response) => response.json({ status: 'ok' }));
  if (fs.existsSync(distPath)) app.use(express.static(distPath));
  app.use((request, response, next) => {
    const indexPath = path.join(distPath, 'index.html');
    if (request.method === 'GET' && fs.existsSync(indexPath)) {
      response.sendFile(indexPath);
      return;
    }
    next();
  });

  io.on('connection', (socket) => manager.attach(socket, store));

  return {
    app,
    httpServer,
    io,
    manager,
    store,
    listen(port = Number(process.env.PORT) || 3002, host = '0.0.0.0') {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          httpServer.off('error', reject);
          resolve(httpServer.address());
        });
      });
    },
    close() {
      manager.close();
      return new Promise((resolve) => io.close(() => resolve()));
    },
  };
}

if (require.main === module) {
  const server = createServer();
  server.listen().then((address) => {
    console.log(`IntelliJ Kingdom listening on http://0.0.0.0:${address.port}`);
  });
}

module.exports = { createServer };