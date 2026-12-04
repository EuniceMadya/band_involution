"""SQLite snapshot store for tracking daily historical scores across songs, anime, and games."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    synced_at TEXT NOT NULL,
    mode TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    entity_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_entity_snapshots (
    snapshot_date TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    item_type TEXT NOT NULL,
    canonical_title TEXT NOT NULL,
    score_all_7d REAL NOT NULL,
    score_cn_7d REAL NOT NULL,
    score_au_7d REAL NOT NULL,
    payload_json TEXT NOT NULL,
    PRIMARY KEY (snapshot_date, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_snapshots_entity_date
    ON daily_entity_snapshots (entity_id, snapshot_date);
"""


class RadarStorage:
    """Lightweight SQLite persistence for daily trend snapshots and time-series history."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_db()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.executescript(SCHEMA_SQL)

    def save_snapshot(
        self,
        entities: List[Dict[str, Any]],
        sources: List[Dict[str, Any]],
        mode: str = "live",
        snapshot_date: Optional[str] = None,
    ) -> str:
        now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
        day = snapshot_date or now_iso[:10]

        with self._connect() as conn:
            conn.execute(
                "INSERT INTO sync_runs (synced_at, mode, sources_json, entity_count) VALUES (?, ?, ?, ?)",
                (now_iso, mode, json.dumps(sources, ensure_ascii=False), len(entities)),
            )
            for entity in entities:
                reg = entity.get("region_scores") or {}
                conn.execute(
                    """
                    INSERT INTO daily_entity_snapshots (
                        snapshot_date, entity_id, item_type, canonical_title,
                        score_all_7d, score_cn_7d, score_au_7d, payload_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(snapshot_date, entity_id) DO UPDATE SET
                        item_type = excluded.item_type,
                        canonical_title = excluded.canonical_title,
                        score_all_7d = excluded.score_all_7d,
                        score_cn_7d = excluded.score_cn_7d,
                        score_au_7d = excluded.score_au_7d,
                        payload_json = excluded.payload_json
                    """,
                    (
                        day,
                        entity["entity_id"],
                        entity.get("item_type", "song"),
                        entity["canonical_title"],
                        float((reg.get("ALL") or {}).get("7d", 0.0)),
                        float((reg.get("CN") or {}).get("7d", 0.0)),
                        float((reg.get("AU") or {}).get("7d", 0.0)),
                        json.dumps(entity, ensure_ascii=False),
                    ),
                )
        return now_iso

    def get_entity_history(self, entity_id: str, limit: int = 90) -> List[Dict[str, Any]]:
        """Fetch daily historical trajectory for an entity (oldest -> newest)."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT snapshot_date, score_all_7d, score_cn_7d, score_au_7d
                FROM daily_entity_snapshots
                WHERE entity_id = ?
                ORDER BY snapshot_date DESC
                LIMIT ?
                """,
                (entity_id, limit),
            ).fetchall()

        return [
            {
                "date": r["snapshot_date"],
                "score": round(float(r["score_all_7d"]), 1),
                "cn": round(float(r["score_cn_7d"]), 1),
                "au": round(float(r["score_au_7d"]), 1),
            }
            for r in reversed(rows)
        ]

    def get_latest_snapshot(self) -> Optional[Dict[str, Any]]:
        """Load the most recent full snapshot from SQLite."""
        with self._connect() as conn:
            run = conn.execute(
                "SELECT synced_at, mode, sources_json, entity_count FROM sync_runs ORDER BY id DESC LIMIT 1"
            ).fetchone()
            if not run:
                return None

            latest_date_row = conn.execute(
                "SELECT MAX(snapshot_date) AS d FROM daily_entity_snapshots"
            ).fetchone()
            latest_date = latest_date_row["d"] if latest_date_row else None
            if not latest_date:
                return None

            rows = conn.execute(
                "SELECT payload_json FROM daily_entity_snapshots WHERE snapshot_date = ?",
                (latest_date,),
            ).fetchall()

        entities = [json.loads(r["payload_json"]) for r in rows]
        return {
            "synced_at": run["synced_at"],
            "snapshot_date": latest_date,
            "mode": run["mode"],
            "sources": json.loads(run["sources_json"]),
            "entities": entities,
        }
