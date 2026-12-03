"""Bilibili ingestor with WBI signing for Music (rid=3), Anime (rid=1), and Kichiku/鬼畜 Memes (rid=119)."""

from __future__ import annotations

import hashlib
import time
import urllib.parse
from functools import reduce
from typing import Dict, List, Tuple

from ..filters import is_chinese_song_related
from ..models import PlatformSignal
from .base import BaseIngestor

NAV_URL = "https://api.bilibili.com/x/web-interface/nav"
RANKING_URL = "https://api.bilibili.com/x/web-interface/ranking/v2"
BANGUMI_RANK_URL = "https://api.bilibili.com/pgc/web/rank/list"

MIXIN_KEY_ENC_TAB = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
    33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
    61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62,
    11, 36, 10, 2, 45, 33,
]


def derive_mixin_key(img_key: str, sub_key: str) -> str:
    """Derive Bilibili's 32-char WBI mixin key from img_key + sub_key."""
    orig = img_key + sub_key
    return reduce(lambda acc, i: acc + orig[i], MIXIN_KEY_ENC_TAB, "")[:32]


def sign_wbi_params(params: Dict[str, object], img_key: str, sub_key: str, now_ts: int | None = None) -> Dict[str, object]:
    """Attach `wts` and `w_rid` MD5 signature required by Bilibili web endpoints."""
    mixin_key = derive_mixin_key(img_key, sub_key)
    signed = dict(params)
    signed["wts"] = int(now_ts if now_ts is not None else time.time())
    sorted_items = sorted(signed.items())
    forbidden = set("!'()*")
    cleaned = [
        (k, "".join(ch for ch in str(v) if ch not in forbidden))
        for k, v in sorted_items
    ]
    query = urllib.parse.urlencode(cleaned, quote_via=urllib.parse.quote)
    signed["w_rid"] = hashlib.md5((query + mixin_key).encode("utf-8")).hexdigest()
    return signed


class BilibiliIngestor(BaseIngestor):
    source_id = "bilibili_music"

    def is_enabled(self) -> Tuple[bool, str]:
        if not self.settings.enable_bilibili:
            return False, "Disabled via ENABLE_BILIBILI=false"
        return True, ""

    def _headers(self) -> Dict[str, str]:
        return {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
            ),
            "Referer": "https://www.bilibili.com/",
        }

    def _fetch_wbi_keys(self) -> Tuple[str, str]:
        # Touch homepage gently to initialize buvid3 cookie if needed
        try:
            self.session.get("https://www.bilibili.com", headers=self._headers(), timeout=self.settings.request_timeout_sec)
        except Exception:
            pass
        nav = self._get_json(NAV_URL, headers=self._headers())
        wbi = (nav.get("data") or {}).get("wbi_img") or {}
        img_url = wbi.get("img_url") or ""
        sub_url = wbi.get("sub_url") or ""
        img_key = img_url.rsplit("/", 1)[-1].split(".")[0]
        sub_key = sub_url.rsplit("/", 1)[-1].split(".")[0]
        if len(img_key) + len(sub_key) < 64:
            raise RuntimeError("Could not extract valid WBI keys from Bilibili nav endpoint")
        return img_key, sub_key

    def fetch_signals(self) -> List[PlatformSignal]:
        img_key, sub_key = self._fetch_wbi_keys()
        signals: List[PlatformSignal] = []

        # Partition rankings: Music (3), Anime/MAD (1), Kichiku/鬼畜 Memes (119)
        partitions = [
            (3, "bilibili_music", "music"),
            (1, "bilibili_music", "music"),
            (119, "bilibili_kichiku", "meme"),
        ]
        for rid, src_id, domain in partitions:
            params = sign_wbi_params({"rid": rid, "type": "all"}, img_key, sub_key)
            try:
                data = self._get_json(RANKING_URL, params=params, headers=self._headers())
            except Exception:
                continue
            if data.get("code") != 0:
                continue
            for item in (data.get("data") or {}).get("list", [])[:30]:
                title = (item.get("title") or "").strip()
                owner = (item.get("owner") or {}).get("name") or ""
                if not title or is_chinese_song_related(title, owner):
                    continue
                stat = item.get("stat") or {}
                views = float(stat.get("view") or 0)
                coins = float(stat.get("coin") or 0)
                danmaku = float(stat.get("danmaku") or 0)
                bvid = item.get("bvid") or ""
                signals.append(
                    PlatformSignal(
                        source_id=src_id,
                        market="CN",
                        region="CN",
                        domain=domain,
                        entity_hint=title,
                        artist_hint=owner,
                        raw_score=views + coins * 30.0 + danmaku * 15.0,
                        url=f"https://www.bilibili.com/video/{bvid}" if bvid else "",
                        extra={
                            "rid": rid,
                            "views": views,
                            "coins": coins,
                            "danmaku": danmaku,
                            "allow_dynamic_spawn": False,
                        },
                    )
                )
            time.sleep(0.4)

        # Bangumi anime rank (season_type=1 = Japanese Anime 番剧 only, excludes 国创)
        try:
            bgm_data = self._get_json(
                BANGUMI_RANK_URL,
                params={"season_type": 1, "day": 3},
                headers=self._headers(),
            )
            for idx, item in enumerate((bgm_data.get("result") or {}).get("list", [])[:25]):
                title = (item.get("title") or "").strip()
                if not title or is_chinese_song_related(title):
                    continue
                stat = item.get("stat") or {}
                views = float(stat.get("view") or 0)
                signals.append(
                    PlatformSignal(
                        source_id="bilibili_music",
                        market="CN",
                        region="CN",
                        domain="music",
                        entity_hint=title,
                        anime_hint=title,
                        raw_score=views + max(0.0, (30 - idx) * 20000.0),
                        url=item.get("url") or "",
                        extra={
                            "bangumi_rank": idx + 1,
                            "views": views,
                            "allow_dynamic_spawn": False,
                        },
                    )
                )
        except Exception:
            pass

        return signals
