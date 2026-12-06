# PyCharm Valley — Snake Duel

The first PyCharm Valley island is a two-player, server-authoritative classic snake game. Players steer growing snakes to eat food; hitting a wall or either snake's body ends the match. The Node.js server owns every room and game tick; the React client only sends direction intents and renders state. All UI styling, QR generation, fonts, and icons are local (system fonts and bundled npm modules; no runtime CDN/assets).

## Run locally

```powershell
npm install
npm start
```

Open `http://localhost:3000` on both devices. To join from a phone, make the host reachable on the same network and use the QR code or four-character room code. `python main.py` is also available as a launcher after `npm install`. `npm test` runs the game and Socket.IO integration tests.

The server stores island unlocks in `data/passports.json`. A completed match adds `"pycharm"` to `completedIslands` for both players' `passportId` records and removes legacy digital stamp data; the result is persisted when the timer expires or a snake collides, before the results screen appears.

## `pycharm_rooms` schema

`server/index.js` keeps the active rooms in the in-memory `pycharm_rooms` map keyed by the four-character room code. Each value has this shape (server-only credential fields are intentionally excluded from client snapshots):

```text
Room {
  code, phase: waiting | countdown | playing | finished,
  createdAt, countdownEndsAt, startedAt, endsAt, finishedAt,
  players: { blue: Player, yellow: Player | null },
  food: { row, col } | null,
  results
}

Player {
  role, passportId, resumeToken, socketId, connected, disconnectedAt,
  snake: Array<{ row, col }>, direction, nextDirection, score, alive
}
```

The board has 22 rows and 15 columns. The fixed server loop runs every 150 ms; when a snake eats the food, it grows by one segment and its score increases. The guest joining a waiting host starts a three-second countdown; then the authoritative match lasts 90 seconds or ends early on a collision. Disconnects retain the player slot and resume token, so reconnecting does not create a replacement player or lose progress. Waiting rooms expire after 30 minutes and completed rooms are retained for five minutes for reconnects, then released.

## Socket.IO event contract

Client commands:

| Event | Payload | Acknowledgement |
| --- | --- | --- |
| `pycharm:create_room` | `{ passportId }` | `{ ok, roomCode, role: "blue", resumeToken }` |
| `pycharm:join_room` | `{ passportId, roomCode }` | `{ ok, roomCode, role: "yellow", resumeToken }` |
| `pycharm:resume` | `{ passportId, roomCode, resumeToken }` | `{ ok, roomCode, role, resumeToken }` |
| `pycharm:input` | `{ direction: "up" | "down" | "left" | "right" }` | No acknowledgement; input is validated and applied by the next server tick. |

Server events:

| Event | Payload |
| --- | --- |
| `pycharm:state` | Public room snapshot: phase, board dimensions, food, both snakes and scores, timer, and final results when finished. |
| `pycharm:game_over` | `{ roomCode, results, completedIsland: "pycharm" }`; emitted after both passport records are saved. |
| `pycharm:error` | `{ message }` for rejected room operations or a persistence error. |

Room creation/join/resume use Socket.IO acknowledgements so the UI can report invalid codes immediately. Resume tokens are random and never included in a state snapshot. The server validates room membership and directions, prevents 180-degree turns, handles food, growth, and collisions, calculates results, and grants the island unlock to both passports regardless of winner. Players can show the unlocked island at the booth to receive an ink stamp on their physical paper passport.