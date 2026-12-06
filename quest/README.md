# JetBrains Quest

The mobile quest is a separate website for the Explorer Passport. The Air Office Rush checkout at `D:/jetbrainsproject/jetbrains` continues to run on its existing frontend and backend with its own joining QR and routes.

## Run the booth demo

Use Node.js 20.19 or later in a supported release line. From this repository, install the Quest and its three island games.

```powershell
npm.cmd ci
npm.cmd ci --prefix games/pycharm
npm.cmd ci --prefix games/webstorm
npm.cmd ci --prefix games/intellij
```

Run the three server commands and the Quest command in four terminals from the same directory.

```powershell
npm.cmd run server:pycharm
npm.cmd run server:webstorm
npm.cmd run server:intellij
npm.cmd run dev
```

The quest listens on port **5174** so the Air frontend can keep **5173**. The three island game servers listen on **3000**, **3001**, and **3002**. Vite proxies the game sockets, including WebSocket upgrades, through the quest origin. Only the quest port needs to be reachable from phones. The game servers are required for multiplayer. The map, QR, passport and the PyCharm and WebStorm solo games run with just the Quest frontend. IntelliJ Kingdom multiplayer uses the third server.

For a built demo, set the desired URL before `npm.cmd run build` and then use `npm.cmd start` in place of `npm.cmd run dev`. All three game servers still run separately. The built demo uses Vite preview. For a public deployment, serve the quest build with an SPA fallback and configure the HTTPS host to proxy `/pycharm-socket/`, `/webstorm-socket/`, `/intellij-socket/`, and `/intellij/` to the game servers' `/socket.io/` paths, including upgrade headers.

The included game packages retain their independent build, test and startup commands. IntelliJ Kingdom keeps its original React client, Socket.IO server, game rules, tests, and saved player profiles in `games/intellij`; its client and socket routes are proxied through the Quest origin. Their existing server JSON files are created as needed under their own ignored `data/` directories.

## Visitor and organizer URLs

| Route | Purpose |
| --- | --- |
| `/quest` | Island map |
| `/quest/pycharm` | PyCharm Valley Snake Duel and solo Snake |
| `/quest/webstorm` | WebStorm City Layout Sprint and solo layout |
| `/quest/intellij` | Final island: IntelliJ Kingdom Smart Refactor Rush |
| `/quest/passport` | Digital Explorer Passport |
| `/quest/qr` | Separate organizer tab for copying or printing the quest QR |

On the booth Wi-Fi, find the host's active LAN IPv4 address with `ipconfig`. Open `http://<LAN-IP>:5174/quest/qr` in a new organizer tab. Keep the existing Air display open in its original tab. Make sure the firewall and Wi-Fi permit phones to reach TCP 5174. Verify the displayed destination from a phone on the same network before printing.

The QR uses the current browser origin plus `/quest` unless a public URL is configured. To override it, use a root `.env.local` file or set the environment variable before starting dev or building the preview.

```dotenv
VITE_QUEST_PUBLIC_URL=http://<LAN-IP>:5174/quest
VITE_QUEST_SNAKE_GOAL=5
```

The QR is rendered locally with `qrcode.react` with a white four-module margin. Its encoded URL is displayed on the page. If you open the organizer page on loopback, enter the booth computer's LAN IP or a public quest URL in the address field to generate a QR. Entering a bare IPv4 address uses HTTP on port 5174. The address override stays in the current tab across refreshes. One printed QR can be reused across passports.

## Progress and game completion

The browser stores `jetbrains.quest.progress.v1` with schema version, passport ID, Air intro credit, completed island IDs, results and timestamps. The Explorer Passport lists the Air Office Rush introduction and all three islands. Air intro credit assumes the visitor received their passport after the booth experience. PyCharm is available immediately. Its server completion event or a solo Snake win records PyCharm and unlocks WebStorm. Finishing Layout Sprint under its existing multiplayer rules, or solving all three solo layouts (4, 6, and 8 blocks), records WebStorm and unlocks the final island. IntelliJ Kingdom preserves its three-round, server-validated multiplayer refactor sprint; finishing it records the final result and marks the four-island adventure complete. The passport schema and key stay unchanged, so existing Air, PyCharm, and WebStorm progress carries forward.

Progress follows the browser profile and origin. Changing hostname, protocol or port, clearing site data or opening the quest on a different device gives that browser a different passport. If site storage is blocked, progress works in memory for the current page. Physical rewards are handled by booth staff.

The solo games require no ongoing server requests after the page loads. There is no offline installation or cache guarantee. For access after leaving booth Wi-Fi, host the same quest origin at a reachable HTTPS address and use that address in the printed QR. Multiplayer always requires a reachable server.

The artwork in `public/art/` includes the supplied `ostrvo.svg`, its individual island and star crops for portrait layouts, and the existing padlock. The quest UI takes its colors and surface styling from Air Office Rush.

## Verify

The Explorer Passport shows **Reset Progress** in dev mode. Set `VITE_QUEST_ENABLE_RESET=false` in `.env.local` to hide it in dev. Production builds hide it by default. Set the flag to `true` before building a testing preview if needed.

```powershell
npm.cmd run build
npm.cmd test
```
