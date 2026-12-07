"""Core data models for the simplified !NVOLUTION Trend Radar (Songs / Anime / Games + 4-Metric Matrix)."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class PlatformSignal:
    """Single observation from one platform/region."""

    source_id: str
    market: str  # 'CN' or 'OVERSEAS' or 'BOTH'
    region: str  # 'CN', 'AU', 'US', 'JP', 'TWHK', 'GLOBAL'
    domain: str  # 'song', 'anime', 'game', 'meme'
    entity_hint: str
    anime_hint: str = ""
    artist_hint: str = ""
    raw_score: float = 0.0
    normalized_score: float = 0.0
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
    category: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class CanonicalEntity:
    """Clean song, anime, or game entity with 4 time windows, regional scores, and 4-axis matrix metrics."""

    entity_id: str
    item_type: str  # 'song', 'anime', 'game'
    sub_category: str  # For songs: 'anime', 'jrock', 'game', 'vocaloid'; for anime/game: 'anime'/'game'
    canonical_title: str  # Strictly pure song name (or pure anime/game name) — never raw MV clutter
    title_cn: str = ""
    title_jp: str = ""
    tie_in_title: str = ""  # Linked anime or game title (for songs)
    tie_in_title_cn: str = ""
    artist: str = ""
    era: str = ""
    tags: List[str] = field(default_factory=list)
    aliases: List[str] = field(default_factory=list)
    external_ids: Dict[str, Any] = field(default_factory=dict)

    # Cross-reference with !NVOLUTION's songs.html
    in_repertoire: bool = False
    repertoire_match: Optional[str] = None

    # Regional scores per window:
    # region in {'ALL', 'CN', 'AU', 'JP', 'TWHK', 'US'} -> {'7d': float, '3m': float, '6m': float, 'classic': float}
    region_scores: Dict[str, Dict[str, float]] = field(default_factory=dict)

    # 4-Dimension Evaluation Matrix (0-100 each):
    #   song_fame:   歌曲本身有名程度
    #   tie_in_buzz: 联动动漫/游戏讨论度
    #   artist_fame: 歌手知名度
    #   trendy:      Trendy 程度 (热度上升/当前趋势)
    matrix: Dict[str, float] = field(
        default_factory=lambda: {
            "song_fame": 0.0,
            "tie_in_buzz": 0.0,
            "artist_fame": 0.0,
            "trendy": 0.0,
        }
    )

    # Trend state & benchmark metadata
    velocity_7d_pct: float = 0.0
    trend_status: str = "steady"  # 'rising_fast', 'rising', 'evergreen', 'cooling', 'steady'
    trend_label: str = "⚡ Steady / 稳步流行"
    shelf_life: str = "long_tail"  # 'long_tail', 'short_flash', 'classic', 'rising_watch'
    shelf_life_label: str = "💎 Long-Tail ROI / 长期必排"
    audience_fit: str = "dual"  # 'dual', 'cn_heavy', 'au_west', 'jp_leading', 'niche'
    audience_fit_label: str = "🤝 Dual-Crowd Safe / 双圈通吃"
    catalyst_label: str = ""  # Non-empty when linked to an upcoming sequel / movie
    benchmark_role: str = ""  # Non-empty for representative songs pinned as Matrix benchmarks

    # Platform breakdown & history
    platform_scores: Dict[str, float] = field(default_factory=dict)
    history_points: List[Dict[str, Any]] = field(default_factory=list)
    strategy_note: str = ""
    sample_links: List[Dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)
