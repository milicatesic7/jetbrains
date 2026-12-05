# JetBrains Quest

A LAN-hosted multiplayer lobby foundation. The backend owns the session and stores players/session data in SQLite. The current game screen is a synchronized countdown placeholder only.

## Requirements

- Python 3.12+
- Node.js 20+
- Laptop and phones on the same Wi-Fi network

## Configure and run

Find the laptop's Wi-Fi IPv4 address (Windows: `ipconfig`). In `backend/.env` or your shell environment set:

```text
APP_URL=http://<LAPTOP_LAN_IP>:5173
ADMIN_TOKEN=<choose-a-private-token>
MAX_PLAYERS=12
COUNTDOWN_SECONDS=60
CORS_ORIGINS=http://<LAPTOP_LAN_IP>:5173,http://localhost:5173
```

The frontend uses `APP_URL` from the backend to make its QR code. The backend listens on all interfaces, as does Vite. Start in two terminals:

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:APP_URL='http://<LAPTOP_LAN_IP>:5173'; $env:ADMIN_TOKEN='<choose-a-private-token>'; $env:CORS_ORIGINS='http://<LAPTOP_LAN_IP>:5173,http://localhost:5173'
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

```powershell
cd frontend
npm install
$env:VITE_API_URL='http://<LAPTOP_LAN_IP>:8000'
npm run dev -- --host 0.0.0.0
```

Allow inbound TCP ports 5173 and 8000 through the laptop firewall on the private/event network if prompted. Use the same LAN IP for `APP_URL` and `VITE_API_URL`; neither should be `localhost` when phones connect.

## Interfaces

- Public display: `http://<LAPTOP_LAN_IP>:5173/display`
- Player QR/join: `http://<LAPTOP_LAN_IP>:5173/join`
- Organizer dashboard: `http://<LAPTOP_LAN_IP>:5173/admin`

The admin dashboard asks for the configured `ADMIN_TOKEN`. Start, end, and reset are validated by the backend; end/reset require confirmation. Keep this token private. For a quick local-only demo the backend defaults to `change-me`; set your own value for an event.

## Demo flow

Open `/display` on the booth screen, then scan its QR code with multiple phones on the event Wi-Fi and enter distinct nicknames. Open `/admin`, enter the admin token, and start the session. Every client derives remaining time from the same server `ends_at` timestamp. End the session and reset to clear that session's players and begin a fresh lobby. Open `/join` in separate browser profiles to simulate multiple players on one computer.

SQLite is created at `backend/quest.sqlite3`; it survives backend restarts. Player records remain in a finished session until reset. Reconnecting clients recover by their browser's local storage identity. The server retains disconnected players in the lobby, so a transient network drop does not free a capacity slot.
