"""Unit and integration tests for the simplified v2 !NVOLUTION Trend Radar backend."""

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

from radar_backend.catalog import ANCHOR_CATALOG
from radar_backend.config import DEFAULT_SONGS_HTML, Settings
from radar_backend.filters import (
    classify_music_category,
    is_chatter_or_noise_title,
    is_chinese_song_related,
    is_western_or_kpop_mainstream,
)
from radar_backend.ingestors import BaseIngestor, derive_mixin_key, sign_wbi_params
from radar_backend.ingestors.animethemes import parse_jikan_theme_line
from radar_backend.ingestors.apple_music import AppleMusicRSSIngestor, parse_apple_music_web_tracks
from radar_backend.ingestors.bangumi import BangumiIngestor
from radar_backend.ingestors.netease import NetEaseSidecarIngestor
from radar_backend.ingestors.reddit import RedditIngestor, parse_pullpush_submissions, parse_reddit_atom_rss
from radar_backend.ingestors.spotify import (
    SpotifyChartsIngestor,
    parse_kworb_spotify_daily_html,
    parse_spotify_public_charts_json,
)
from radar_backend.ingestors.vocadb import VocaDBIngestor
from radar_backend.models import PlatformSignal
from radar_backend.pipeline import TrendRadarPipeline
from radar_backend.related import fetch_live_related_songs, find_related_in_snapshot
from radar_backend.repertoire import match_repertoire, parse_repertoire
from radar_backend.resolver import EntityResolver
from radar_backend.scoring import normalize_signals
from radar_backend.song_cleaner import extract_clean_song_title


class _FakeCNIngestor(BaseIngestor):
    source_id = "netease"

    def fetch_signals(self) -> List[PlatformSignal]:
        return [
            PlatformSignal(
                source_id="netease",
                market="CN",
                region="CN",
                domain="song",
                entity_hint="春日影",
                anime_hint="MyGO!!!!!",
                artist_hint="MyGO!!!!!",
                raw_score=98.0,
            ),
            PlatformSignal(
                source_id="netease",
                market="CN",
                region="CN",
                domain="song",
                entity_hint="YOASOBI「アイドル」Official Music Video",
                artist_hint="YOASOBI",
                raw_score=95.0,
            ),
            PlatformSignal(
                source_id="bangumi",
                market="CN",
                region="CN",
                domain="anime",
                entity_hint="葬送的芙莉莲",
                raw_score=50000.0,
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
                domain="song",
                entity_hint="Creepy Nuts - Otonoke (Official Music Video)",
                artist_hint="Creepy Nuts",
                raw_score=42_000_000.0,
            ),
            PlatformSignal(
                source_id="youtube",
                market="OVERSEAS",
                region="JP",
                domain="song",
                entity_hint="YOASOBI「KILLA」Official Music Video",
                artist_hint="YOASOBI",
                raw_score=18_000_000.0,
            ),
            PlatformSignal(
                source_id="apple_music",
                market="OVERSEAS",
                region="JP",
                domain="song",
                entity_hint="KILLA",
                artist_hint="YOASOBI",
                raw_score=92.0,
                extra={"genres": ["J-Pop"]},
            ),
            PlatformSignal(
                source_id="youtube",
                market="OVERSEAS",
                region="AU",
                domain="song",
                entity_hint="Shape of You",
                artist_hint="Ed Sheeran",
                raw_score=99_000_000.0,
            ),
        ]


class _FailingIngestor(BaseIngestor):
    source_id = "moegirl"

    def fetch_signals(self) -> List[PlatformSignal]:
        raise RuntimeError("Simulated HTTP 403")


class TrendRadarTests(unittest.TestCase):
    def test_extract_clean_song_title_from_youtube_and_bilibili(self) -> None:
        self.assertEqual(extract_clean_song_title("YOASOBI「KILLA」Official Music Video", "YOASOBI"), "KILLA")
        self.assertEqual(
            extract_clean_song_title("Mrs. GREEN APPLE「プロジェクト4」Official Music Video", "Mrs. GREEN APPLE"),
            "プロジェクト4",
        )
        self.assertEqual(
            extract_clean_song_title("ゴダイゴ - 銀河鉄道999 / THE FIRST TAKE", "THE FIRST TAKE"),
            "銀河鉄道999",
        )
        self.assertEqual(
            extract_clean_song_title("DECO*27 - ジェスチャ feat. 初音ミク", "DECO*27"),
            "ジェスチャ",
        )
        self.assertEqual(
            extract_clean_song_title("アンノウン・マザーグース - wowaka / 町田ちま(Cover)", "町田ちま【にじさんじ】"),
            "アンノウン・マザーグース",
        )
        self.assertEqual(
            extract_clean_song_title("MV めいちゃん × nqrse 「ゴーストタウン」", "Meychan"),
            "ゴーストタウン",
        )
        # Non-ACG idol & live tour videos must be rejected cleanly
        self.assertIsNone(
            extract_clean_song_title("B&ZAI【Braver】LIVE TOUR 2026 -ROCK’N’DOL- in 日本武道館 より", "ジュニアCHANNEL")
        )
        self.assertIsNone(
            extract_clean_song_title("なにわ男子 - 僕がカワイくて君がカワイくて [Official Music Video]", "なにわ男子")
        )

    def test_parse_real_songs_html_repertoire(self) -> None:
        tracks = parse_repertoire(DEFAULT_SONGS_HTML)
        self.assertGreaterEqual(len(tracks), 25)
        titles = {t.title for t in tracks}
        self.assertIn("COLORS", titles)
        self.assertIn("Tori no Uta", titles)
        self.assertIn("Tamashii no Refrain", titles)
        self.assertIn("Purupuru Pururin", titles)
        self.assertNotIn("START:DASH!!", titles)

        matched, label = match_repertoire(["鳥の詩", "Tori no Uta"], tracks)
        self.assertTrue(matched)
        self.assertIsNotNone(label)

        bad_match, _ = match_repertoire(["SPECIALZ", "King Gnu"], tracks)
        self.assertFalse(bad_match)
        haruhikage_match, _ = match_repertoire(["Haruhikage", "春日影"], tracks)
        self.assertFalse(haruhikage_match)
        the_beginning_match, _ = match_repertoire(["The Beginning"], tracks)
        self.assertFalse(the_beginning_match)

    def test_bilibili_wbi_signing(self) -> None:
        img_key = "7cd084941338484aae1ad9425b84077c"
        sub_key = "4932caff0ff746eab6f01bf08b70ac45"
        mixin = derive_mixin_key(img_key, sub_key)
        self.assertEqual(len(mixin), 32)
        signed = sign_wbi_params({"rid": 119, "type": "all"}, img_key, sub_key, now_ts=1700000000)
        self.assertEqual(signed["wts"], 1700000000)
        self.assertEqual(len(str(signed["w_rid"])), 32)

    def test_fuzzy_resolution_dedup_and_noise_rejection(self) -> None:
        resolver = EntityResolver()
        signals = [
            # Messy YouTube MV title should fuzzy-match canonical Idol
            PlatformSignal("youtube", "OVERSEAS", "JP", "song", "YOASOBI「アイドル」Official Music Video", artist_hint="YOASOBI", raw_score=5000),
            # Messy YouTube MV + clean Apple Music track should fuzzy-dedupe into ONE pure song name 'KILLA'
            PlatformSignal("youtube", "OVERSEAS", "JP", "song", "YOASOBI「KILLA」Official Music Video", artist_hint="YOASOBI", raw_score=4000),
            PlatformSignal("apple_music", "OVERSEAS", "JP", "song", "KILLA", artist_hint="YOASOBI", raw_score=90, extra={"genres": ["J-Pop"]}),
            # Chinese song, Ed Sheeran, and Bilibili chatter MUST NOT spawn entities
            PlatformSignal("apple_music_cn", "CN", "CN", "song", "晴天", artist_hint="周杰倫", raw_score=100, extra={"genres": ["Mandopop"]}),
            PlatformSignal("apple_music", "OVERSEAS", "AU", "song", "Shape of You", artist_hint="Ed Sheeran", raw_score=100),
            PlatformSignal("bilibili_music", "CN", "CN", "song", "【盘点】耗时30天吐槽今年最离谱的视频", raw_score=999999, extra={"allow_dynamic_spawn": False}),
        ]
        entities, grouped = resolver.build_entities_from_signals(signals, include_seed_anchors=False)
        self.assertIn("song-idol", entities)
        self.assertIn("dyn-song-killa", entities)
        # Strictly pure song name, no 'Official Music Video' clutter!
        self.assertEqual(entities["dyn-song-killa"].canonical_title, "KILLA")
        self.assertEqual(len(grouped["dyn-song-killa"]), 2)
        self.assertEqual(len(entities), 2)

    def test_chinese_western_kpop_and_category_filters(self) -> None:
        self.assertTrue(is_chinese_song_related("晴天", "周杰倫"))
        self.assertTrue(is_chinese_song_related("我不難過", "孫燕姿"))
        self.assertTrue(is_western_or_kpop_mainstream("Shape of You", "Ed Sheeran"))
        self.assertTrue(is_western_or_kpop_mainstream("LISA - Leave With Me (Always Lalisa)", "LISAOfficialVEVO"))
        self.assertTrue(is_western_or_kpop_mainstream("Dynamite", "防彈少年團"))
        self.assertIsNone(classify_music_category("Shape of You", "Ed Sheeran"))
        self.assertIsNone(classify_music_category("晴天", "周杰倫"))
        self.assertTrue(is_chatter_or_noise_title("【深度解析】为什么这部番让人震惊！盘点十大名场面"))

        self.assertEqual(classify_music_category("Gurenge", "LiSA", anime="Demon Slayer"), "anime")
        self.assertEqual(classify_music_category("メズマライザー", "32ki", genres=["Pop"]), "vocaloid")
        self.assertEqual(classify_music_category("Bad Apple!!", "Alstroemeria Records", anime="Touhou"), "game")
        self.assertEqual(classify_music_category("NIGHT DANCER", "imase"), "jmusic")

    def test_end_to_end_v2_pipeline_4_windows_and_4_matrix_metrics(self) -> None:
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
            self.assertEqual(snap["version"], "2.0")
            self.assertEqual(snap["mode"], "live_sync")

            # Ensure all 3 item types (song / anime / game) and all 5 song sub_categories exist
            item_types = {e["item_type"] for e in snap["entities"]}
            self.assertEqual(item_types, {"song", "anime", "game"})
            song_subs = {e["sub_category"] for e in snap["entities"] if e["item_type"] == "song"}
            self.assertEqual(song_subs, {"anime", "jrock", "game", "vocaloid", "crossover"})

            # Ensure Ed Sheeran was completely blocked and KILLA was cleanly extracted
            titles = {e["canonical_title"] for e in snap["entities"]}
            self.assertNotIn("Shape of You", titles)
            self.assertIn("KILLA", titles)

            # Verify 4 windows & 4 matrix axes on every entity
            for e in snap["entities"]:
                self.assertEqual(set(e["matrix"].keys()), {"song_fame", "tie_in_buzz", "artist_fame", "trendy"})
                self.assertIn("ALL", e["region_scores"])
                self.assertEqual(set(e["region_scores"]["ALL"].keys()), {"7d", "3m", "6m", "classic"})

            # Verify representative benchmarks exist for the Matrix
            benchmarks = [e for e in snap["entities"] if e.get("benchmark_role")]
            self.assertGreaterEqual(len(benchmarks), 5)

            # Verify SQLite reload works cleanly
            reloaded = pipe.get_latest_or_seed()
            self.assertEqual(len(reloaded["entities"]), len(snap["entities"]))

    def test_netease_sidecar_adapter_mock(self) -> None:
        settings = Settings(netease_api_url="http://mock-netease:3000", enable_netease=True)
        ingestor = NetEaseSidecarIngestor(settings)

        def fake_get(url: str, params: Dict | None = None, headers: Dict | None = None) -> Dict:
            if url.endswith("/toplist/detail"):
                return {"list": [{"id": 3001835560, "name": "云音乐ACG动画榜"}]}
            if url.endswith("/playlist/track/all"):
                return {
                    "songs": [
                        {"id": 101, "name": "春日影", "pop": 95, "ar": [{"name": "MyGO!!!!!"}], "al": {"name": "迷星叫"}},
                        {"id": 102, "name": "晴天", "pop": 100, "ar": [{"name": "周杰伦"}], "al": {"name": "叶惠美"}},
                    ]
                }
            raise AssertionError(f"Unexpected URL {url}")

        ingestor._get_json = fake_get  # type: ignore[method-assign]
        signals = ingestor.fetch_signals()
        self.assertEqual(len(signals), 1)
        self.assertEqual(signals[0].entity_hint, "春日影")

    def test_reddit_rss_and_jikan_parsers(self) -> None:
        sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry><title>Frieren episode hype</title><link href="https://www.reddit.com/r/anime/1/" /></entry>
        </feed>
        """
        sigs = parse_reddit_atom_rss(sample_xml, "anime", "anime")
        self.assertEqual(len(sigs), 1)

        title, artist = parse_jikan_theme_line('1: "Otonoke (オトノケ)" by Creepy Nuts (eps 1-12)')
        self.assertEqual(title, "Otonoke (オトノケ)")
        self.assertEqual(artist, "Creepy Nuts")

        # Verify Reddit PullPush fallback activates cleanly when Reddit blocks .json & .rss (403)
        red = RedditIngestor(Settings())

        def fake_get_json(url: str, params=None, headers=None):
            if "pullpush.io" in url:
                return {
                    "data": [
                        {
                            "title": "Frieren Season 2 OP discussion",
                            "score": 4200,
                            "num_comments": 510,
                            "upvote_ratio": 0.96,
                            "permalink": "/r/anime/comments/abc123/",
                        }
                    ]
                }
            raise RuntimeError("403 Blocked on datacenter IP")

        red._get_json = fake_get_json  # type: ignore[method-assign]
        red._fetch_rss_fallback = lambda sub, domain, headers: (_ for _ in ()).throw(RuntimeError("403 RSS"))  # type: ignore[method-assign]
        pp_sigs = red.fetch_signals()
        self.assertGreaterEqual(len(pp_sigs), 1)
        self.assertEqual(pp_sigs[0].extra.get("via"), "pullpush")
        self.assertIn("Frieren", pp_sigs[0].entity_hint)

    def test_expanded_catalog_coverage_and_integrity(self) -> None:
        ids = [a["entity_id"] for a in ANCHOR_CATALOG]
        self.assertEqual(len(ids), len(set(ids)), "Duplicate entity_id in ANCHOR_CATALOG")

        counts: Dict[tuple, int] = {}
        titles = set()
        for a in ANCHOR_CATALOG:
            key = (a["item_type"], a["sub_category"])
            counts[key] = counts.get(key, 0) + 1
            titles.add(a["canonical_title"])
            self.assertEqual(set(a["seed_regions"].keys()), {"CN", "AU", "JP", "TWHK", "US"})
            self.assertEqual(set(a["seed_matrix"].keys()), {"song_fame", "tie_in_buzz", "artist_fame", "trendy"})

        self.assertGreaterEqual(counts.get(("song", "anime"), 0), 40)
        self.assertGreaterEqual(counts.get(("song", "game"), 0), 20)
        self.assertGreaterEqual(counts.get(("song", "vocaloid"), 0), 15)
        self.assertGreaterEqual(counts.get(("song", "jrock"), 0), 12)
        self.assertGreaterEqual(counts.get(("anime", "anime"), 0), 15)
        self.assertGreaterEqual(counts.get(("game", "game"), 0), 15)

        # Spot-check 2025-2026 Anime hits & Global ACG Gacha / RPG / Indie Game OSTs
        for expected in ("IRIS OUT", "lulu.", "AIZO", "Lumière", "Wildfire", "Polumnia Omnia", "Tetoris", "Silksong"):
            self.assertTrue(any(expected in t for t in titles), f"Missing expected entry: {expected}")

        # Every non-Western track in songs.html MUST be represented in ANCHOR_CATALOG
        tracks = parse_repertoire(DEFAULT_SONGS_HTML)
        non_western = [t for t in tracks if t.artist not in ("Avril Lavigne", "Green Day")]
        song_anchors = [a for a in ANCHOR_CATALOG if a["item_type"] == "song"]
        for tr in non_western:
            found = any(
                match_repertoire([a["canonical_title"], a.get("title_cn", ""), a.get("title_jp", "")], [tr])[0]
                for a in song_anchors
            )
            self.assertTrue(found, f"Non-Western songs.html track missing from catalog.py: {tr.title}")

    def test_vocadb_and_bangumi_games_ingestors(self) -> None:
        settings = Settings()
        voc = VocaDBIngestor(settings)

        def fake_voc_get(url: str, params: Dict | None = None, headers: Dict | None = None):
            if "top-rated" in url:
                return [
                    {
                        "id": 999001,
                        "defaultName": "New SynthV Banger",
                        "artistString": "DECO*27 feat. Hatsune Miku",
                        "ratingScore": 350,
                        "favoritedTimes": 180,
                        "publishDate": "2026-03-01T00:00:00Z",
                    }
                ]
            return {"items": []}

        voc._get_json = fake_voc_get  # type: ignore[method-assign]
        voc_sigs = voc.fetch_signals()
        self.assertGreaterEqual(len(voc_sigs), 1)

        bgm = BangumiIngestor(settings)
        bgm._get_json = lambda url, params=None, headers=None: []  # type: ignore[method-assign]

        def fake_bgm_post(url: str, payload: Dict, headers: Dict | None = None):
            stype = payload["filter"]["type"][0]
            if stype == 4:
                return {
                    "data": [
                        {
                            "id": 444444,
                            "name": "Metaphor: ReFantazio",
                            "name_cn": "暗喻幻想：ReFantazio",
                            "collection": {"doing": 8500},
                            "rating": {"score": 8.2, "total": 12000},
                        }
                    ]
                }
            return {"data": []}

        bgm._post_json = fake_bgm_post  # type: ignore[method-assign]
        bgm_sigs = bgm.fetch_signals()
        self.assertEqual(len(bgm_sigs), 1)
        self.assertEqual(bgm_sigs[0].domain, "game")

        resolver = EntityResolver()
        entities, _ = resolver.build_entities_from_signals(voc_sigs + bgm_sigs, include_seed_anchors=False)
        self.assertIn("dyn-song-new-synthv-banger", entities)
        self.assertEqual(entities["dyn-song-new-synthv-banger"].sub_category, "vocaloid")
        self.assertIn("dyn-game-暗喻幻想-refantazio", entities)
        self.assertEqual(entities["dyn-game-暗喻幻想-refantazio"].item_type, "game")

    def test_related_song_finder_local_and_live_scoring(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            settings = Settings(
                db_path=tmp_path / "rel.db",
                songs_html_path=DEFAULT_SONGS_HTML,
                snapshot_output_path=tmp_path / "snap.json",
            )
            pipe = TrendRadarPipeline(settings=settings)
            snap = pipe.run_sync(seed_only=True)

            # Local related search for Idol should pull Idol + same artist YOASOBI + same franchise
            local_rel = find_related_in_snapshot("Idol", snap["entities"])
            rel_titles = {e["canonical_title"] for e in local_rel}
            self.assertIn("Idol", rel_titles)
            self.assertIn("Yoru ni Kakeru", rel_titles)
            self.assertIn("Yuusha", rel_titles)
            self.assertTrue(all(e.get("relation_tag") for e in local_rel))

            # Verify live discovery with mocked requests produces identical 4-window + 4-axis Matrix schema
            from unittest.mock import patch

            class _MockResp:
                def __init__(self, payload: Dict, ok: bool = True):
                    self._payload = payload
                    self.ok = ok

                def json(self) -> Dict:
                    return self._payload

            def fake_post(self_sess, url, json=None, timeout=10):
                return _MockResp(
                    {
                        "data": {
                            "Media": {
                                "id": 150672,
                                "idMal": 52034,
                                "title": {"english": "Oshi no Ko", "romaji": "Oshi no Ko"},
                                "popularity": 380000,
                                "trending": 45,
                                "averageScore": 86,
                                "seasonYear": 2023,
                                "recommendations": {"nodes": []},
                            }
                        }
                    }
                )

            def fake_get(self_sess, url, params=None, timeout=10):
                if "jikan.moe" in url:
                    return _MockResp(
                        {
                            "data": {
                                "openings": ['1: "Idol" by YOASOBI'],
                                "endings": ['1: "Mephisto" by QUEEN BEE'],
                            }
                        }
                    )
                if "itunes.apple.com" in url:
                    return _MockResp({"results": []})
                return _MockResp({"items": []})

            repertoire = parse_repertoire(DEFAULT_SONGS_HTML)
            with patch("requests.Session.post", fake_post), patch("requests.Session.get", fake_get):
                live_res = fetch_live_related_songs(
                    "Idol",
                    snap["entities"],
                    repertoire,
                    region="AU",
                    window="7d",
                )

            self.assertGreaterEqual(live_res["count"], 3)
            mephisto = next((e for e in live_res["entities"] if e["canonical_title"] == "Mephisto"), None)
            self.assertIsNotNone(mephisto)
            assert mephisto is not None
            self.assertEqual(set(mephisto["matrix"].keys()), {"song_fame", "tie_in_buzz", "artist_fame", "trendy"})
            self.assertEqual(set(mephisto["region_scores"]["ALL"].keys()), {"7d", "3m", "6m", "classic"})
            self.assertIn(" / ", mephisto["strategy_note"])

    def test_apple_music_top100_and_web_anime_chart_parser(self) -> None:
        sample_html = """
        <html><body>
        <script type="application/json" id="serialized-server-data">
        [
          {
            "data": {
              "sections": [
                {
                  "items": [
                    {
                      "itemKind": "trackLockup",
                      "title": "IRIS OUT",
                      "subtitleLinks": [{"title": "Kenshi Yonezu"}],
                      "contentDescriptor": {"kind": "song", "url": "https://music.apple.com/au/song/1"}
                    },
                    {
                      "itemKind": "trackLockup",
                      "title": "Otonoke",
                      "artistName": "Creepy Nuts",
                      "contentDescriptor": {"kind": "song", "url": "https://music.apple.com/au/song/2"}
                    }
                  ]
                }
              ],
              "resources": {
                "songs": {
                  "3": {
                    "type": "songs",
                    "attributes": {"name": "lulu.", "artistName": "Mrs. GREEN APPLE", "url": "https://music.apple.com/au/song/3"}
                  }
                }
              }
            }
          }
        ]
        </script>
        </body></html>
        """
        tracks = parse_apple_music_web_tracks(sample_html)
        self.assertEqual(len(tracks), 3)
        self.assertEqual(tracks[0][:2], ("IRIS OUT", "Kenshi Yonezu"))
        self.assertEqual(tracks[1][:2], ("Otonoke", "Creepy Nuts"))
        self.assertEqual(tracks[2][:2], ("lulu.", "Mrs. GREEN APPLE"))

        # Verify AppleMusicRSSIngestor calls /100/songs.json and tags tw/hk under market='CN'
        ing = AppleMusicRSSIngestor(Settings())
        requested_urls: List[str] = []

        def fake_get_json(url: str, params=None, headers=None):
            requested_urls.append(url)
            if "/tw/" in url:
                return {
                    "feed": {
                        "results": [
                            {"name": "Idol", "artistName": "YOASOBI", "genres": [{"name": "Anime"}]},
                            {"name": "晴天", "artistName": "周杰倫", "genres": [{"name": "Mandopop"}]},
                        ]
                    }
                }
            return {"feed": {"results": []}}

        ing._get_json = fake_get_json  # type: ignore[method-assign]
        ing._fetch_web_genre_chart = lambda sf, mkt, reg, gl: []  # type: ignore[method-assign]
        sigs = ing.fetch_signals()
        self.assertTrue(all("/most-played/100/songs.json" in u for u in requested_urls))
        self.assertEqual(len(sigs), 1)
        self.assertEqual(sigs[0].region, "TWHK")
        self.assertEqual(sigs[0].market, "CN")

    def test_spotify_kworb_html_and_public_json_parsers(self) -> None:
        sample_kworb = """
        <table><tbody>
          <tr><td>1</td><td>=</td><td><div><a href="#">Ed Sheeran</a> - <a href="#">Shape of You</a></div></td><td>500</td><td>1</td><td>(x10)</td><td>250,000</td></tr>
          <tr><td>12</td><td>+3</td><td><div><a href="#">YOASOBI</a> - <a href="#">Idol</a></div></td><td>120</td><td>5</td><td>(x2)</td><td>88,400</td></tr>
          <tr><td>44</td><td>NEW</td><td><div><a href="#">Kenshi Yonezu</a> - <a href="#">IRIS OUT</a></div></td><td>15</td><td>44</td><td></td><td>41,200</td></tr>
          <tr><td>60</td><td>=</td><td><div><a href="#">周杰倫</a> - <a href="#">晴天</a></div></td><td>999</td><td>1</td><td></td><td>35,000</td></tr>
        </tbody></table>
        """
        rows = parse_kworb_spotify_daily_html(sample_kworb)
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[1]["artist"], "YOASOBI")
        self.assertEqual(rows[1]["title"], "Idol")
        self.assertEqual(rows[1]["streams"], 88400)

        sample_public = {
            "chartEntryViewResponses": [
                {
                    "displayChart": {"chartMetadata": {"uri": "spotify:chart:regional-au-weekly-latest"}},
                    "entries": [
                        {
                            "trackMetadata": {"trackName": "Otonoke", "artists": [{"name": "Creepy Nuts"}], "trackUri": "spotify:track:xyz"},
                            "chartEntryData": {"currentRank": 25, "streams": 92000},
                        },
                        {
                            "trackMetadata": {"trackName": "Shape of You", "artists": [{"name": "Ed Sheeran"}], "trackUri": "spotify:track:abc"},
                            "chartEntryData": {"currentRank": 1, "streams": 500000},
                        },
                    ],
                }
            ]
        }
        pub_sigs = parse_spotify_public_charts_json(sample_public)
        self.assertEqual(len(pub_sigs), 1)
        self.assertEqual(pub_sigs[0].region, "AU")
        self.assertEqual(pub_sigs[0].entity_hint, "Otonoke")

        # End-to-end SpotifyChartsIngestor filter verification
        sp = SpotifyChartsIngestor(Settings())

        class _FakeResp:
            def __init__(self, text: str):
                self.text = text

            def raise_for_status(self) -> None:
                return None

        sp.session.get = lambda url, headers=None, timeout=12: _FakeResp(sample_kworb) if "au_daily" in url else _FakeResp("<table></table>")  # type: ignore[method-assign]
        sp._get_json = lambda url, params=None, headers=None: sample_public  # type: ignore[method-assign]
        sp_sigs = sp.fetch_signals()
        titles = {s.entity_hint for s in sp_sigs}
        self.assertEqual(titles, {"Idol", "IRIS OUT", "Otonoke"})

    def test_crossover_filters_shelf_life_audience_fit_and_upcoming_catalysts(self) -> None:
        # Game-Animation Hybrids & Western ACG Con Hits MUST pass while generic Western Pop stays blocked
        self.assertEqual(classify_music_category("I Really Want to Stay at Your House", "Rosa Walton", anime="Cyberpunk: Edgerunners"), "game")
        self.assertEqual(classify_music_category("Ma Meilleure Ennemie", "Stromae & Pomme", anime="Arcane"), "game")
        self.assertEqual(classify_music_category("Enemy", "Imagine Dragons", anime="Arcane"), "game")
        self.assertEqual(classify_music_category("Poison", "Blake Roman", anime="Hazbin Hotel"), "crossover")
        self.assertEqual(classify_music_category("Sunflower", "Post Malone", anime="Spider-Verse"), "crossover")
        self.assertEqual(classify_music_category("INERTIA", "Hiroyuki Sawano", anime="To Be Hero X"), "crossover")
        self.assertEqual(classify_music_category("Dive Back In Time", "白鲨JAWS", anime="Link Click"), "crossover")
        # Generic non-ACG tracks by Imagine Dragons / Post Malone / Ed Sheeran MUST stay blocked!
        self.assertIsNone(classify_music_category("Believer", "Imagine Dragons"))
        self.assertIsNone(classify_music_category("Circles", "Post Malone"))
        self.assertIsNone(classify_music_category("Shape of You", "Ed Sheeran"))

        # Verify Shelf-Life, Audience Fit, and Upcoming Sequel Catalysts populate in snapshot
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            settings = Settings(
                db_path=tmp_path / "insights.db",
                songs_html_path=DEFAULT_SONGS_HTML,
                snapshot_output_path=tmp_path / "snap.json",
            )
            pipe = TrendRadarPipeline(settings=settings)
            snap = pipe.run_sync(seed_only=True)

            self.assertGreaterEqual(len(snap.get("upcoming_catalysts") or []), 6)
            by_id = {e["entity_id"]: e for e in snap["entities"]}
            # Edgerunners & Arcane & Hazbin entries present
            self.assertIn("song-stay-at-your-house", by_id)
            self.assertIn("song-ma-meilleure-ennemie", by_id)
            self.assertIn("song-poison-hazbin", by_id)
            # Check Dual-Crowd vs CN Crowd vs AU/West Audience Fit separation
            self.assertEqual(by_id["song-haruhikage"]["audience_fit"], "cn_heavy")
            self.assertEqual(by_id["song-poison-hazbin"]["audience_fit"], "au_west")
            self.assertEqual(by_id["song-idol"]["audience_fit"], "dual")
            # Check Shelf-Life ROI & Upcoming Sequel Catalyst tagging
            self.assertTrue(by_id["song-stay-at-your-house"]["catalyst_label"].startswith("⏳ Upcoming:"))
            self.assertTrue(by_id["song-constellation"]["catalyst_label"].startswith("⏳ Upcoming:"))
            for ent in snap["entities"]:
                self.assertIn(ent["shelf_life"], {"long_tail", "short_flash", "classic", "rising_watch"})
                self.assertIn(ent["audience_fit"], {"dual", "cn_heavy", "au_west", "jp_leading", "niche"})


if __name__ == "__main__":
    unittest.main()
