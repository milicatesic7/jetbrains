import sqlite3
import threading
import uuid
from datetime import datetime, timezone, timedelta
from ..config import DB_PATH, MAX_PLAYERS, COUNTDOWN_SECONDS

lock = threading.RLock()
def now(): return datetime.now(timezone.utc).isoformat()
def connect():
    con=sqlite3.connect(DB_PATH, timeout=10); con.row_factory=sqlite3.Row; return con
def init():
    with connect() as c:
        c.execute("CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, status TEXT, max_players INTEGER, started_at TEXT, ends_at TEXT, duration INTEGER)")
        c.execute("CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, session_id TEXT, nickname TEXT, avatar TEXT, connected INTEGER, joined_at TEXT)")
        if not c.execute("SELECT 1 FROM session").fetchone():
            c.execute("INSERT INTO session VALUES(?, 'WAITING', ?, NULL, NULL, ?)",(str(uuid.uuid4()),MAX_PLAYERS,COUNTDOWN_SECONDS))
def snapshot():
    with lock, connect() as c:
        s=c.execute("SELECT * FROM session LIMIT 1").fetchone()
        rows=c.execute("SELECT * FROM players WHERE session_id=? ORDER BY joined_at",(s['id'],)).fetchall()
        return {"id":s['id'],"status":s['status'],"max_players":s['max_players'],"started_at":s['started_at'],"ends_at":s['ends_at'],"duration":s['duration'],"players":[{"id":p['id'],"nickname":p['nickname'],"avatar":p['avatar'],"connected":bool(p['connected']),"joined_at":p['joined_at']} for p in rows]}
def join(nickname, avatar, player_id=None):
    with lock, connect() as c:
        s=c.execute("SELECT * FROM session LIMIT 1").fetchone()
        if player_id:
            p=c.execute("SELECT * FROM players WHERE id=? AND session_id=?",(player_id,s['id'])).fetchone()
            if p: c.execute("UPDATE players SET connected=1 WHERE id=?",(player_id,)); return player_id
        if s['status']!='WAITING': raise ValueError("This session is no longer accepting players")
        if c.execute("SELECT COUNT(*) FROM players WHERE session_id=?",(s['id'],)).fetchone()[0]>=s['max_players']: raise ValueError("The lobby is full")
        pid=player_id or str(uuid.uuid4()); c.execute("INSERT INTO players VALUES(?,?,?,?,1,?)",(pid,s['id'],nickname.strip()[:24],avatar[:24],now())); return pid
def set_connected(pid, connected):
    with lock, connect() as c: c.execute("UPDATE players SET connected=? WHERE id=?",(int(connected),pid))
def start():
    with lock, connect() as c:
        s=c.execute("SELECT * FROM session LIMIT 1").fetchone()
        if s['status']!='WAITING': raise ValueError("Session must be WAITING to start")
        st=datetime.now(timezone.utc); en=st+timedelta(seconds=s['duration'])
        c.execute("UPDATE session SET status='IN_PROGRESS',started_at=?,ends_at=? WHERE id=?",(st.isoformat(),en.isoformat(),s['id']))
def end():
    with lock, connect() as c:
        s=c.execute("SELECT * FROM session LIMIT 1").fetchone()
        if s['status']!='IN_PROGRESS': raise ValueError("No active game to end")
        c.execute("UPDATE session SET status='FINISHED' WHERE id=?",(s['id'],))
def reset():
    with lock, connect() as c:
        s=c.execute("SELECT * FROM session LIMIT 1").fetchone(); c.execute("DELETE FROM players WHERE session_id=?",(s['id'],))
        c.execute("UPDATE session SET id=?,status='WAITING',started_at=NULL,ends_at=NULL WHERE id=?",(str(uuid.uuid4()),s['id']))
init()
