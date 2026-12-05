# JetBrains Quest

Air Office Rush is a local Wi-Fi arcade game for up to six players. A booth display shows every player's office while players tap bugs on their phones. The organizer controls the round from the admin dashboard.

## Requirements

- Python 3.12 or newer for the existing project setup
- Node.js 20.19+ or 22.12+ for the installed Vite version
- Laptop and phones on the same Wi-Fi network
- Internet access for dependency installation if the packages are missing locally

## Configure and run

Find the laptop's Wi-Fi IPv4 address with `ipconfig` on Windows. Set these values in `backend/.env` or the backend terminal's environment:

```dotenv
APP_URL=http://<LAPTOP_LAN_IP>:5173
ADMIN_TOKEN=<choose-a-private-token>
MAX_PLAYERS=6
CORS_ORIGINS=http://<LAPTOP_LAN_IP>:5173,http://localhost:5173
```

Start the backend and frontend in separate terminals:

```powershell
cd backend
py -3.12 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
.venv/Scripts/python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

```powershell
cd frontend
npm.cmd install
$env:VITE_API_URL='http://<LAPTOP_LAN_IP>:8000'
npm.cmd run dev -- --host 0.0.0.0
```

Use the laptop's LAN IP in both URLs so that phones can reach them. The frontend falls back to its current hostname on port 8000. Allow inbound TCP ports 5173 and 8000 on the event network if your firewall prompts you. Run one backend worker so that a single process owns the live game. Game assets, gameplay, and questions are served locally.

## Play a round

- Open `http://<LAPTOP_LAN_IP>:5173/display` on the booth screen and scan the QR code. Enter a nickname and choose one of six Codee PNG avatars at `/join`. Each avatar can belong to one player in a session; occupied choices update live and the server rejects duplicate claims.
- Open `/admin`, enter the configured token, and press **START GAME**. The lobby closes and a five-second countdown leads into a 60-second round.
- Tap normal, speed, glitch, and golden bugs for 1, 2, 3, and 5 points. Bugs pause during quiz questions and return automatically when each ten-second question window closes. FINAL RUSH begins at 55 seconds, with faster spawns, and the round ends at 60 seconds.
- Tap a collectible to use **Breakpoint**, **Quick Fix**, **Code Inspection**, or **Air Agent**. Breakpoint freezes an office's bugs for three seconds. Quick Fix removes up to three scoring bugs. Inspection highlights valuable bugs for five seconds. Air Agent fixes up to three scoring bugs over five seconds. Automatic fixes award base points. These effects are arcade interpretations of debugging and agent workflows.
- Three randomly selected, distinct JetBrains IDE questions open at 15, 30, and 45 seconds. Each question pauses bug movement and tapping for exactly ten seconds while the overall round timer continues. Correct answers earn five points; incorrect answers do not subtract points.
- A correct answer grants **Bug Invasion** in multiplayer. Select a connected opponent to add eight zero-point distraction bugs to their office for five seconds of play. Each target can have one invasion at a time. In solo play, the reward is an Air Agent activation.
- The organizer can use **END GAME** to finish early or **RESET SESSION** to open a fresh lobby. The same browser can rejoin with its saved identity. Solo personal bests include completed solo rounds for that browser identity.

## State and recovery

The backend binds each player's existing browser credential to their Socket.IO connection. Public snapshots use separate player IDs. The server validates the round, participant, phase, office ownership, and bug lifetime before it removes a bug and awards points. The dashboard and display receive spectator state, and mobile clients receive their own detailed office plus the public standings. Clock samples and shared timestamps drive the countdown and timer. Clients animate bug positions from server-provided coordinates, velocities, and motion timestamps.

SQLite stores round metadata and standings at five-second checkpoints and on completion. Completed results survive a restart and remain in history when the lobby resets. If the server restarts during play, the current round becomes **Interrupted** and the dashboard shows the most recent checkpoint. The organizer can reset to play again. Bug positions, pending answers, and ability inventories are held in memory for the live round.

The six player identities use the local PNG images in `frontend/src/avatars/`. Edit the question bank in `backend/app/questions.py`. Tune timings, movement, bug sizes, point values, and boost settings in `backend/app/arcade.py`.

## Verify locally

```powershell
cd backend
.venv/Scripts/python.exe -m unittest discover -s tests -v
```

```powershell
cd frontend
npm.cmd run build
```

For a booth check, use separate browser profiles or phones for each player and keep `/display` and `/admin` open. Check that the same bug disappears from the phone and its office on the display, then refresh both pages mid-round. Complete a multiplayer round and a solo round, and reset between them. Test physical QR scanning and the event Wi-Fi with the router's internet connection disabled.
