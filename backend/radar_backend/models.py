"""Core data models for canonical entities, raw signals, and scored radar snapshots."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class PlatformSignal:
    """Single normalized or raw observation from one platform/region."""

    source_id: str  # e.g., 'anilist', 'bangumi', 'youtube', 'reddit', 'netease', 'bilibili_kichiku', 'moegirl'
    market: str  # 'CN' or 'OVERSEAS'
    region: str  # 'CN', 'AU', 'US', 'JP', 'TWHK', 'GLOBAL'
    domain: str  # 'music' or 'meme'
    entity_hint: str  # Raw title / song / meme phrase returned by the source
    anime_hint: str = ""
    artist_hint: str = ""
    raw_score: float = 0.0  # Platform-native metric (views, karma, rank weight, edit burst)
    normalized_score: float = 0.0  # Computed 0-100 percentile/log-scaled score
    url: str = ""
    extra: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class SourceHealth:
    """Execution status of an ingestor run (isolated failure reporting)."""

    source_id: str
    name: str
    market: str
    status: str  # 'ok', 'degraded', 'skipped', 'error', 'seed'
    items_fetched: int = 0
    latency_ms: int = 0
    message: str = ""
    fetched_at: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class RepertoireTrack:
    """Track parsed from !NVOLUTION's songs.html."""

    title: str
    jp_or_alt: str
    origin: str
    artist: str
    category: str  # 'anime', 'vocaloid', 'other'

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CanonicalEntity:
    """Unified bilingual Anime Song or Meme entity linking China & Overseas signals."""

    entity_id: str
    kind: str  # 'music' or 'meme'
    canonical_title: str
    category: str = "anime"  # 'anime', 'vocaloid', 'game', 'jmusic', 'meme'
    title_cn: str = ""
    title_jp: str = ""
    anime_title: str = ""
    anime_title_cn: str = ""
    artist: str = ""
    era: str = ""  # e.g. '1990s', '2000s', '2010s', '2020s', '2025-2026'
    tags: List[str] = field(default_factory=list)
    aliases: List[str] = field(default_factory=list)
    external_ids: Dict[str, Any] = field(default_factory=dict)  # anilist_id, bangumi_id, mal_id, bilibili_id

    # Cross-reference with !NVOLUTION's songs.html
    in_repertoire: bool = False
    repertoire_match: Optional[str] = None
    is_crossover: bool = False  # True when a track trends via BOTH music & meme signals

    # Aggregated heat scores per time window: {'live': float, 'season': float, 'evergreen': float}
    china_heat: Dict[str, float] = field(default_factory=lambda: {"live": 0.0, "season": 0.0, "evergreen": 0.0})
    # Per-region overseas heat: {'AU': {'live': ..., 'season': ..., 'evergreen': ...}, ...}
    overseas_heat: Dict[str, Dict[str, float]] = field(default_factory=dict)

    # Platform breakdowns (0-100 per source) for deep-dive inspector
    platform_scores_cn: Dict[str, float] = field(default_factory=dict)
    platform_scores_overseas: Dict[str, Dict[str, float]] = field(default_factory=dict)  # region -> {source: score}

    # Trend dynamics & history
    velocity_7d_pct: float = 0.0
    lead_lag_note: str = ""  # e.g., "JP/CN leading AU by +28 pts"
    lifecycle_type: str = "Emerging Signal"
    history_points: List[Dict[str, Any]] = field(default_factory=list)  # [{'date': 'YYYY-MM-DD', 'cn': x, 'os': y}]
    quadrant_au: str = "niche"
    strategy_note: str = ""
    sample_links: List[Dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)
