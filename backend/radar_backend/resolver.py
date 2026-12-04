"""Canonical catalog + fuzzy song/anime/game entity resolver.

Ensures ONLY pure song names (extracted via song_cleaner + fuzzy matching) appear on song lists,
while anime & game signals power both their own leaderboards AND songs' `tie_in_buzz` matrix axis.
"""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

from .filters import (
    classify_music_category,
    is_chatter_or_noise_title,
    is_chinese_song_related,
    is_western_or_kpop_mainstream,
)
from .models import CanonicalEntity, PlatformSignal
from .song_cleaner import (
    clean_artist_name,
    extract_clean_song_title,
    fuzzy_match_best,
    is_non_acg_idol_or_tour_noise,
    normalize_for_fuzzy,
)

DYNAMIC_SONG_SPAWN_SOURCES = {"animethemes", "apple_music", "apple_music_cn", "youtube", "netease"}
DYNAMIC_ANIME_SPAWN_SOURCES = {"anilist", "bangumi"}

# Maps filter category -> simplified song sub_category ('anime' | 'jrock' | 'game' | 'vocaloid')
_FILTER_TO_SUBCAT = {
    "anime": "anime",
    "vocaloid": "vocaloid",
    "game": "game",
    "jmusic": "jrock",
}


def _song(
    eid: str,
    title: str,
    sub: str,
    artist: str,
    tie_in: str,
    era: str,
    aliases: List[str],
    *,
    title_cn: str = "",
    title_jp: str = "",
    tie_in_cn: str = "",
    scores_cn: Tuple[float, float, float, float] = (70, 75, 78, 82),  # (7d, 3m, 6m, classic)
    scores_au: Tuple[float, float, float, float] = (70, 75, 78, 82),
    scores_jp: Tuple[float, float, float, float] = (75, 78, 80, 84),
    scores_tw: Tuple[float, float, float, float] = (75, 78, 80, 84),
    scores_us: Tuple[float, float, float, float] = (70, 75, 78, 82),
    matrix: Tuple[float, float, float, float] = (80, 75, 80, 70),  # (song_fame, tie_in_buzz, artist_fame, trendy)
    vel: float = 5.0,
    benchmark_role: str = "",
    tags: Optional[List[str]] = None,
) -> Dict:
    return {
        "entity_id": eid,
        "item_type": "song",
        "sub_category": sub,
        "canonical_title": title,
        "title_cn": title_cn,
        "title_jp": title_jp,
        "tie_in_title": tie_in,
        "tie_in_title_cn": tie_in_cn,
        "artist": artist,
        "era": era,
        "aliases": aliases,
        "tags": tags or [sub],
        "benchmark_role": benchmark_role,
        "seed_regions": {
            "CN": {"7d": scores_cn[0], "3m": scores_cn[1], "6m": scores_cn[2], "classic": scores_cn[3]},
            "AU": {"7d": scores_au[0], "3m": scores_au[1], "6m": scores_au[2], "classic": scores_au[3]},
            "JP": {"7d": scores_jp[0], "3m": scores_jp[1], "6m": scores_jp[2], "classic": scores_jp[3]},
            "TWHK": {"7d": scores_tw[0], "3m": scores_tw[1], "6m": scores_tw[2], "classic": scores_tw[3]},
            "US": {"7d": scores_us[0], "3m": scores_us[1], "6m": scores_us[2], "classic": scores_us[3]},
        },
        "seed_matrix": {
            "song_fame": matrix[0],
            "tie_in_buzz": matrix[1],
            "artist_fame": matrix[2],
            "trendy": matrix[3],
        },
        "seed_vel": vel,
    }


def _media(
    eid: str,
    item_type: str,  # 'anime' or 'game'
    title: str,
    era: str,
    aliases: List[str],
    *,
    title_cn: str = "",
    title_jp: str = "",
    creator: str = "",
    scores_cn: Tuple[float, float, float, float] = (75, 78, 80, 85),
    scores_au: Tuple[float, float, float, float] = (75, 78, 80, 85),
    scores_jp: Tuple[float, float, float, float] = (80, 82, 84, 88),
    scores_tw: Tuple[float, float, float, float] = (78, 80, 82, 86),
    scores_us: Tuple[float, float, float, float] = (75, 78, 80, 85),
    matrix: Tuple[float, float, float, float] = (85, 90, 82, 76),
    vel: float = 8.0,
    tags: Optional[List[str]] = None,
) -> Dict:
    return {
        "entity_id": eid,
        "item_type": item_type,
        "sub_category": item_type,
        "canonical_title": title,
        "title_cn": title_cn,
        "title_jp": title_jp,
        "tie_in_title": title,
        "tie_in_title_cn": title_cn,
        "artist": creator,
        "era": era,
        "aliases": aliases,
        "tags": tags or [item_type],
        "benchmark_role": "",
        "seed_regions": {
            "CN": {"7d": scores_cn[0], "3m": scores_cn[1], "6m": scores_cn[2], "classic": scores_cn[3]},
            "AU": {"7d": scores_au[0], "3m": scores_au[1], "6m": scores_au[2], "classic": scores_au[3]},
            "JP": {"7d": scores_jp[0], "3m": scores_jp[1], "6m": scores_jp[2], "classic": scores_jp[3]},
            "TWHK": {"7d": scores_tw[0], "3m": scores_tw[1], "6m": scores_tw[2], "classic": scores_tw[3]},
            "US": {"7d": scores_us[0], "3m": scores_us[1], "6m": scores_us[2], "classic": scores_us[3]},
        },
        "seed_matrix": {
            "song_fame": matrix[0],
            "tie_in_buzz": matrix[1],
            "artist_fame": matrix[2],
            "trendy": matrix[3],
        },
        "seed_vel": vel,
    }


ANCHOR_CATALOG: List[Dict] = [
    # ===================== SONGS: ANIME (动漫曲) =====================
    _song(
        "song-idol", "Idol", "anime", "YOASOBI", "Oshi no Ko", "2020s",
        ["idol", "アイドル", "偶像", "yoasobi idol"],
        title_cn="偶像", title_jp="アイドル", tie_in_cn="我推的孩子",
        scores_cn=(78, 82, 86, 96), scores_au=(82, 86, 88, 95),
        scores_jp=(86, 89, 92, 98), scores_tw=(85, 88, 91, 97), scores_us=(80, 84, 87, 94),
        matrix=(97, 89, 98, 78), vel=12.0,
        benchmark_role="👑 全能代表 (四维拉满)",
    ),
    _song(
        "song-otonoke", "Otonoke", "anime", "Creepy Nuts", "DAN DA DAN", "2024-2026",
        ["otonoke", "オトノケ", "dandadan op", "胆大党 op"],
        title_cn="オトノケ", title_jp="オトノケ", tie_in_cn="胆大党",
        scores_cn=(76, 82, 85, 74), scores_au=(92, 94, 91, 82),
        scores_jp=(90, 93, 92, 81), scores_tw=(84, 87, 86, 76), scores_us=(95, 96, 93, 85),
        matrix=(88, 93, 91, 95), vel=36.0,
        benchmark_role="🔥 Trendy 上升代表",
    ),
    _song(
        "song-haruhikage", "Haruhikage", "anime", "MyGO!!!!!", "BanG Dream! It's MyGO!!!!!", "2020s",
        ["haruhikage", "春日影", "为什么要演奏春日影"],
        title_cn="春日影", title_jp="春日影", tie_in_cn="迷途之子!!!!! (MyGO!!!!!)",
        scores_cn=(96, 97, 96, 92), scores_au=(36, 38, 40, 34),
        scores_jp=(64, 67, 68, 60), scores_tw=(90, 91, 90, 86), scores_us=(22, 24, 26, 20),
        matrix=(82, 96, 76, 88), vel=26.0,
        benchmark_role="📺 动漫讨论度代表 (中区爆款)",
    ),
    _song(
        "song-alter-ego", "Alter Ego", "anime", "Ave Mujica", "BanG Dream! Ave Mujica", "2025-2026",
        ["alter ego", "颜", "ave mujica alter ego"],
        title_cn="颜 (Alter Ego)", title_jp="顔", tie_in_cn="颂乐人偶 (Ave Mujica)",
        scores_cn=(90, 92, 91, 78), scores_au=(38, 40, 42, 35),
        scores_jp=(68, 70, 71, 60), scores_tw=(86, 88, 87, 76), scores_us=(26, 28, 30, 24),
        matrix=(74, 91, 75, 86), vel=22.0,
    ),
    _song(
        "song-constellation", "If I Could Be a Constellation", "anime", "Kessoku Band", "Bocchi the Rock!", "2020s",
        ["if i could be a constellation", "seiza ni naretara", "星座になれたら", "若能化作星座"],
        title_cn="若能化作星座", title_jp="星座になれたら", tie_in_cn="孤独摇滚！",
        scores_cn=(84, 86, 88, 93), scores_au=(75, 78, 80, 87),
        scores_jp=(86, 88, 90, 94), scores_tw=(89, 90, 91, 94), scores_us=(72, 75, 77, 85),
        matrix=(90, 91, 84, 74), vel=10.0,
    ),
    _song(
        "song-yuusha", "Yuusha", "anime", "YOASOBI", "Frieren: Beyond Journey's End", "2020s",
        ["yuusha", "勇者", "frieren op", "芙莉莲 op"],
        title_cn="勇者", title_jp="勇者", tie_in_cn="葬送的芙莉莲",
        scores_cn=(82, 85, 87, 90), scores_au=(84, 87, 89, 92),
        scores_jp=(87, 89, 90, 92), scores_tw=(86, 88, 89, 91), scores_us=(86, 89, 90, 93),
        matrix=(88, 95, 98, 82), vel=16.0,
    ),
    _song(
        "song-kick-back", "KICK BACK", "anime", "Kenshi Yonezu", "Chainsaw Man", "2020s",
        ["kick back", "chainsaw man op", "电锯人 op"],
        title_cn="KICK BACK", title_jp="KICK BACK", tie_in_cn="电锯人",
        scores_cn=(74, 77, 80, 90), scores_au=(80, 83, 85, 92),
        scores_jp=(82, 85, 87, 93), scores_tw=(79, 82, 84, 90), scores_us=(84, 86, 88, 94),
        matrix=(91, 85, 97, 74), vel=11.0,
        benchmark_role="🎤 歌手知名度代表",
    ),
    _song(
        "song-specialz", "SPECIALZ", "anime", "King Gnu", "Jujutsu Kaisen", "2020s",
        ["specialz", "jujutsu kaisen op", "咒术回战 op"],
        title_cn="SPECIALZ", title_jp="SPECIALZ", tie_in_cn="咒术回战",
        scores_cn=(54, 58, 62, 76), scores_au=(84, 87, 88, 91),
        scores_jp=(81, 84, 85, 89), scores_tw=(67, 70, 72, 79), scores_us=(89, 91, 92, 93),
        matrix=(87, 90, 90, 76), vel=9.0,
    ),
    _song(
        "song-gurenge", "Gurenge", "anime", "LiSA", "Demon Slayer", "2010s",
        ["gurenge", "紅蓮華", "红莲华", "demon slayer op"],
        title_cn="红莲华", title_jp="紅蓮華", tie_in_cn="鬼灭之刃",
        scores_cn=(74, 77, 80, 96), scores_au=(78, 81, 83, 95),
        scores_jp=(80, 83, 85, 97), scores_tw=(82, 85, 87, 96), scores_us=(81, 84, 86, 96),
        matrix=(95, 88, 93, 62), vel=6.0,
    ),
    _song(
        "song-mixed-nuts", "Mixed Nuts", "anime", "Official HIGE DANDism", "SPY x FAMILY", "2020s",
        ["mixed nuts", "ミックスナッツ", "spy x family op"],
        title_cn="Mixed Nuts", title_jp="ミックスナッツ", tie_in_cn="间谍过家家",
        scores_cn=(72, 76, 79, 88), scores_au=(73, 76, 79, 87),
        scores_jp=(81, 84, 86, 92), scores_tw=(80, 83, 85, 90), scores_us=(74, 77, 80, 88),
        matrix=(86, 84, 92, 66), vel=7.0,
    ),
    _song(
        "song-bling-bang", "Bling-Bang-Bang-Born", "anime", "Creepy Nuts", "MASHLE", "2024-2026",
        ["bling-bang-bang-born", "bling bang bang born", "mashle op"],
        title_cn="Bling-Bang-Bang-Born", title_jp="Bling-Bang-Bang-Born", tie_in_cn="物理魔法使马修",
        scores_cn=(66, 74, 80, 79), scores_au=(74, 81, 85, 83),
        scores_jp=(73, 79, 83, 84), scores_tw=(74, 80, 84, 82), scores_us=(76, 83, 87, 85),
        matrix=(89, 72, 91, 68), vel=-6.0,
    ),
    _song(
        "song-colors", "COLORS", "anime", "FLOW", "Code Geass", "2000s",
        ["colors", "flow colors", "code geass op"],
        title_cn="COLORS", title_jp="COLORS", tie_in_cn="反叛的鲁路修",
        scores_cn=(58, 60, 62, 90), scores_au=(54, 56, 58, 88),
        scores_jp=(50, 52, 54, 84), scores_tw=(57, 59, 61, 86), scores_us=(56, 58, 60, 89),
        matrix=(90, 74, 83, 44), vel=3.0,
        benchmark_role="⭐ 经典常青代表",
    ),
    _song(
        "song-tamashii", "Tamashii no Refrain", "anime", "Yoko Takahashi", "Neon Genesis Evangelion", "1990s",
        ["tamashii no refrain", "魂のルフラン", "魂之轮回"],
        title_cn="魂之轮回", title_jp="魂のルフラン", tie_in_cn="新世纪福音战士",
        scores_cn=(62, 64, 66, 92), scores_au=(45, 47, 50, 79),
        scores_jp=(72, 74, 76, 95), scores_tw=(69, 71, 73, 90), scores_us=(43, 45, 48, 77),
        matrix=(88, 78, 82, 42), vel=2.0,
    ),
    _song(
        "song-tori-no-uta", "Tori no Uta", "anime", "Lia", "AIR", "2000s",
        ["tori no uta", "鳥の詩", "鸟之诗"],
        title_cn="鸟之诗", title_jp="鳥の詩", tie_in_cn="AIR",
        scores_cn=(66, 68, 70, 94), scores_au=(31, 33, 35, 58),
        scores_jp=(63, 65, 67, 91), scores_tw=(72, 74, 76, 92), scores_us=(29, 31, 33, 56),
        matrix=(85, 62, 76, 38), vel=1.0,
    ),
    _song(
        "song-renai-circulation", "Renai Circulation", "anime", "Kana Hanazawa", "Bakemonogatari", "2010s",
        ["renai circulation", "恋爱循环", "恋愛サーキュレーション", "恋爱サーキュレーション"],
        title_cn="恋爱循环", title_jp="恋愛サーキュレーション", tie_in_cn="化物语",
        scores_cn=(68, 70, 73, 95), scores_au=(64, 67, 69, 93),
        scores_jp=(65, 68, 70, 92), scores_tw=(71, 73, 75, 95), scores_us=(66, 69, 71, 94),
        matrix=(94, 72, 85, 52), vel=3.0,
    ),
    _song(
        "song-catch-you", "Catch You Catch Me", "anime", "Gumi", "Cardcaptor Sakura", "1990s",
        ["catch you catch me", "cardcaptor sakura op"],
        title_cn="Catch You Catch Me", title_jp="Catch You Catch Me", tie_in_cn="魔卡少女樱",
        scores_cn=(64, 66, 69, 90), scores_au=(48, 50, 52, 78),
        scores_jp=(60, 62, 64, 86), scores_tw=(68, 70, 72, 91), scores_us=(46, 48, 50, 77),
        matrix=(84, 70, 72, 40), vel=2.0,
    ),
    _song(
        "song-memories", "Memories", "anime", "Maki Otsuki", "One Piece", "1990s",
        ["memories one piece", "maki otsuki memories"],
        title_cn="Memories", title_jp="memories", tie_in_cn="海贼王",
        scores_cn=(68, 70, 73, 90), scores_au=(66, 68, 71, 88),
        scores_jp=(72, 74, 76, 92), scores_tw=(71, 73, 75, 90), scores_us=(69, 71, 74, 89),
        matrix=(86, 86, 72, 48), vel=4.0,
    ),
    _song(
        "song-pururin", "Purupuru Pururin", "anime", "Rina Satou", "Welcome to the N.H.K.", "2000s",
        ["purupuru pururin", "puru puru pururin", "pururin", "ぷるぷるんシャルム"],
        title_cn="ぷるぷるんシャルム", title_jp="ぷるぷるんシャルム", tie_in_cn="欢迎加入NHK！",
        scores_cn=(47, 50, 52, 69), scores_au=(36, 38, 41, 58),
        scores_jp=(44, 46, 49, 66), scores_tw=(46, 48, 51, 65), scores_us=(42, 44, 47, 64),
        matrix=(64, 52, 58, 45), vel=4.0,
    ),

    # ===================== SONGS: J-ROCK / J-POP (jrock) =====================
    _song(
        "song-night-dancer", "NIGHT DANCER", "jrock", "imase", "J-Pop Viral (Standalone)", "2020s",
        ["night dancer", "imase night dancer"],
        title_cn="NIGHT DANCER", title_jp="NIGHT DANCER", tie_in_cn="独立单曲 (无动漫联动)",
        scores_cn=(72, 74, 77, 84), scores_au=(71, 74, 76, 82),
        scores_jp=(74, 77, 79, 85), scores_tw=(79, 81, 83, 87), scores_us=(68, 71, 73, 79),
        matrix=(86, 18, 84, 64), vel=4.0,
    ),
    _song(
        "song-yoru-ni-kakeru", "Yoru ni Kakeru", "jrock", "YOASOBI", "Standalone J-Pop", "2020s",
        ["yoru ni kakeru", "夜に駆ける", "奔向夜晚", "racing into the night"],
        title_cn="奔向夜晚", title_jp="夜に駆ける", tie_in_cn="独立单曲",
        scores_cn=(76, 78, 81, 95), scores_au=(75, 77, 80, 92),
        scores_jp=(82, 84, 86, 97), scores_tw=(81, 83, 85, 95), scores_us=(73, 76, 79, 90),
        matrix=(95, 22, 98, 56), vel=3.0,
    ),
    _song(
        "song-kaiju-no-hanauta", "Kaiju no Hanauta", "jrock", "Vaundy", "Standalone J-Rock", "2020s",
        ["kaiju no hanauta", "怪獣の花唄", "怪兽之花呗"],
        title_cn="怪兽之花呗", title_jp="怪獣の花唄", tie_in_cn="独立单曲",
        scores_cn=(70, 73, 75, 82), scores_au=(64, 67, 70, 76),
        scores_jp=(89, 91, 92, 94), scores_tw=(80, 82, 84, 86), scores_us=(62, 65, 68, 74),
        matrix=(88, 20, 90, 78), vel=14.0,
    ),
    _song(
        "song-iris-out", "IRIS OUT", "jrock", "Kenshi Yonezu", "Chainsaw Man: Reze Arc", "2025-2026",
        ["iris out", "kenshi yonezu iris out", "米津玄師 iris out"],
        title_cn="IRIS OUT", title_jp="IRIS OUT", tie_in_cn="电锯人 蕾塞篇",
        scores_cn=(80, 84, 82, 74), scores_au=(78, 82, 80, 72),
        scores_jp=(94, 95, 92, 84), scores_tw=(88, 90, 87, 78), scores_us=(79, 82, 80, 73),
        matrix=(86, 82, 97, 92), vel=32.0,
    ),

    # ===================== SONGS: VOCALOID =====================
    _song(
        "song-mesmerizer", "Mesmerizer", "vocaloid", "32ki (feat. Miku & Teto)", "Vocaloid Original", "2024-2026",
        ["mesmerizer", "メズマライザー", "催眠者"],
        title_cn="催眠者", title_jp="メズマライザー", tie_in_cn="Vocaloid 原创曲",
        scores_cn=(83, 86, 88, 82), scores_au=(81, 84, 86, 80),
        scores_jp=(88, 90, 92, 86), scores_tw=(86, 88, 90, 84), scores_us=(85, 87, 89, 83),
        matrix=(91, 25, 72, 88), vel=20.0,
        benchmark_role="💿 纯曲/Vocaloid 代表",
    ),
    _song(
        "song-tetoris", "Tetoris", "vocaloid", "Hiiragi Magnetite (feat. Kasane Teto)", "Vocaloid / SynthV", "2024-2026",
        ["tetoris", "テトリス", "hiiragi magnetite tetoris"],
        title_cn="俄罗斯方块 (Tetoris)", title_jp="テトリス", tie_in_cn="SynthV / 重音Teto",
        scores_cn=(81, 84, 86, 78), scores_au=(77, 80, 82, 74),
        scores_jp=(88, 90, 91, 84), scores_tw=(84, 86, 88, 80), scores_us=(80, 83, 85, 76),
        matrix=(85, 24, 72, 90), vel=25.0,
    ),
    _song(
        "song-lagtrain", "Lagtrain", "vocaloid", "inabakumori", "Vocaloid Original", "2020s",
        ["lagtrain", "ラグトレイン", "滞后列车"],
        title_cn="滞后列车", title_jp="ラグトレイン", tie_in_cn="Vocaloid 原创曲",
        scores_cn=(71, 73, 75, 86), scores_au=(68, 71, 73, 85),
        scores_jp=(75, 77, 79, 88), scores_tw=(74, 76, 78, 87), scores_us=(71, 73, 75, 86),
        matrix=(86, 20, 80, 62), vel=6.0,
    ),
    _song(
        "song-world-is-mine", "World is Mine", "vocaloid", "ryo (supercell)", "Vocaloid / Hatsune Miku", "2000s",
        ["world is mine", "ワールドイズマイン", "世界第一公主殿下"],
        title_cn="世界第一公主殿下", title_jp="ワールドイズマイン", tie_in_cn="Vocaloid 经典",
        scores_cn=(64, 66, 69, 94), scores_au=(65, 67, 70, 92),
        scores_jp=(68, 70, 73, 95), scores_tw=(69, 71, 74, 93), scores_us=(67, 69, 72, 93),
        matrix=(93, 28, 86, 46), vel=2.0,
    ),
    _song(
        "song-king-kanaria", "KING", "vocaloid", "Kanaria", "Vocaloid Original", "2020s",
        ["kanaria king", "king kanaria"],
        title_cn="KING", title_jp="KING", tie_in_cn="Vocaloid 原创曲",
        scores_cn=(66, 69, 72, 86), scores_au=(65, 68, 71, 84),
        scores_jp=(70, 73, 75, 88), scores_tw=(69, 72, 74, 86), scores_us=(66, 69, 72, 85),
        matrix=(85, 22, 82, 54), vel=3.0,
    ),

    # ===================== SONGS: GAME (游戏曲) =====================
    _song(
        "song-bad-apple", "Bad Apple!!", "game", "Alstroemeria Records / nomico", "Touhou Project", "2000s",
        ["bad apple", "bad apple feat nomico"],
        title_cn="Bad Apple!!", title_jp="Bad Apple!! feat. nomico", tie_in_cn="东方Project",
        scores_cn=(73, 75, 77, 96), scores_au=(74, 76, 78, 94),
        scores_jp=(76, 78, 80, 96), scores_tw=(78, 80, 82, 95), scores_us=(77, 79, 81, 95),
        matrix=(95, 82, 76, 58), vel=6.0,
    ),
    _song(
        "song-unwelcome-school", "Unwelcome School", "game", "Mitsukiyo", "Blue Archive", "2020s",
        ["unwelcome school", "blue archive bgm"],
        title_cn="Unwelcome School", title_jp="Unwelcome School", tie_in_cn="蔚蓝档案",
        scores_cn=(79, 81, 83, 86), scores_au=(70, 73, 75, 82),
        scores_jp=(82, 84, 86, 89), scores_tw=(84, 86, 88, 88), scores_us=(72, 75, 77, 84),
        matrix=(86, 85, 74, 76), vel=12.0,
    ),
    _song(
        "song-last-surprise", "Last Surprise", "game", "Lyn / Shoji Meguro", "Persona 5", "2010s",
        ["last surprise", "never see it coming"],
        title_cn="Last Surprise", title_jp="Last Surprise", tie_in_cn="女神异闻录5",
        scores_cn=(64, 67, 69, 86), scores_au=(78, 80, 82, 93),
        scores_jp=(72, 75, 77, 90), scores_tw=(70, 73, 75, 88), scores_us=(82, 84, 86, 95),
        matrix=(89, 84, 82, 56), vel=5.0,
    ),
    _song(
        "song-megalovania", "MEGALOVANIA", "game", "Toby Fox", "Undertale", "2010s",
        ["megalovania", "undertale megalovania"],
        title_cn="MEGALOVANIA", title_jp="MEGALOVANIA", tie_in_cn="传说之下",
        scores_cn=(66, 69, 71, 88), scores_au=(79, 81, 83, 94),
        scores_jp=(73, 75, 77, 89), scores_tw=(70, 73, 75, 88), scores_us=(84, 86, 88, 96),
        matrix=(92, 80, 86, 54), vel=4.0,
    ),

    # ===================== ANIME SHOWS (动漫榜) =====================
    _media(
        "anime-frieren", "anime", "Frieren: Beyond Journey's End", "2020s",
        ["frieren", "sousou no frieren", "葬送的芙莉莲", "葬送のフリーレン"],
        title_cn="葬送的芙莉莲", title_jp="葬送のフリーレン", creator="Madhouse",
        scores_cn=(86, 88, 90, 94), scores_au=(88, 90, 91, 95),
        scores_jp=(90, 91, 92, 95), scores_tw=(89, 90, 91, 94), scores_us=(90, 91, 92, 95),
        matrix=(88, 96, 92, 86), vel=18.0,
    ),
    _media(
        "anime-dandadan", "anime", "DAN DA DAN", "2024-2026",
        ["dandadan", "dan da dan", "胆大党", "ダンダダン", "超自然武装当哒当"],
        title_cn="胆大党", title_jp="ダンダダン", creator="Science SARU",
        scores_cn=(78, 84, 86, 78), scores_au=(92, 94, 92, 84),
        scores_jp=(90, 93, 91, 83), scores_tw=(85, 88, 87, 80), scores_us=(95, 96, 94, 86),
        matrix=(88, 94, 90, 95), vel=34.0,
    ),
    _media(
        "anime-mygo", "anime", "BanG Dream! It's MyGO!!!!!", "2020s",
        ["mygo", "迷途之子", "bang dream it's mygo"],
        title_cn="迷途之子!!!!! (MyGO!!!!!)", title_jp="BanG Dream! It's MyGO!!!!!", creator="SANZIGEN",
        scores_cn=(96, 97, 96, 92), scores_au=(35, 38, 40, 34),
        scores_jp=(66, 68, 70, 62), scores_tw=(92, 93, 92, 88), scores_us=(24, 26, 28, 22),
        matrix=(82, 96, 78, 88), vel=24.0,
    ),
    _media(
        "anime-ave-mujica", "anime", "BanG Dream! Ave Mujica", "2025-2026",
        ["ave mujica", "颂乐人偶", "母鸡卡"],
        title_cn="颂乐人偶 (Ave Mujica)", title_jp="BanG Dream! Ave Mujica", creator="SANZIGEN",
        scores_cn=(91, 93, 92, 78), scores_au=(39, 41, 43, 35),
        scores_jp=(70, 72, 73, 62), scores_tw=(87, 89, 88, 77), scores_us=(28, 30, 32, 24),
        matrix=(76, 92, 76, 89), vel=26.0,
    ),
    _media(
        "anime-bocchi", "anime", "Bocchi the Rock!", "2020s",
        ["bocchi the rock", "孤独摇滚", "ぼっち・ざ・ろっく"],
        title_cn="孤独摇滚！", title_jp="ぼっち・ざ・ろっく！", creator="CloverWorks",
        scores_cn=(85, 87, 89, 94), scores_au=(78, 81, 83, 89),
        scores_jp=(88, 90, 91, 95), scores_tw=(90, 91, 92, 95), scores_us=(76, 79, 81, 88),
        matrix=(90, 92, 85, 76), vel=12.0,
    ),
    _media(
        "anime-jjk", "anime", "Jujutsu Kaisen", "2020s",
        ["jujutsu kaisen", "咒术回战", "呪術廻戦"],
        title_cn="咒术回战", title_jp="呪術廻戦", creator="MAPPA",
        scores_cn=(70, 74, 78, 86), scores_au=(88, 90, 91, 94),
        scores_jp=(86, 88, 90, 93), scores_tw=(78, 81, 83, 88), scores_us=(92, 94, 95, 96),
        matrix=(87, 92, 90, 80), vel=14.0,
    ),
    _media(
        "anime-oshi-no-ko", "anime", "Oshi no Ko", "2020s",
        ["oshi no ko", "我推的孩子", "推しの子"],
        title_cn="我推的孩子", title_jp="【推しの子】", creator="Doga Kobo",
        scores_cn=(76, 80, 84, 90), scores_au=(80, 83, 86, 90),
        scores_jp=(86, 88, 90, 93), scores_tw=(84, 86, 88, 91), scores_us=(79, 82, 85, 89),
        matrix=(97, 89, 96, 76), vel=10.0,
    ),
    _media(
        "anime-demon-slayer", "anime", "Demon Slayer", "2010s",
        ["demon slayer", "kimetsu no yaiba", "鬼灭之刃", "鬼滅の刃"],
        title_cn="鬼灭之刃", title_jp="鬼滅の刃", creator="ufotable",
        scores_cn=(82, 84, 86, 94), scores_au=(82, 85, 87, 94),
        scores_jp=(86, 88, 90, 97), scores_tw=(85, 87, 89, 95), scores_us=(84, 86, 88, 95),
        matrix=(95, 90, 93, 74), vel=11.0,
    ),
    _media(
        "anime-one-piece", "anime", "One Piece", "1990s",
        ["one piece", "航海王", "海贼王", "ワンピース"],
        title_cn="航海王 / 海贼王", title_jp="ワンピース", creator="Toei Animation",
        scores_cn=(84, 85, 86, 97), scores_au=(82, 84, 85, 95),
        scores_jp=(88, 89, 90, 98), scores_tw=(86, 87, 88, 96), scores_us=(86, 87, 88, 96),
        matrix=(88, 92, 84, 72), vel=8.0,
    ),
    _media(
        "anime-spyxfamily", "anime", "SPY x FAMILY", "2020s",
        ["spy x family", "spyxfamily", "间谍过家家", "間諜家家酒"],
        title_cn="间谍过家家", title_jp="SPY×FAMILY", creator="WIT / CloverWorks",
        scores_cn=(78, 81, 83, 89), scores_au=(78, 80, 82, 88),
        scores_jp=(84, 86, 88, 92), scores_tw=(82, 84, 86, 90), scores_us=(79, 81, 83, 89),
        matrix=(86, 86, 90, 72), vel=9.0,
    ),
    _media(
        "anime-eva", "anime", "Neon Genesis Evangelion", "1990s",
        ["evangelion", "新世纪福音战士", "新世紀エヴァンゲリオン"],
        title_cn="新世纪福音战士", title_jp="新世紀エヴァンゲリオン", creator="Gainax / Khara",
        scores_cn=(72, 74, 76, 98), scores_au=(60, 62, 65, 92),
        scores_jp=(78, 80, 82, 99), scores_tw=(76, 78, 80, 96), scores_us=(62, 64, 66, 93),
        matrix=(92, 84, 84, 46), vel=3.0,
    ),
    _media(
        "anime-code-geass", "anime", "Code Geass", "2000s",
        ["code geass", "反叛的鲁路修", "コードギアス"],
        title_cn="反叛的鲁路修", title_jp="コードギアス", creator="Sunrise",
        scores_cn=(64, 66, 68, 95), scores_au=(58, 60, 62, 92),
        scores_jp=(60, 62, 64, 90), scores_tw=(64, 66, 68, 92), scores_us=(60, 62, 64, 93),
        matrix=(90, 76, 83, 44), vel=3.0,
    ),

    # ===================== GAMES (游戏榜) =====================
    _media(
        "game-blue-archive", "game", "Blue Archive", "2020s",
        ["blue archive", "蔚蓝档案", "ブルーアーカイブ"],
        title_cn="蔚蓝档案", title_jp="ブルーアーカイブ", creator="Nexon Games / Yostar",
        scores_cn=(82, 84, 86, 88), scores_au=(72, 74, 76, 82),
        scores_jp=(86, 88, 89, 91), scores_tw=(86, 88, 89, 90), scores_us=(74, 76, 78, 84),
        matrix=(86, 88, 76, 78), vel=14.0,
    ),
    _media(
        "game-touhou", "game", "Touhou Project", "2000s",
        ["touhou", "东方project", "東方project"],
        title_cn="东方Project", title_jp="東方Project", creator="ZUN / Team Shanghai Alice",
        scores_cn=(78, 80, 82, 97), scores_au=(74, 76, 78, 93),
        scores_jp=(80, 82, 84, 97), scores_tw=(80, 82, 84, 95), scores_us=(76, 78, 80, 94),
        matrix=(95, 86, 80, 56), vel=5.0,
    ),
    _media(
        "game-umamusume", "game", "Uma Musume: Pretty Derby", "2020s",
        ["uma musume", "赛马娘", "ウマ娘", "哈基米", "hachimi"],
        title_cn="赛马娘 (哈基米二创)", title_jp="ウマ娘 プリティーダービー", creator="Cygames",
        scores_cn=(90, 92, 91, 88), scores_au=(42, 44, 46, 40),
        scores_jp=(84, 86, 88, 92), scores_tw=(82, 84, 85, 84), scores_us=(40, 42, 44, 38),
        matrix=(82, 90, 78, 84), vel=20.0,
    ),
    _media(
        "game-persona5", "game", "Persona 5", "2010s",
        ["persona 5", "女神异闻录5", "ペルソナ5"],
        title_cn="女神异闻录5", title_jp="ペルソナ5", creator="Atlus",
        scores_cn=(68, 70, 72, 90), scores_au=(80, 82, 84, 94),
        scores_jp=(76, 78, 80, 92), scores_tw=(74, 76, 78, 90), scores_us=(84, 86, 88, 96),
        matrix=(90, 86, 84, 58), vel=6.0,
    ),
    _media(
        "game-proseka", "game", "Project SEKAI", "2020s",
        ["project sekai", "proseka", "世界计划", "プロセカ"],
        title_cn="世界计划 (PJSK)", title_jp="プロジェクトセカイ", creator="SEGA / Colorful Palette",
        scores_cn=(80, 82, 84, 86), scores_au=(74, 76, 78, 82),
        scores_jp=(88, 90, 91, 92), scores_tw=(84, 86, 88, 88), scores_us=(76, 78, 80, 84),
        matrix=(88, 84, 86, 80), vel=15.0,
    ),
    _media(
        "game-gakumas", "game", "Gakuen Idolmaster", "2024-2026",
        ["gakuen idolmaster", "初星学園", "学園アイドルマスター", "学マス", "hatsuboshi"],
        title_cn="学园偶像大师", title_jp="学園アイドルマスター", creator="Bandai Namco",
        scores_cn=(78, 80, 78, 70), scores_au=(44, 46, 44, 40),
        scores_jp=(90, 92, 90, 80), scores_tw=(82, 84, 82, 72), scores_us=(42, 44, 42, 38),
        matrix=(80, 86, 74, 90), vel=28.0,
    ),
    _media(
        "game-undertale", "game", "Undertale", "2010s",
        ["undertale", "传说之下", "deltarune"],
        title_cn="传说之下 (Undertale)", title_jp="UNDERTALE", creator="Toby Fox",
        scores_cn=(68, 70, 72, 90), scores_au=(80, 82, 84, 94),
        scores_jp=(76, 78, 80, 90), scores_tw=(72, 74, 76, 88), scores_us=(85, 87, 89, 96),
        matrix=(92, 84, 86, 56), vel=4.0,
    ),
]


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+", "-", text.lower()).strip("-")
    return cleaned[:42] or "entity"


class EntityResolver:
    """Fuzzy-matches raw YouTube/Bilibili/API titles onto clean canonical songs, anime, and games."""

    def __init__(self, anchors: Optional[List[Dict]] = None) -> None:
        self.anchors = anchors if anchors is not None else ANCHOR_CATALOG
        self._song_aliases: List[Tuple[str, str]] = []
        self._media_aliases: List[Tuple[str, str]] = []
        self._anchor_by_id: Dict[str, Dict] = {}

        for entry in self.anchors:
            eid = entry["entity_id"]
            self._anchor_by_id[eid] = entry
            keys = set(entry.get("aliases") or [])
            keys.update(
                [
                    entry.get("canonical_title", ""),
                    entry.get("title_cn", ""),
                    entry.get("title_jp", ""),
                ]
            )
            target = self._song_aliases if entry["item_type"] == "song" else self._media_aliases
            for key in keys:
                if key and len(normalize_for_fuzzy(key)) >= 2:
                    target.append((key, eid))

        self._song_aliases.sort(key=lambda pair: len(normalize_for_fuzzy(pair[0])), reverse=True)
        self._media_aliases.sort(key=lambda pair: len(normalize_for_fuzzy(pair[0])), reverse=True)

    def build_entities_from_signals(
        self,
        signals: List[PlatformSignal],
        include_seed_anchors: bool = True,
    ) -> Tuple[Dict[str, CanonicalEntity], Dict[str, List[PlatformSignal]]]:
        """Resolve all signals using fuzzy matching and pure song title extraction."""
        entities: Dict[str, CanonicalEntity] = {}
        grouped_signals: Dict[str, List[PlatformSignal]] = {}

        if include_seed_anchors:
            for anchor in self.anchors:
                eid = anchor["entity_id"]
                entities[eid] = self._entity_from_anchor(anchor)
                grouped_signals[eid] = []

        # Dynamic registries so fuzzy matching deduplicates newly discovered live songs/anime too
        dyn_song_aliases: List[Tuple[str, str]] = []
        dyn_anime_aliases: List[Tuple[str, str]] = []

        def _ensure_anchor(eid: str) -> None:
            if eid not in entities:
                entities[eid] = self._entity_from_anchor(self._anchor_by_id[eid])
                grouped_signals[eid] = []

        def _register_dynamic_song(sig: PlatformSignal, pure_title: str) -> Optional[str]:
            if sig.source_id not in DYNAMIC_SONG_SPAWN_SOURCES:
                return None
            if sig.extra.get("allow_dynamic_spawn") is False:
                return None
            clean_art = clean_artist_name(sig.artist_hint)
            cat = classify_music_category(
                pure_title,
                artist=clean_art,
                anime=sig.anime_hint,
                genres=sig.extra.get("genres") or (),
                from_animethemes=(sig.source_id == "animethemes"),
            )
            if not cat:
                return None
            sub_cat = _FILTER_TO_SUBCAT.get(cat, "jrock")

            # Fuzzy deduplicate against already-created dynamic songs
            existing = fuzzy_match_best(
                sig.entity_hint,
                pure_title,
                [],
                dyn_song_aliases,
                threshold=0.84,
            )
            if existing:
                return existing

            eid = f"dyn-song-{_slugify(pure_title)}"
            if eid not in entities:
                entities[eid] = CanonicalEntity(
                    entity_id=eid,
                    item_type="song",
                    sub_category=sub_cat,
                    canonical_title=pure_title,
                    title_jp=sig.extra.get("title_native") or "",
                    tie_in_title=sig.anime_hint or ("Vocaloid Original" if sub_cat == "vocaloid" else "Standalone"),
                    artist=clean_art,
                    era=str(sig.extra.get("year") or sig.extra.get("season_year") or "2025-2026"),
                    tags=[sub_cat, sig.source_id],
                    aliases=[pure_title],
                )
                grouped_signals[eid] = []
                dyn_song_aliases.append((pure_title, eid))
            return eid

        def _register_dynamic_anime(sig: PlatformSignal) -> Optional[str]:
            if sig.source_id not in DYNAMIC_ANIME_SPAWN_SOURCES:
                return None
            title = (sig.entity_hint or "").strip()
            if not title or len(title) > 56 or is_chatter_or_noise_title(title):
                return None
            existing = fuzzy_match_best(
                title,
                title,
                [sig.extra.get("title_romaji", ""), sig.extra.get("name_cn", "")],
                dyn_anime_aliases,
                threshold=0.84,
            )
            if existing:
                return existing

            eid = f"dyn-anime-{_slugify(title)}"
            if eid not in entities:
                entities[eid] = CanonicalEntity(
                    entity_id=eid,
                    item_type="anime",
                    sub_category="anime",
                    canonical_title=title,
                    title_cn=sig.extra.get("name_cn") or "",
                    title_jp=sig.extra.get("name_jp") or sig.extra.get("title_native") or "",
                    tie_in_title=title,
                    era=str(sig.extra.get("season_year") or "2025-2026"),
                    tags=["anime", sig.source_id],
                    aliases=[x for x in (title, sig.extra.get("name_cn", ""), sig.extra.get("title_romaji", "")) if x],
                )
                grouped_signals[eid] = []
                for alias in entities[eid].aliases:
                    if alias:
                        dyn_anime_aliases.append((alias, eid))
            return eid

        # Pass 1: AnimeThemes OP/ED songs first so live show signals can resolve cleanly
        ordered = sorted(signals, key=lambda s: 0 if s.source_id == "animethemes" else 1)

        for sig in ordered:
            genres = sig.extra.get("genres") or ()
            if is_chinese_song_related(sig.entity_hint, sig.artist_hint, sig.anime_hint, genres):
                continue
            if is_western_or_kpop_mainstream(sig.entity_hint, sig.artist_hint, sig.anime_hint, genres):
                continue

            # --- Route Anime / Game franchise signals (AniList, Bangumi, Bilibili Bangumi) ---
            is_media_source = sig.source_id in ("anilist", "bangumi") or bool(sig.extra.get("bangumi_rank"))
            if is_media_source:
                media_eid = fuzzy_match_best(
                    sig.entity_hint,
                    sig.entity_hint,
                    [sig.extra.get("name_cn", ""), sig.extra.get("name_jp", ""), sig.extra.get("title_romaji", "")],
                    self._media_aliases + dyn_anime_aliases,
                    threshold=0.82,
                )
                if media_eid:
                    if media_eid in self._anchor_by_id:
                        _ensure_anchor(media_eid)
                    self._enrich_external_ids(entities[media_eid], sig)
                    grouped_signals[media_eid].append(sig)
                else:
                    new_aid = _register_dynamic_anime(sig)
                    if new_aid:
                        self._enrich_external_ids(entities[new_aid], sig)
                        grouped_signals[new_aid].append(sig)
                continue

            # --- Route Song / Music / Video signals (YouTube, Apple Music, Bilibili, NetEase, AnimeThemes, Reddit) ---
            if is_non_acg_idol_or_tour_noise(sig.entity_hint, sig.artist_hint):
                continue

            pure_title = (
                sig.entity_hint.strip()
                if sig.source_id == "animethemes"
                else extract_clean_song_title(sig.entity_hint, sig.artist_hint)
            )

            # 1. Fuzzy match against canonical songs (anchors + live AnimeThemes/discovered songs)
            song_eid = fuzzy_match_best(
                sig.entity_hint,
                pure_title,
                [],
                self._song_aliases + dyn_song_aliases,
                threshold=0.80,
            )
            if song_eid:
                if song_eid in self._anchor_by_id:
                    _ensure_anchor(song_eid)
                self._enrich_external_ids(entities[song_eid], sig)
                grouped_signals[song_eid].append(sig)
                continue

            # 2. Check if signal talks about a canonical Anime or Game franchise (e.g. Reddit/Bilibili meme)
            media_eid = fuzzy_match_best(
                sig.entity_hint,
                pure_title,
                [sig.anime_hint],
                self._media_aliases,
                threshold=0.84,
            )
            if media_eid:
                _ensure_anchor(media_eid)
                self._enrich_external_ids(entities[media_eid], sig)
                grouped_signals[media_eid].append(sig)
                continue

            # 3. Only spawn a brand-new song if we successfully extracted a clean pure song name!
            if pure_title:
                new_sid = _register_dynamic_song(sig, pure_title)
                if new_sid:
                    self._enrich_external_ids(entities[new_sid], sig)
                    grouped_signals[new_sid].append(sig)

        return entities, grouped_signals

    def _entity_from_anchor(self, anchor: Dict) -> CanonicalEntity:
        return CanonicalEntity(
            entity_id=anchor["entity_id"],
            item_type=anchor["item_type"],
            sub_category=anchor["sub_category"],
            canonical_title=anchor["canonical_title"],
            title_cn=anchor.get("title_cn", ""),
            title_jp=anchor.get("title_jp", ""),
            tie_in_title=anchor.get("tie_in_title", ""),
            tie_in_title_cn=anchor.get("tie_in_title_cn", ""),
            artist=anchor.get("artist", ""),
            era=anchor.get("era", ""),
            tags=list(anchor.get("tags") or []),
            aliases=list(anchor.get("aliases") or []),
            benchmark_role=anchor.get("benchmark_role", ""),
        )

    def _enrich_external_ids(self, entity: CanonicalEntity, sig: PlatformSignal) -> None:
        for id_key in ("anilist_id", "bangumi_id", "mal_id", "netease_id", "animethemes_anime_id"):
            if sig.extra.get(id_key) and id_key not in entity.external_ids:
                entity.external_ids[id_key] = sig.extra[id_key]
        if sig.url and len(entity.sample_links) < 4:
            existing_urls = {l["url"] for l in entity.sample_links}
            if sig.url not in existing_urls:
                entity.sample_links.append({"source": sig.source_id, "url": sig.url})
