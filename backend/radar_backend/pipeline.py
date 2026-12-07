"""End-to-end ingestion, fuzzy resolution, 4-window/4-matrix scoring, and JSON export pipeline."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Type

from .config import SOURCES_META, Settings, load_settings
from .ingestors import ALL_INGESTORS, BaseIngestor
from .models import CanonicalEntity, PlatformSignal, SourceHealth
from .repertoire import parse_repertoire
from .resolver import EntityResolver
from .scoring import (
    attach_upcoming_catalysts,
    build_repertoire_gap_report,
    build_upcoming_catalysts,
    normalize_signals,
    score_entities,
)
from .storage import RadarStorage

REGIONS_META: Dict[str, Dict[str, str]] = {
    "ALL": {"code": "ALL", "label": "All Regions / 全部地区", "short": "ALL"},
    "CN": {"code": "CN", "label": "China (Mainland) / 中国大陆", "short": "CN"},
    "TWHK": {"code": "TWHK", "label": "China (Taiwan & Hong Kong) / 中国台湾香港", "short": "CN-TW/HK"},
    "AU": {"code": "AU", "label": "Australia / 澳洲 (AU)", "short": "AU"},
    "JP": {"code": "JP", "label": "Japan / 日本 (JP)", "short": "JP"},
    "US": {"code": "US", "label": "US & West / 欧美 (US)", "short": "US"},
}


class TrendRadarPipeline:
    """Runs all platform adapters, resolves fuzzy titles, scores 4 windows + 4 matrix axes, and persists."""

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
                        message="Baseline reference snapshot (run GitHub Action or backend sync for live data)",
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
        upcoming_signals = [s for s in all_signals if s.domain == "upcoming"]
        upcoming_catalysts = build_upcoming_catalysts(upcoming_signals)
        attach_upcoming_catalysts(scored_entities, upcoming_catalysts)

        entity_dicts = [e.to_dict() for e in scored_entities]
        source_dicts = [s.to_dict() for s in source_health]
        synced_at = self.storage.save_snapshot(entity_dicts, source_dicts, mode=mode)
        repertoire_gaps = build_repertoire_gap_report(scored_entities, repertoire)

        snapshot = {
            "version": "2.0",
            "synced_at": synced_at,
            "mode": mode,
            "regions": REGIONS_META,
            "sources": source_dicts,
            "repertoire_summary": repertoire_gaps,
            "repertoire_tracks": [t.to_dict() for t in repertoire],
            "upcoming_catalysts": upcoming_catalysts,
            "entities": entity_dicts,
        }

        target = export_json_path or self.settings.snapshot_output_path
        if target is not None:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")

        return snapshot

    def get_latest_or_seed(self) -> Dict[str, Any]:
        latest = self.storage.get_latest_snapshot()
        if latest:
            repertoire = parse_repertoire(self.settings.songs_html_path)
            entity_objs = [CanonicalEntity(**e) for e in latest["entities"]]
            repertoire_gaps = build_repertoire_gap_report(entity_objs, repertoire)
            return {
                "version": "2.0",
                "synced_at": latest["synced_at"],
                "mode": latest["mode"],
                "regions": REGIONS_META,
                "sources": latest["sources"],
                "repertoire_summary": repertoire_gaps,
                "repertoire_tracks": [t.to_dict() for t in repertoire],
                "upcoming_catalysts": build_upcoming_catalysts([]),
                "entities": latest["entities"],
            }
        return self.run_sync(seed_only=True, export_json_path=None)
