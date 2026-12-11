import sqlite3
import json
from datetime import datetime
from pathlib import Path

# Базата ќе се креира автоматски како фајл drive_check.db во backend/ фолдерот
DB_PATH = Path(__file__).parent / "drive_check.db"


def get_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row  # Овозможува резултатите да се читаат како dictionary
    return conn


def init_db():
    """Ги креира табелите ако сè уште не постојат."""
    with get_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS test_results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_id TEXT NOT NULL,
                score REAL NOT NULL,
                risk_level TEXT NOT NULL,
                metrics_json TEXT,
                llm_explanation TEXT,
                created_at TEXT NOT NULL
            )
        """)
        conn.commit()


def save_test_result(
    device_id: str,
    score: float,
    risk_level: str,
    metrics: dict,
    llm_explanation: str
) -> int:
    """Зачувува резултат од тест поврзан со device_id од телефонот."""
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO test_results (
                device_id, score, risk_level, metrics_json, llm_explanation, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                device_id,
                score,
                risk_level,
                json.dumps(metrics),
                llm_explanation,
                datetime.utcnow().isoformat()
            )
        )
        conn.commit()
        return cursor.lastrowid


def get_history_by_device(device_id: str, limit: int = 20) -> list[dict]:
    """Ги враќа последните тестови за конкретниот телефон (device_id)."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, device_id, score, risk_level, metrics_json, llm_explanation, created_at
            FROM test_results
            WHERE device_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (device_id, limit)
        ).fetchall()

        results = []
        for row in rows:
            item = dict(row)
            item["metrics"] = json.loads(item.pop("metrics_json") or "{}")
            results.append(item)
        return results


def delete_device_data(device_id: str) -> int:
    """Ги брише сите записи за даден device_id."""
    with get_connection() as conn:
        cursor = conn.execute(
            "DELETE FROM test_results WHERE device_id = ?",
            (device_id,)
        )
        conn.commit()
        return cursor.rowcount
