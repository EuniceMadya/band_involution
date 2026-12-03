"""End-to-end ingestion, resolution, scoring, persistence, and static JSON export pipeline."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Type

from .config import OVERSEAS_REGIONS, SOURCES_META, Settings, load_settings
from .ingestors import ALL_INGESTORS, BaseIngestor
from .models import PlatformSignal, SourceHealth
from .repertoire import parse_repertoire
from .resolver import EntityResolver
from .scoring import build_repertoire_gap_report, normalize_signals, score_entities
from .storage import RadarStorage


class TrendRadarPipeline:
    """Runs all enabled platform adapters, resolves bilingual entities, scores, and persists."""

    def __init__(
        self,
        settings: Optional[Settings] = None,
        ingestor_classes: Optional[List[Type[BaseIngestor]]] = None,
    ) -> None:
        self.settings = settings or load_settings()
        self.storage = RadarStorage(self.settings.db_path)
        self.resolver = EntityResolver()
        self.ingestor_classes = ingestor_classes if ingestor_classes is not None else ALL_INGESTORS

    def run_sync(
        self,
        seed_only: bool = False,
        fallback_to_seed_if_empty: bool = True,
        export_json_path: Optional[Path] = None,
    ) -> Dict[str, Any]:
        """Execute a full sync (or explicit seed baseline build) and return the snapshot payload."""
        repertoire = parse_repertoire(self.settings.songs_html_path)
        all_signals: List[PlatformSignal] = []
        source_health: List[SourceHealth] = []
        now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()

        if seed_only:
            mode = "seed_baseline"
            for src_id, meta in SOURCES_META.items():
                source_health.append(
                    SourceHealth(
                        source_id=src_id,
                        name=meta["name"],
                        market=meta["market"],
                        status="seed",
                        items_fetched=0,
                        message="Baseline reference snapshot (run live sync or connect backend API for live data)",
                        fetched_at=now_iso,
                    )
                )
        else:
            mode = "live_sync"
            for cls in self.ingestor_classes:
                ingestor = cls(self.settings)
                sigs, health = ingestor.run()
                all_signals.extend(sigs)
                source_health.append(health)

        normalize_signals(all_signals)
        use_seed = seed_only or (fallback_to_seed_if_empty and len(all_signals) == 0)
        if use_seed and not seed_only:
            mode = "seed_fallback"

        entities_map, grouped_signals = self.resolver.build_entities_from_signals(
            all_signals,
            include_seed_anchors=True,
        )
        history_lookup = {
            eid: self.storage.get_entity_history(eid, limit=60)
            for eid in entities_map
        }
        scored_entities = score_entities(
            entities_map,
            grouped_signals,
            repertoire=repertoire,
            historical_lookup=history_lookup,
            use_seed_baselines=use_seed,
        )

        entity_dicts = [e.to_dict() for e in scored_entities]
        source_dicts = [s.to_dict() for s in source_health]
        synced_at = self.storage.save_snapshot(entity_dicts, source_dicts, mode=mode)
        repertoire_gaps = build_repertoire_gap_report(scored_entities, repertoire)

        snapshot = {
            "version": "1.0",
            "synced_at": synced_at,
            "mode": mode,
            "regions": OVERSEAS_REGIONS,
            "sources": source_dicts,
            "repertoire_summary": repertoire_gaps,
            "repertoire_tracks": [t.to_dict() for t in repertoire],
            "entities": entity_dicts,
        }

        target = export_json_path or self.settings.snapshot_output_path
        if target is not None:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")

        return snapshot

    def get_latest_or_seed(self) -> Dict[str, Any]:
        """Return latest DB snapshot or generate a clean seed baseline on first boot."""
        latest = self.storage.get_latest_snapshot()
        if latest:
            repertoire = parse_repertoire(self.settings.songs_html_path)
            from .models import CanonicalEntity

            entity_objs = [CanonicalEntity(**e) for e in latest["entities"]]
            repertoire_gaps = build_repertoire_gap_report(entity_objs, repertoire)
            return {
                "version": "1.0",
                "synced_at": latest["synced_at"],
                "mode": latest["mode"],
                "regions": OVERSEAS_REGIONS,
                "sources": latest["sources"],
                "repertoire_summary": repertoire_gaps,
                "repertoire_tracks": [t.to_dict() for t in repertoire],
                "entities": latest["entities"],
            }
        return self.run_sync(seed_only=True, export_json_path=None)
