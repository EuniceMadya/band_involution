"""SQLite snapshot store for tracking historical anime music & meme trends over time."""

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
    kind TEXT NOT NULL,
    canonical_title TEXT NOT NULL,
    china_live REAL NOT NULL,
    overseas_au_live REAL NOT NULL,
    overseas_us_live REAL NOT NULL,
    overseas_jp_live REAL NOT NULL,
    overseas_twhk_live REAL NOT NULL,
    overseas_global_live REAL NOT NULL,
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
                os_heat = entity.get("overseas_heat", {})
                conn.execute(
                    """
                    INSERT INTO daily_entity_snapshots (
                        snapshot_date, entity_id, kind, canonical_title,
                        china_live, overseas_au_live, overseas_us_live,
                        overseas_jp_live, overseas_twhk_live, overseas_global_live,
                        payload_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(snapshot_date, entity_id) DO UPDATE SET
                        kind = excluded.kind,
                        canonical_title = excluded.canonical_title,
                        china_live = excluded.china_live,
                        overseas_au_live = excluded.overseas_au_live,
                        overseas_us_live = excluded.overseas_us_live,
                        overseas_jp_live = excluded.overseas_jp_live,
                        overseas_twhk_live = excluded.overseas_twhk_live,
                        overseas_global_live = excluded.overseas_global_live,
                        payload_json = excluded.payload_json
                    """,
                    (
                        day,
                        entity["entity_id"],
                        entity["kind"],
                        entity["canonical_title"],
                        float(entity.get("china_heat", {}).get("live", 0.0)),
                        float(os_heat.get("AU", {}).get("live", 0.0)),
                        float(os_heat.get("US", {}).get("live", 0.0)),
                        float(os_heat.get("JP", {}).get("live", 0.0)),
                        float(os_heat.get("TWHK", {}).get("live", 0.0)),
                        float(os_heat.get("GLOBAL", {}).get("live", 0.0)),
                        json.dumps(entity, ensure_ascii=False),
                    ),
                )
        return now_iso

    def get_entity_history(self, entity_id: str, limit: int = 90) -> List[Dict[str, Any]]:
        """Fetch daily historical trajectory for an entity (oldest -> newest)."""
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT snapshot_date, china_live, overseas_au_live, overseas_us_live,
                       overseas_jp_live, overseas_twhk_live, overseas_global_live
                FROM daily_entity_snapshots
                WHERE entity_id = ?
                ORDER BY snapshot_date DESC
                LIMIT ?
                """,
                (entity_id, limit),
            ).fetchall()

        points = [
            {
                "date": r["snapshot_date"],
                "cn": round(float(r["china_live"]), 1),
                "os": round(float(r["overseas_global_live"]), 1),
                "au": round(float(r["overseas_au_live"]), 1),
                "us": round(float(r["overseas_us_live"]), 1),
                "jp": round(float(r["overseas_jp_live"]), 1),
                "twhk": round(float(r["overseas_twhk_live"]), 1),
            }
            for r in reversed(rows)
        ]
        return points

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
