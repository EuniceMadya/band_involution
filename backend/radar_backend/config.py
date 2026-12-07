"""Configuration, source registry, and scoring weights for the Trend Radar."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_DB_PATH = BACKEND_DIR / "radar.db"
DEFAULT_SONGS_HTML = REPO_ROOT / "songs.html"
DEFAULT_SNAPSHOT_PATH = REPO_ROOT / "data" / "radar-snapshot.json"

OVERSEAS_REGIONS: Dict[str, Dict[str, str]] = {
    "AU": {
        "code": "AU",
        "label": "Australia (Sydney)",
        "short": "AU",
        "youtube_region": "AU",
        "apple_storefront": "au",
        "description": "Direct Sydney / Australian gig crowd signal",
    },
    "US": {
        "code": "US",
        "label": "US / Western Global",
        "short": "US",
        "youtube_region": "US",
        "apple_storefront": "us",
        "description": "English-speaking Western anime & Reddit core",
    },
    "JP": {
        "code": "JP",
        "label": "Japan (Leading)",
        "short": "JP",
        "youtube_region": "JP",
        "apple_storefront": "jp",
        "description": "Leading indicator — trends often hit JP weeks before AU",
    },
    "TWHK": {
        "code": "TWHK",
        "label": "China (Taiwan & Hong Kong)",
        "short": "CN-TW/HK",
        "youtube_region": "TW",
        "apple_storefront": "tw",
        "description": "China Taiwan & Hong Kong ACG charts (YouTube / Spotify / Apple Music)",
    },
    "GLOBAL": {
        "code": "GLOBAL",
        "label": "All Overseas (Blended)",
        "short": "Global",
        "youtube_region": "US",
        "apple_storefront": "us",
        "description": "Weighted blend across AU, US, JP, and China (Taiwan & Hong Kong)",
    },
}

# Global Overseas blend weights across sub-regions
OVERSEAS_GLOBAL_WEIGHTS: Dict[str, float] = {
    "AU": 0.35,
    "US": 0.30,
    "JP": 0.20,
    "TWHK": 0.15,
}

# Source metadata registry
SOURCES_META: Dict[str, Dict[str, str]] = {
    "netease": {
        "id": "netease",
        "name": "NetEase ACG",
        "market": "CN",
        "signal_type": "music",
        "notes": "Private NeteaseCloudMusicApi sidecar (ACG动画榜 / ACG音乐榜 / VOCALOID榜 / 飙升榜)",
    },
    "bilibili_music": {
        "id": "bilibili_music",
        "name": "Bilibili Music",
        "market": "CN",
        "signal_type": "music",
        "notes": "Bilibili Music & Anime partitions (WBI signed, slow cron)",
    },
    "bilibili_kichiku": {
        "id": "bilibili_kichiku",
        "name": "Bilibili 鬼畜",
        "market": "CN",
        "signal_type": "meme",
        "notes": "Bilibili Kichiku / derivative remix rankings (CN meme indicator)",
    },
    "bangumi": {
        "id": "bangumi",
        "name": "Bangumi",
        "market": "CN",
        "signal_type": "anime",
        "notes": "Official api.bgm.tv v0 — CN core ACG hype, ratings, CN↔JP title links",
    },
    "moegirl": {
        "id": "moegirl",
        "name": "Moegirl 梗",
        "market": "CN",
        "signal_type": "meme",
        "notes": "Moegirlpedia MediaWiki recentchanges edit bursts on 梗/成句/anime pages",
    },
    "apple_music_cn": {
        "id": "apple_music_cn",
        "name": "Apple Music CN",
        "market": "CN",
        "signal_type": "music",
        "notes": "Official free Apple Music RSS top songs chart (China storefront fallback)",
    },
    "youtube": {
        "id": "youtube",
        "name": "YouTube",
        "market": "OVERSEAS",
        "signal_type": "music",
        "notes": "Official YouTube Data API v3 — native per-country regionCode (AU/US/JP/TW)",
    },
    "anilist": {
        "id": "anilist",
        "name": "AniList",
        "market": "OVERSEAS",
        "signal_type": "anime",
        "notes": "Official AniList GraphQL v2 — live TRENDING_DESC + MediaTrend daily history",
    },
    "reddit": {
        "id": "reddit",
        "name": "Reddit",
        "market": "OVERSEAS",
        "signal_type": "meme",
        "notes": "r/anime, r/animemes, r/goodanimemes, r/japanesemusic (OAuth or RSS/JSON)",
    },
    "apple_music": {
        "id": "apple_music",
        "name": "Apple Music",
        "market": "BOTH",
        "signal_type": "music",
        "notes": "Apple Music Top 100 RSS + public Anime/J-Pop web charts (AU/US/JP/China CN·HK·TW)",
    },
    "spotify": {
        "id": "spotify",
        "name": "Spotify Charts",
        "market": "BOTH",
        "signal_type": "music",
        "notes": "Free Spotify Daily Top 200 regional charts via Kworb + public Spotify JSON (AU/US/JP/China HK·TW)",
    },
    "animethemes": {
        "id": "animethemes",
        "name": "AnimeThemes / Jikan",
        "market": "BOTH",
        "signal_type": "metadata",
        "notes": "Maps anime franchises to canonical OP/ED song titles & artists",
    },
    "vocadb": {
        "id": "vocadb",
        "name": "VocaDB",
        "market": "OVERSEAS",
        "signal_type": "music",
        "notes": "Free public VocaDB REST API — live 7d/3m/classic Vocaloid & SynthV charts",
    },
}

# Weights used to aggregate normalized (0-100) platform scores into market heat
MUSIC_WEIGHTS_CN: Dict[str, float] = {
    "netease": 0.36,
    "bilibili_music": 0.30,
    "bangumi": 0.20,
    "apple_music_cn": 0.14,
}

MUSIC_WEIGHTS_OVERSEAS: Dict[str, float] = {
    "youtube": 0.36,
    "anilist": 0.28,
    "apple_music": 0.22,
    "reddit": 0.14,
}

MEME_WEIGHTS_CN: Dict[str, float] = {
    "bilibili_kichiku": 0.45,
    "moegirl": 0.35,
    "bangumi": 0.12,
    "netease": 0.08,
}

MEME_WEIGHTS_OVERSEAS: Dict[str, float] = {
    "reddit": 0.48,
    "youtube": 0.32,
    "anilist": 0.20,
}

# Quadrant split threshold (0-100 normalized heat)
QUADRANT_THRESHOLD = 55.0


@dataclass
class Settings:
    db_path: Path = field(default_factory=lambda: Path(os.getenv("RADAR_DB_PATH", str(DEFAULT_DB_PATH))))
    songs_html_path: Path = field(default_factory=lambda: Path(os.getenv("RADAR_SONGS_HTML", str(DEFAULT_SONGS_HTML))))
    snapshot_output_path: Path = field(
        default_factory=lambda: Path(os.getenv("RADAR_SNAPSHOT_PATH", str(DEFAULT_SNAPSHOT_PATH)))
    )
    cors_origins: List[str] = field(
        default_factory=lambda: [
            origin.strip()
            for origin in os.getenv(
                "RADAR_CORS_ORIGINS",
                "https://involution.band,http://localhost:8080,http://127.0.0.1:8080,http://localhost:5500,http://127.0.0.1:5500",
            ).split(",")
            if origin.strip()
        ]
    )
    # Optional credentials / sidecar endpoints
    youtube_api_key: str = field(default_factory=lambda: os.getenv("YOUTUBE_API_KEY", ""))
    reddit_client_id: str = field(default_factory=lambda: os.getenv("REDDIT_CLIENT_ID", ""))
    reddit_client_secret: str = field(default_factory=lambda: os.getenv("REDDIT_CLIENT_SECRET", ""))
    reddit_user_agent: str = field(
        default_factory=lambda: os.getenv("REDDIT_USER_AGENT", "involution-band-radar/0.1 (non-commercial)")
    )
    bangumi_access_token: str = field(default_factory=lambda: os.getenv("BANGUMI_ACCESS_TOKEN", ""))
    netease_api_url: str = field(default_factory=lambda: os.getenv("NETEASE_API_URL", "http://netease-api:3000"))
    netease_real_ip: str = field(default_factory=lambda: os.getenv("NETEASE_REAL_IP", ""))
    netease_cookie: str = field(default_factory=lambda: os.getenv("NETEASE_COOKIE", ""))
    sync_token: str = field(default_factory=lambda: os.getenv("RADAR_SYNC_TOKEN", ""))
    enable_bilibili: bool = field(default_factory=lambda: os.getenv("ENABLE_BILIBILI", "true").lower() == "true")
    enable_moegirl: bool = field(default_factory=lambda: os.getenv("ENABLE_MOEGIRL", "true").lower() == "true")
    enable_netease: bool = field(default_factory=lambda: os.getenv("ENABLE_NETEASE", "true").lower() == "true")
    request_timeout_sec: int = field(default_factory=lambda: int(os.getenv("RADAR_HTTP_TIMEOUT", "15")))


def load_settings() -> Settings:
    return Settings()
