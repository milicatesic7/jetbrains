import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

APP_URL = os.getenv("APP_URL", "http://localhost:5173")
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "change-me")
MAX_PLAYERS = int(os.getenv("MAX_PLAYERS", "12"))
COUNTDOWN_SECONDS = int(os.getenv("COUNTDOWN_SECONDS", "60"))
DB_PATH = Path(os.getenv("DB_PATH", str(Path(__file__).resolve().parent.parent / "quest.sqlite3")))
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*").split(",")
