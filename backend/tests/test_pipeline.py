"""Unit and integration tests for the !NVOLUTION Anime Music & Meme Trend Radar backend."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Dict, List

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from radar_backend.config import DEFAULT_SONGS_HTML, Settings
from radar_backend.filters import (
    classify_music_category,
    is_chatter_or_noise_title,
    is_chinese_song_related,
    is_verified_jp_anime_song,
    is_western_or_kpop_mainstream,
)
from radar_backend.ingestors import BaseIngestor, derive_mixin_key, sign_wbi_params
from radar_backend.ingestors.animethemes import parse_jikan_theme_line
from radar_backend.ingestors.netease import NetEaseSidecarIngestor
from radar_backend.ingestors.reddit import parse_reddit_atom_rss
from radar_backend.models import PlatformSignal
from radar_backend.pipeline import TrendRadarPipeline
from radar_backend.repertoire import match_repertoire, parse_repertoire
from radar_backend.resolver import EntityResolver
from radar_backend.scoring import classify_quadrant, normalize_signals


class _FakeCNIngestor(BaseIngestor):
    source_id = "netease"

    def fetch_signals(self) -> List[PlatformSignal]:
        return [
            PlatformSignal(
                source_id="netease",
                market="CN",
                region="CN",
                domain="music",
                entity_hint="春日影",
                anime_hint="MyGO!!!!!",
                artist_hint="MyGO!!!!!",
                raw_score=98.0,
            ),
            PlatformSignal(
                source_id="bilibili_kichiku",
                market="CN",
                region="CN",
                domain="meme",
                entity_hint="【鬼畜】你为什么要演奏春日影",
                raw_score=1_200_000.0,
            ),
            PlatformSignal(
                source_id="netease",
                market="CN",
                region="CN",
                domain="music",
                entity_hint="Idol",
                anime_hint="Oshi no Ko",
                artist_hint="YOASOBI",
                raw_score=92.0,
            ),
        ]


class _FakeOverseasIngestor(BaseIngestor):
    source_id = "youtube"

    def fetch_signals(self) -> List[PlatformSignal]:
        return [
            PlatformSignal(
                source_id="youtube",
                market="OVERSEAS",
                region="AU",
                domain="music",
                entity_hint="YOASOBI - Idol (Oshi no Ko OP)",
                raw_score=50_000_000.0,
            ),
            PlatformSignal(
                source_id="youtube",
                market="OVERSEAS",
                region="JP",
                domain="music",
                entity_hint="春日影 MyGO",
                raw_score=8_000_000.0,
            ),
            PlatformSignal(
                source_id="youtube",
                market="OVERSEAS",
                region="AU",
                domain="music",
                entity_hint="Otonoke - DAN DA DAN OP",
                raw_score=38_000_000.0,
            ),
            PlatformSignal(
                source_id="reddit",
                market="OVERSEAS",
                region="US",
                domain="meme",
                entity_hint="Nah, I'd Win - Lobotomy Kaisen edit",
                raw_score=18_500.0,
            ),
        ]


class _FailingIngestor(BaseIngestor):
    source_id = "moegirl"

    def fetch_signals(self) -> List[PlatformSignal]:
        raise RuntimeError("Simulated HTTP 429 rate limit")


class TrendRadarTests(unittest.TestCase):
    def test_parse_real_songs_html_repertoire(self) -> None:
        tracks = parse_repertoire(DEFAULT_SONGS_HTML)
        self.assertGreaterEqual(len(tracks), 25, "Expected !NVOLUTION songs.html tracks to parse")
        titles = {t.title for t in tracks}
        self.assertIn("COLORS", titles)
        self.assertIn("Tori no Uta", titles)
        self.assertIn("Tamashii no Refrain", titles)
        self.assertIn("Purupuru Pururin", titles)
        # Verify removed songs stay absent
        self.assertNotIn("START:DASH!!", titles)

        matched, label = match_repertoire(["鳥の詩", "Tori no Uta"], tracks)
        self.assertTrue(matched)
        self.assertIsNotNone(label)

        # Regression checks: prevent short-word substring false positives (e.g. KING inside King Gnu)
        bad_match, _ = match_repertoire(["SPECIALZ", "King Gnu"], tracks)
        self.assertFalse(bad_match)
        haruhikage_match, _ = match_repertoire(["Haruhikage", "春日影"], tracks)
        self.assertFalse(haruhikage_match)

    def test_bilibili_wbi_signing(self) -> None:
        img_key = "7cd084941338484aae1ad9425b84077c"
        sub_key = "4932caff0ff746eab6f01bf08b70ac45"
        mixin = derive_mixin_key(img_key, sub_key)
        self.assertEqual(len(mixin), 32)
        signed = sign_wbi_params({"rid": 119, "type": "all"}, img_key, sub_key, now_ts=1700000000)
        self.assertEqual(signed["wts"], 1700000000)
        self.assertEqual(len(str(signed["w_rid"])), 32)

    def test_cross_language_entity_resolution_and_crossover(self) -> None:
        resolver = EntityResolver()
        signals = [
            PlatformSignal(
                source_id="netease",
                market="CN",
                region="CN",
                domain="music",
                entity_hint="春日影",
                raw_score=95.0,
            ),
            PlatformSignal(
                source_id="bilibili_kichiku",
                market="CN",
                region="CN",
                domain="meme",
                entity_hint="为什么要演奏春日影",
                raw_score=500000.0,
                extra={"allow_dynamic_spawn": False},
            ),
            # Verified AnimeThemes OP song SHOULD spawn cleanly
            PlatformSignal(
                source_id="animethemes",
                market="BOTH",
                region="GLOBAL",
                domain="music",
                entity_hint="IRIS OUT",
                anime_hint="Chainsaw Man Movie",
                artist_hint="Kenshi Yonezu",
                raw_score=50.0,
            ),
            # Noisy Bilibili video title & Chinese song MUST NOT spawn entities
            PlatformSignal(
                source_id="bilibili_music",
                market="CN",
                region="CN",
                domain="music",
                entity_hint="【盘点】耗时30天吐槽今年最离谱的视频合集",
                raw_score=999999.0,
                extra={"allow_dynamic_spawn": False},
            ),
            PlatformSignal(
                source_id="apple_music_cn",
                market="CN",
                region="CN",
                domain="music",
                entity_hint="晴天",
                artist_hint="周杰伦",
                raw_score=100.0,
                extra={"genres": ["Mandopop"]},
            ),
            # Random Reddit non-meme thread MUST NOT spawn an entity
            PlatformSignal(
                source_id="reddit",
                market="OVERSEAS",
                region="US",
                domain="meme",
                entity_hint="Look at this drawing my friend made today",
                raw_score=5000.0,
            ),
        ]
        entities, grouped = resolver.build_entities_from_signals(signals, include_seed_anchors=False)
        self.assertIn("music-haruhikage-mygo", entities)
        self.assertIn("meme-mygo-lifetime-band", entities)
        self.assertIn("dyn-music-iris-out", entities)
        # Ensure Chinese song, Bilibili noise, and Reddit chatter never spawned
        self.assertEqual(len(entities), 3)
        self.assertEqual(len(grouped["music-haruhikage-mygo"]), 1)

    def test_chinese_song_and_noise_filters(self) -> None:
        # Block Simplified & Traditional C-Pop / Mandopop / Cantopop / Chinese songs
        self.assertTrue(is_chinese_song_related("晴天", "周杰伦", genres=["Mandopop"]))
        self.assertTrue(is_chinese_song_related("晴天", "周杰倫"))
        self.assertTrue(is_chinese_song_related("我不難過", "孫燕姿"))
        self.assertTrue(is_chinese_song_related("孤勇者", "陈奕迅"))
        self.assertTrue(is_chinese_song_related("愛情轉移", "陳奕迅"))
        self.assertTrue(is_chinese_song_related("稻香 (国语版)", "Jay Chou"))
        self.assertIsNone(classify_music_category("晴天", "周杰倫"))

        # Block Western mainstream pop (Ed Sheeran, Mariah Carey, GTA VI pop) and K-Pop (BLACKPINK LISA, BTS)
        self.assertTrue(is_western_or_kpop_mainstream("Shape of You", "Ed Sheeran"))
        self.assertTrue(is_western_or_kpop_mainstream("All I Want for Christmas Is You", "Mariah Carey"))
        self.assertTrue(is_western_or_kpop_mainstream("LISA - Leave With Me (Featured in Always Lalisa)", "LISAOfficialVEVO"))
        self.assertTrue(is_western_or_kpop_mainstream("Dynamite", "防彈少年團"))
        self.assertTrue(is_western_or_kpop_mainstream("Go Easy (from GTAVI: The Album)", "Dua Lipa - Topic"))
        self.assertIsNone(classify_music_category("Shape of You", "Ed Sheeran"))
        self.assertIsNone(classify_music_category("LISA - Leave With Me (Always Lalisa)", "LISAOfficialVEVO"))
        self.assertIsNone(classify_music_category("Top Pop Song Released Today", "Western Artist"))

        # Block noisy Bilibili / Reddit / Wiki chatter
        self.assertTrue(is_chatter_or_noise_title("【深度解析】为什么这部番让人震惊！盘点十大名场面"))
        self.assertTrue(is_chatter_or_noise_title("鬼畜全明星 鸡你太美 科目三"))
        self.assertTrue(is_chatter_or_noise_title("Episode 12 Discussion Thread"))

        # Classify genuine Anime, Vocaloid, Game-Tied, and J-Music cleanly
        self.assertEqual(classify_music_category("Gurenge", "LiSA", anime="Demon Slayer"), "anime")
        self.assertEqual(classify_music_category("Otonoke", "Creepy Nuts", anime="DAN DA DAN OP"), "anime")
        self.assertEqual(classify_music_category("メズマライザー", "32ki", genres=["Pop"]), "vocaloid")
        self.assertEqual(classify_music_category("Tetoris", "Hiiragi Magnetite (feat. Kasane Teto)"), "vocaloid")
        self.assertEqual(classify_music_category("Bad Apple!!", "Alstroemeria Records", anime="Touhou"), "game")
        self.assertEqual(classify_music_category("Unwelcome School", "Mitsukiyo", anime="Blue Archive"), "game")
        self.assertEqual(classify_music_category("NIGHT DANCER", "imase"), "jmusic")
        self.assertTrue(is_verified_jp_anime_song("アイドル", "YOASOBI", genres=["J-Pop"]))

    def test_jikan_theme_parser(self) -> None:
        title, artist = parse_jikan_theme_line('1: "Otonoke (オトノケ)" by Creepy Nuts (eps 1-12)')
        self.assertEqual(title, "Otonoke (オトノケ)")
        self.assertEqual(artist, "Creepy Nuts")

    def test_normalization_and_quadrants(self) -> None:
        sigs = [
            PlatformSignal("youtube", "OVERSEAS", "AU", "music", "A", raw_score=100),
            PlatformSignal("youtube", "OVERSEAS", "AU", "music", "B", raw_score=10000),
            PlatformSignal("youtube", "OVERSEAS", "AU", "music", "C", raw_score=1000000),
        ]
        normalize_signals(sigs)
        scores = [s.normalized_score for s in sigs]
        self.assertLess(scores[0], scores[1])
        self.assertLess(scores[1], scores[2])
        self.assertEqual(classify_quadrant(80, 80), "universal")
        self.assertEqual(classify_quadrant(90, 30), "cn_dominant")
        self.assertEqual(classify_quadrant(30, 85), "overseas_dominant")
        self.assertEqual(classify_quadrant(30, 30), "niche")

    def test_end_to_end_pipeline_with_isolated_failure_and_sqlite_history(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            settings = Settings(
                db_path=tmp_path / "test_radar.db",
                songs_html_path=DEFAULT_SONGS_HTML,
                snapshot_output_path=tmp_path / "snapshot.json",
            )
            pipe = TrendRadarPipeline(
                settings=settings,
                ingestor_classes=[_FakeCNIngestor, _FakeOverseasIngestor, _FailingIngestor],
            )
            snap = pipe.run_sync(seed_only=False)
            self.assertEqual(snap["mode"], "live_sync")
            self.assertTrue((tmp_path / "snapshot.json").exists())

            # Verify failing ingestor did not break pipeline
            health_by_id = {s["source_id"]: s for s in snap["sources"]}
            self.assertEqual(health_by_id["netease"]["status"], "ok")
            self.assertEqual(health_by_id["youtube"]["status"], "ok")
            self.assertEqual(health_by_id["moegirl"]["status"], "error")

            # Verify SQLite persistence and reload
            reloaded = pipe.get_latest_or_seed()
            self.assertEqual(len(reloaded["entities"]), len(snap["entities"]))
            self.assertIn("repertoire_summary", reloaded)

            # Verify exported JSON parses cleanly
            exported = json.loads((tmp_path / "snapshot.json").read_text(encoding="utf-8"))
            self.assertIn("entities", exported)
            self.assertIn("regions", exported)

    def test_netease_sidecar_adapter_mock(self) -> None:
        settings = Settings(netease_api_url="http://mock-netease:3000", enable_netease=True)
        ingestor = NetEaseSidecarIngestor(settings)

        def fake_get(url: str, params: Dict | None = None, headers: Dict | None = None) -> Dict:
            if url.endswith("/toplist/detail"):
                return {
                    "list": [
                        {"id": 3001835560, "name": "云音乐ACG动画榜"},
                        {"id": 999, "name": "Unrelated Podcast Chart"},
                    ]
                }
            if url.endswith("/playlist/track/all"):
                return {
                    "songs": [
                        {"id": 101, "name": "春日影", "pop": 95, "ar": [{"name": "MyGO!!!!!"}], "al": {"name": "迷星叫"}},
                        {"id": 102, "name": "アイドル", "pop": 100, "ar": [{"name": "YOASOBI"}], "al": {"name": "Idol"}},
                    ]
                }
            raise AssertionError(f"Unexpected URL {url}")

        ingestor._get_json = fake_get  # type: ignore[method-assign]
        signals = ingestor.fetch_signals()
        self.assertEqual(len(signals), 2)
        self.assertEqual(signals[0].source_id, "netease")
        self.assertEqual(signals[0].market, "CN")
        self.assertEqual(signals[0].entity_hint, "春日影")

    def test_reddit_atom_rss_fallback_parser(self) -> None:
        sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <title>Frieren smug face still undefeated</title>
            <link href="https://www.reddit.com/r/animemes/comments/abc123/" />
          </entry>
          <entry>
            <title>Nah, I'd win - JJK meme edit</title>
            <link href="https://www.reddit.com/r/animemes/comments/def456/" />
          </entry>
        </feed>
        """
        sigs = parse_reddit_atom_rss(sample_xml, "animemes", "meme")
        self.assertEqual(len(sigs), 2)
        self.assertEqual(sigs[0].extra["via"], "rss")
        self.assertGreater(sigs[0].raw_score, sigs[1].raw_score)


if __name__ == "__main__":
    unittest.main()
