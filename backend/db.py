import os
import sqlite3
from pathlib import Path

try:
    from dotenv import load_dotenv
    # Секогаш backend/.env, без разлика од која папка се стартува серверот
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass

BASE_DIR = Path(__file__).resolve().parent
SQLITE_PATH = os.getenv("SQLITE_DB_PATH", str(BASE_DIR / "drivecheck.db"))


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(SQLITE_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    conn = get_connection()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS drivers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                age INTEGER NOT NULL,
                licence TEXT NOT NULL,
                novice INTEGER NOT NULL,
                sex TEXT,
                weight_kg REAL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS check_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
                mode TEXT NOT NULL DEFAULT 'baseline',
                is_sober_rested INTEGER NOT NULL DEFAULT 1,
                reaction_score INTEGER NOT NULL DEFAULT 0,
                reaction_median_ms REAL,
                memory_score INTEGER NOT NULL DEFAULT 0,
                memory_correct INTEGER NOT NULL DEFAULT 0,
                memory_total INTEGER NOT NULL DEFAULT 8,
                tracking_score INTEGER NOT NULL DEFAULT 0,
                tracking_on_dot_ms INTEGER,
                tracking_total_ms INTEGER,
                brake_score INTEGER NOT NULL DEFAULT 0,
                brake_points REAL,
                raw_results_json TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS driver_baselines (
                driver_id INTEGER PRIMARY KEY REFERENCES drivers(id) ON DELETE CASCADE,
                samples_count INTEGER NOT NULL DEFAULT 0,
                ready INTEGER NOT NULL DEFAULT 0,
                avg_reaction_score REAL,
                avg_reaction_ms REAL,
                avg_memory_score REAL,
                avg_tracking_score REAL,
                avg_brake_score REAL,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            """
        )
        conn.commit()
    finally:
        conn.close()
