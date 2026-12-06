# IntelliJ Kingdom · Smart Refactor Rush

A mobile-first, 2–4 player matching game for the IntelliJ Kingdom island. Players race on identical seeded boards; island completion is saved for every player in the room. The app does not create, store, or display digital passport stamps.

## Run locally

```powershell
npm install
npm run dev
```

The Vite client listens on port `5173` and the Socket.IO server on port `3001`; both bind to `0.0.0.0`. Open the Vite URL from a phone on the same Wi-Fi (use the host computer’s LAN IP instead of `localhost`). The QR code is built from `window.location.origin`, so it points back to the address the room creator opened. Allow the ports through the host firewall if phones cannot connect.

For a production-style run:

```powershell
npm run build
npm start
```

The built app and Socket.IO endpoint are then served from port `3001`. Set `PORT` to change it. Add `?fast=1` to the app URL before creating a room to use 3 × 3 boards for all three rounds.

## Active room schema

`game.js` keeps active `intellij_rooms` in a server-side `Map`, keyed by the unique four-character room code. It is intentionally in memory: a room is an active match, while player profiles and island unlocks persist in `data/players.json`.

Each room has this shape:

| Field | Meaning |
| --- | --- |
| `code`, `seed`, `fast` | Join code, shared board seed, and optional fast-board flag. |
| `status` | `lobby`, `running`, `completing`, or `complete`. |
| `players` | Map of player IDs to nickname/avatar, connection and phase state, current round, private tile-state array, current selection, per-round seconds, and finish time. |
| `boards` | The three immutable round templates generated from the room seed; each contains dimensions and duplicate/unused/anchor tiles. |
| `startedAt`, `deadlineAt` | Server timestamps used for the 150-second safety timeout and elapsed-time scoring. |
| `result` | Final standings and the island unlock result, once persisted. |

Boards use a deterministic seeded shuffle. Normal rounds contain 4 × 4, 4 × 5, and 5 × 5 tiles with 3, 4, and 5 duplicate pairs respectively; remaining issue tiles are unused blocks, with clean anchors filling the grid. `?fast=1` substitutes three 3 × 3 boards with two pairs and two unused tiles. Each player’s server-owned tile state is validated independently against the common template; a duplicate pair counts as resolved only after its matching tile is tapped, while unused tiles clear on one tap and anchors never count as issues.

## Socket.IO events

| Direction | Event | Purpose |
| --- | --- | --- |
| Client → server | `profile:register` | Save the local player nickname/avatar. |
| Client → server | `room:create` | Create a lobby and join as its first player. |
| Client → server | `room:join` | Join by four-character code; existing player IDs can reconnect. |
| Client → server | `room:start` | Start once at least two connected players are present. |
| Client → server | `tile:tap` | Request a server-validated board tap by tile index. |
| Client → server | `room:leave` | Leave a lobby (or mark an in-game player disconnected). |
| Server → client | `profile:state`, `room:created`, `room:joined`, `room:state` | Profile response and lobby lifecycle/state. |
| Server → client | `game:started`, `player:state`, `game:progress` | Shared seeded boards, private player board state, and room progress. |
| Server → client | `round:completed`, `game:completed` | Per-round completion time/intermission and final standings. |
| Server → client | `room:error` | Validation or persistence error message. |

Every round time and total time is measured on the server and rounded to hundredths of a second for display. After the last player finishes round three, or the 150-second timeout expires, the server writes `intellij` to both `unlockedIslands` and `completedIslands` for every room participant, independent of placement. Placement affects titles only; the physical passport stamp remains an offline booth activity.