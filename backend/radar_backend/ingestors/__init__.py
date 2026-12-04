"""Platform ingestor registry."""

from .anilist import AniListIngestor
from .animethemes import AnimeThemesIngestor
from .apple_music import AppleMusicRSSIngestor
from .bangumi import BangumiIngestor
from .base import BaseIngestor
from .bilibili import BilibiliIngestor, derive_mixin_key, sign_wbi_params
from .moegirl import MoegirlIngestor
from .netease import NetEaseSidecarIngestor
from .reddit import RedditIngestor
from .vocadb import VocaDBIngestor
from .youtube import YouTubeRegionalIngestor

ALL_INGESTORS = [
    AniListIngestor,
    BangumiIngestor,
    AnimeThemesIngestor,
    VocaDBIngestor,
    YouTubeRegionalIngestor,
    RedditIngestor,
    AppleMusicRSSIngestor,
    BilibiliIngestor,
    MoegirlIngestor,
    NetEaseSidecarIngestor,
]

__all__ = [
    "ALL_INGESTORS",
    "BaseIngestor",
    "AniListIngestor",
    "BangumiIngestor",
    "AnimeThemesIngestor",
    "VocaDBIngestor",
    "YouTubeRegionalIngestor",
    "RedditIngestor",
    "AppleMusicRSSIngestor",
    "BilibiliIngestor",
    "MoegirlIngestor",
    "NetEaseSidecarIngestor",
    "derive_mixin_key",
    "sign_wbi_params",
]
