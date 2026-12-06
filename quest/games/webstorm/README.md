# WebStorm City — Layout Sprint

## Run locally

1. Install dependencies with `npm install`.
2. Start the API and Socket.IO server with `npm start` (port `3001`).
3. In a second terminal, start the React client with `npm run dev` (port `5173`).
4. Open the Vite URL on each phone. To join over LAN, use the host computer's LAN address; the lobby QR code uses that page's `window.location.origin`.

Use `npm test` for the Node test suite and `npm run build` to create the production client. The production server serves `dist` when it exists. Add `?fast=1` to the client URL before creating a room to use three blocks in each round.

## Room state and layouts

`server/room-manager.js` keeps the active `webstorm_rooms` state in a `Map` keyed by four-character `WS` codes. Each room stores its host ID, random shared seed, fast-mode flag, lobby/racing/finished status, common three-round target, shared start time, safety timer, final standings, and a `players` map keyed by stable profile ID. A player entry contains their display name, current Socket.IO connection, round/status, accepted block-to-slot placements, start timestamp for the current round, and server-measured round durations. Finished rooms are retained for reconnects and pruned after 30 minutes.

`server/game.js` creates three 4×4 page layouts with 4, 6, and 8 blocks. Each target block includes a top-left `slot` plus `columnSpan` and `rowSpan`; the rectangles tile all 16 cells without gaps or overlaps. The room seed shuffles dock order while preserving the shared layout for everyone in that room. Placement and final-round validation use these server-owned targets.

`data/profiles.json` stores profiles by stable player ID. On any match finalization—including the 180-second safety timeout—the server adds `webstorm` to both `unlockedIslands` and `completedIslands` for every room participant, regardless of their place or completion status.

## Socket.IO events

| Direction | Event | Purpose |
| --- | --- | --- |
| Client → server | `room:create` | Create a room with player ID/name; returns room code and lobby snapshot in the acknowledgement. |
| Client → server | `room:join` | Join by four-character code or reconnect an existing player ID; returns current room state. |
| Client → server | `room:start` | Host starts after at least two connected participants have joined. |
| Client → server | `round:place` | Submit one block and grid slot; the server rejects incorrect or occupied slots without changing score/time. |
| Client → server | `round:submit` | Submit the full current layout; accepted solutions store the server-measured round time. |
| Server → room | `room:updated` | Lobby membership, connection state, player round/block progress, and match status. |
| Server → player | `round:ready` | Sent after the two-second intermission when the next round is ready. |
| Server → room | `match:finished` | Final standings and unlock confirmation after all players finish or time expires. |

Client actions receive `{ ok, code, message }` acknowledgements on errors. Player progress and round times are server-owned; the client only renders the shared targets and submits placements.