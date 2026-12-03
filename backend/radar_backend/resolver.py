"""Cross-language entity resolver linking CN, JP, and EN titles across platforms."""

from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

from .filters import classify_music_category, is_chinese_song_related, is_western_or_kpop_mainstream
from .models import CanonicalEntity, PlatformSignal

# Only structured song sources may spawn brand-new music entities.
# Noisy video/forum/wiki sources (Bilibili, Reddit, Moegirl, AniList, Bangumi) ONLY score
# verified canonical songs and verified anime memes — never spawning raw video/post titles.
DYNAMIC_SONG_SPAWN_SOURCES = {"animethemes", "apple_music", "apple_music_cn", "youtube", "netease"}

# Curated bilingual anchor catalog mapping CN / JP / EN titles, OP/EDs, and viral memes.
# Used both to resolve cross-language signals onto canonical nodes AND to supply an explicit
# baseline snapshot before live API keys / cron syncs are enabled.
ANCHOR_CATALOG: List[Dict] = [
    # --- MUSIC (and Music↔Meme Crossovers) ---
    {
        "entity_id": "music-idol-yoasobi",
        "kind": "music",
        "canonical_title": "Idol",
        "title_cn": "偶像 (Idol)",
        "title_jp": "アイドル",
        "anime_title": "Oshi no Ko",
        "anime_title_cn": "我推的孩子",
        "artist": "YOASOBI",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["OP", "J-Pop", "Viral", "Universal"],
        "aliases": ["idol", "アイドル", "oshi no ko", "我推的孩子", "yoasobi idol", "星野爱"],
        "seed_cn": {"live": 76, "season": 84, "evergreen": 96},
        "seed_os": {
            "AU": {"live": 82, "season": 87, "evergreen": 95},
            "US": {"live": 79, "season": 85, "evergreen": 94},
            "JP": {"live": 86, "season": 91, "evergreen": 98},
            "TWHK": {"live": 85, "season": 90, "evergreen": 97},
        },
        "seed_platforms_cn": {"netease": 84, "bilibili_music": 81, "bangumi": 79, "apple_music_cn": 74},
        "seed_platforms_os": {
            "AU": {"youtube": 90, "anilist": 84, "apple_music": 78, "reddit": 71},
            "US": {"youtube": 88, "anilist": 84, "apple_music": 74, "reddit": 72},
            "JP": {"youtube": 94, "anilist": 84, "apple_music": 92, "reddit": 68},
            "TWHK": {"youtube": 92, "anilist": 84, "apple_music": 88, "reddit": 65},
        },
        "seed_vel": 14.0,
        "seed_lifecycle": "Evergreen Mega-Hit",
        "seed_spark": [35, 98, 95, 88, 82, 79, 81],
    },
    {
        "entity_id": "music-otonoke-dandadan",
        "kind": "music",
        "canonical_title": "Otonoke",
        "title_cn": "オトノケ (Otonoke)",
        "title_jp": "オトノケ",
        "anime_title": "DAN DA DAN",
        "anime_title_cn": "胆大党 / 超自然武装当哒当",
        "artist": "Creepy Nuts",
        "era": "2024-2026",
        "is_crossover": True,
        "tags": ["OP", "Hip-Hop Rock", "Seasonal Rocket"],
        "aliases": ["otonoke", "オトノケ", "dandadan", "dan da dan", "胆大党", "当哒当", "creepy nuts"],
        "seed_cn": {"live": 73, "season": 83, "evergreen": 72},
        "seed_os": {
            "AU": {"live": 91, "season": 94, "evergreen": 83},
            "US": {"live": 95, "season": 96, "evergreen": 86},
            "JP": {"live": 89, "season": 93, "evergreen": 81},
            "TWHK": {"live": 82, "season": 86, "evergreen": 76},
        },
        "seed_platforms_cn": {"netease": 76, "bilibili_music": 79, "bangumi": 74, "apple_music_cn": 64},
        "seed_platforms_os": {
            "AU": {"youtube": 95, "anilist": 93, "apple_music": 88, "reddit": 91},
            "US": {"youtube": 97, "anilist": 93, "apple_music": 91, "reddit": 96},
            "JP": {"youtube": 92, "anilist": 93, "apple_music": 90, "reddit": 82},
            "TWHK": {"youtube": 86, "anilist": 93, "apple_music": 81, "reddit": 74},
        },
        "seed_vel": 38.0,
        "seed_lifecycle": "Seasonal Rocket",
        "seed_spark": [12, 34, 68, 91, 96, 93, 91],
    },
    {
        "entity_id": "music-haruhikage-mygo",
        "kind": "music",
        "canonical_title": "Haruhikage",
        "title_cn": "春日影",
        "title_jp": "春日影",
        "anime_title": "BanG Dream! It's MyGO!!!!!",
        "anime_title_cn": "迷途之子!!!!! (MyGO!!!!!)",
        "artist": "MyGO!!!!!",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["Insert Song", "Band Anime", "CN Cult", "Meme Crossover"],
        "aliases": ["haruhikage", "春日影", "mygo", "迷途之子", "crychic"],
        "seed_cn": {"live": 95, "season": 96, "evergreen": 92},
        "seed_os": {
            "AU": {"live": 35, "season": 39, "evergreen": 34},
            "US": {"live": 22, "season": 25, "evergreen": 20},
            "JP": {"live": 64, "season": 68, "evergreen": 61},
            "TWHK": {"live": 89, "season": 91, "evergreen": 86},
        },
        "seed_platforms_cn": {"netease": 96, "bilibili_music": 98, "bangumi": 95, "apple_music_cn": 78},
        "seed_platforms_os": {
            "AU": {"youtube": 40, "anilist": 31, "apple_music": 34, "reddit": 22},
            "US": {"youtube": 24, "anilist": 31, "apple_music": 16, "reddit": 18},
            "JP": {"youtube": 68, "anilist": 31, "apple_music": 72, "reddit": 35},
            "TWHK": {"youtube": 92, "anilist": 31, "apple_music": 88, "reddit": 40},
        },
        "seed_vel": 29.0,
        "seed_lifecycle": "CN Cult Ecosystem",
        "seed_spark": [18, 52, 84, 93, 91, 96, 95],
    },
    {
        "entity_id": "music-avemujica-alterego",
        "kind": "music",
        "canonical_title": "Alter Ego / Ave Mujica",
        "title_cn": "颜 (Alter Ego) / Ave Mujica",
        "title_jp": "顔 / Ave Mujica",
        "anime_title": "BanG Dream! Ave Mujica",
        "anime_title_cn": "颂乐人偶 (Ave Mujica)",
        "artist": "Ave Mujica",
        "era": "2025-2026",
        "is_crossover": True,
        "tags": ["Symphonic Metal", "Band Anime", "CN Hot"],
        "aliases": ["ave mujica", "alter ego", "crucifix x", "颂乐人偶", "母鸡卡", "颜"],
        "seed_cn": {"live": 89, "season": 92, "evergreen": 78},
        "seed_os": {
            "AU": {"live": 38, "season": 42, "evergreen": 35},
            "US": {"live": 26, "season": 30, "evergreen": 24},
            "JP": {"live": 67, "season": 71, "evergreen": 60},
            "TWHK": {"live": 85, "season": 88, "evergreen": 76},
        },
        "seed_platforms_cn": {"netease": 91, "bilibili_music": 94, "bangumi": 88, "apple_music_cn": 71},
        "seed_platforms_os": {
            "AU": {"youtube": 44, "anilist": 36, "apple_music": 35, "reddit": 26},
            "US": {"youtube": 29, "anilist": 36, "apple_music": 18, "reddit": 22},
            "JP": {"youtube": 71, "anilist": 36, "apple_music": 74, "reddit": 35},
            "TWHK": {"youtube": 89, "anilist": 36, "apple_music": 84, "reddit": 42},
        },
        "seed_vel": 24.0,
        "seed_lifecycle": "CN Cult Ecosystem",
        "seed_spark": [20, 48, 86, 94, 88, 90, 89],
    },
    {
        "entity_id": "music-bocchi-constellation",
        "kind": "music",
        "canonical_title": "If I Could Be a Constellation",
        "title_cn": "若能化作星座 (孤独摇滚)",
        "title_jp": "星座になれたら",
        "anime_title": "Bocchi the Rock!",
        "anime_title_cn": "孤独摇滚！",
        "artist": "Kessoku Band",
        "era": "2020s",
        "is_crossover": False,
        "tags": ["Band Anime", "J-Rock", "Guitar Showcase"],
        "aliases": [
            "if i could be a constellation",
            "seiza ni naretara",
            "星座になれたら",
            "若能化作星座",
            "bocchi the rock",
            "孤独摇滚",
            "kessoku band",
            "seishun complex",
            "青春コンプレックス",
        ],
        "seed_cn": {"live": 84, "season": 88, "evergreen": 93},
        "seed_os": {
            "AU": {"live": 75, "season": 80, "evergreen": 87},
            "US": {"live": 72, "season": 77, "evergreen": 85},
            "JP": {"live": 86, "season": 90, "evergreen": 94},
            "TWHK": {"live": 89, "season": 91, "evergreen": 94},
        },
        "seed_platforms_cn": {"netease": 88, "bilibili_music": 90, "bangumi": 92, "apple_music_cn": 74},
        "seed_platforms_os": {
            "AU": {"youtube": 81, "anilist": 86, "apple_music": 72, "reddit": 74},
            "US": {"youtube": 78, "anilist": 86, "apple_music": 68, "reddit": 76},
            "JP": {"youtube": 90, "anilist": 86, "apple_music": 88, "reddit": 70},
            "TWHK": {"youtube": 92, "anilist": 86, "apple_music": 89, "reddit": 70},
        },
        "seed_vel": 11.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [22, 82, 95, 89, 86, 84, 84],
    },
    {
        "entity_id": "music-specialz-jjk",
        "kind": "music",
        "canonical_title": "SPECIALZ",
        "title_cn": "SPECIALZ (咒术回战)",
        "title_jp": "SPECIALZ",
        "anime_title": "Jujutsu Kaisen",
        "anime_title_cn": "咒术回战",
        "artist": "King Gnu",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["OP", "Shonen", "Overseas Anchor"],
        "aliases": ["specialz", "king gnu", "jujutsu kaisen", "咒术回战", "where our blue is", "青のすみか"],
        "seed_cn": {"live": 51, "season": 58, "evergreen": 74},
        "seed_os": {
            "AU": {"live": 84, "season": 88, "evergreen": 91},
            "US": {"live": 89, "season": 92, "evergreen": 93},
            "JP": {"live": 81, "season": 85, "evergreen": 89},
            "TWHK": {"live": 67, "season": 72, "evergreen": 79},
        },
        "seed_platforms_cn": {"netease": 62, "bilibili_music": 58, "bangumi": 51, "apple_music_cn": 55},
        "seed_platforms_os": {
            "AU": {"youtube": 90, "anilist": 85, "apple_music": 82, "reddit": 86},
            "US": {"youtube": 93, "anilist": 85, "apple_music": 88, "reddit": 91},
            "JP": {"youtube": 85, "anilist": 85, "apple_music": 84, "reddit": 76},
            "TWHK": {"youtube": 72, "anilist": 85, "apple_music": 66, "reddit": 60},
        },
        "seed_vel": 9.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [20, 91, 93, 86, 82, 80, 84],
    },
    {
        "entity_id": "music-frieren-yuusha",
        "kind": "music",
        "canonical_title": "Yuusha / Haru",
        "title_cn": "勇者 / 晴る (葬送的芙莉莲)",
        "title_jp": "勇者 / 晴る",
        "anime_title": "Frieren: Beyond Journey's End",
        "anime_title_cn": "葬送的芙莉莲",
        "artist": "YOASOBI / Yorushika",
        "era": "2020s",
        "is_crossover": False,
        "tags": ["OP", "Fantasy", "High Rating", "Universal"],
        "aliases": ["yuusha", "勇者", "晴る", "haru", "frieren", "葬送的芙莉莲", "芙莉莲", "yorushika"],
        "seed_cn": {"live": 82, "season": 86, "evergreen": 90},
        "seed_os": {
            "AU": {"live": 84, "season": 88, "evergreen": 92},
            "US": {"live": 86, "season": 90, "evergreen": 93},
            "JP": {"live": 87, "season": 90, "evergreen": 92},
            "TWHK": {"live": 86, "season": 89, "evergreen": 91},
        },
        "seed_platforms_cn": {"netease": 84, "bilibili_music": 82, "bangumi": 94, "apple_music_cn": 76},
        "seed_platforms_os": {
            "AU": {"youtube": 85, "anilist": 96, "apple_music": 79, "reddit": 88},
            "US": {"youtube": 87, "anilist": 96, "apple_music": 80, "reddit": 91},
            "JP": {"youtube": 89, "anilist": 96, "apple_music": 89, "reddit": 80},
            "TWHK": {"youtube": 88, "anilist": 96, "apple_music": 86, "reddit": 78},
        },
        "seed_vel": 17.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [30, 74, 88, 91, 86, 84, 86],
    },
    {
        "entity_id": "music-kickback-csm",
        "kind": "music",
        "canonical_title": "KICK BACK",
        "title_cn": "KICK BACK (电锯人)",
        "title_jp": "KICK BACK",
        "anime_title": "Chainsaw Man",
        "anime_title_cn": "链锯人 / 电锯人",
        "artist": "Kenshi Yonezu",
        "era": "2020s",
        "is_crossover": False,
        "tags": ["OP", "High-Energy Rock", "Universal"],
        "aliases": ["kick back", "kenshi yonezu", "米津玄师", "chainsaw man", "电锯人", "链锯人"],
        "seed_cn": {"live": 74, "season": 78, "evergreen": 89},
        "seed_os": {
            "AU": {"live": 80, "season": 84, "evergreen": 92},
            "US": {"live": 84, "season": 87, "evergreen": 94},
            "JP": {"live": 82, "season": 86, "evergreen": 93},
            "TWHK": {"live": 79, "season": 83, "evergreen": 90},
        },
        "seed_platforms_cn": {"netease": 81, "bilibili_music": 76, "bangumi": 72, "apple_music_cn": 71},
        "seed_platforms_os": {
            "AU": {"youtube": 86, "anilist": 84, "apple_music": 79, "reddit": 82},
            "US": {"youtube": 90, "anilist": 84, "apple_music": 82, "reddit": 87},
            "JP": {"youtube": 88, "anilist": 84, "apple_music": 86, "reddit": 76},
            "TWHK": {"youtube": 83, "anilist": 84, "apple_music": 80, "reddit": 72},
        },
        "seed_vel": 12.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [25, 95, 90, 84, 80, 79, 81],
    },
    {
        "entity_id": "music-bling-bang-mashle",
        "kind": "music",
        "canonical_title": "Bling-Bang-Bang-Born",
        "title_cn": "Bling-Bang-Bang-Born (物理魔法使马修)",
        "title_jp": "Bling-Bang-Bang-Born",
        "anime_title": "MASHLE",
        "anime_title_cn": "物理魔法使马修",
        "artist": "Creepy Nuts",
        "era": "2024-2026",
        "is_crossover": True,
        "tags": ["OP", "Dance Meme", "Viral"],
        "aliases": ["bling-bang-bang-born", "bling bang bang born", "mashle", "马修", "bbbb"],
        "seed_cn": {"live": 67, "season": 78, "evergreen": 79},
        "seed_os": {
            "AU": {"live": 76, "season": 84, "evergreen": 83},
            "US": {"live": 78, "season": 86, "evergreen": 85},
            "JP": {"live": 74, "season": 82, "evergreen": 84},
            "TWHK": {"live": 75, "season": 83, "evergreen": 82},
        },
        "seed_platforms_cn": {"netease": 72, "bilibili_music": 76, "bangumi": 58, "apple_music_cn": 66},
        "seed_platforms_os": {
            "AU": {"youtube": 85, "anilist": 74, "apple_music": 77, "reddit": 72},
            "US": {"youtube": 87, "anilist": 74, "apple_music": 80, "reddit": 74},
            "JP": {"youtube": 82, "anilist": 74, "apple_music": 79, "reddit": 66},
            "TWHK": {"youtube": 83, "anilist": 74, "apple_music": 78, "reddit": 65},
        },
        "seed_vel": -6.0,
        "seed_lifecycle": "Post-Peak Viral",
        "seed_spark": [10, 99, 96, 85, 76, 72, 69],
    },
    {
        "entity_id": "music-night-dancer-imase",
        "kind": "music",
        "canonical_title": "NIGHT DANCER",
        "title_cn": "NIGHT DANCER",
        "title_jp": "NIGHT DANCER",
        "anime_title": "J-Pop Viral (imase)",
        "anime_title_cn": "J-Pop 爆红曲",
        "artist": "imase",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["J-Pop", "TikTok/Shorts", "Groove"],
        "aliases": ["night dancer", "imase"],
        "seed_cn": {"live": 72, "season": 76, "evergreen": 84},
        "seed_os": {
            "AU": {"live": 71, "season": 75, "evergreen": 82},
            "US": {"live": 68, "season": 72, "evergreen": 79},
            "JP": {"live": 74, "season": 78, "evergreen": 85},
            "TWHK": {"live": 79, "season": 82, "evergreen": 87},
        },
        "seed_platforms_cn": {"netease": 80, "bilibili_music": 74, "bangumi": 45, "apple_music_cn": 76},
        "seed_platforms_os": {
            "AU": {"youtube": 78, "anilist": 50, "apple_music": 76, "reddit": 62},
            "US": {"youtube": 75, "anilist": 50, "apple_music": 71, "reddit": 60},
            "JP": {"youtube": 80, "anilist": 50, "apple_music": 81, "reddit": 60},
            "TWHK": {"youtube": 84, "anilist": 50, "apple_music": 83, "reddit": 62},
        },
        "seed_vel": 3.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [40, 92, 86, 80, 76, 74, 73],
    },
    {
        "entity_id": "music-colors-codegeass",
        "kind": "music",
        "canonical_title": "COLORS",
        "title_cn": "COLORS (反叛的鲁路修)",
        "title_jp": "COLORS",
        "anime_title": "Code Geass",
        "anime_title_cn": "反叛的鲁路修",
        "artist": "FLOW",
        "era": "2000s",
        "is_crossover": False,
        "tags": ["OP", "2000s Classic", "J-Rock"],
        "aliases": ["colors", "flow colors", "code geass", "反叛的鲁路修", "鲁路修", "コードギアス"],
        "seed_cn": {"live": 58, "season": 62, "evergreen": 89},
        "seed_os": {
            "AU": {"live": 54, "season": 58, "evergreen": 87},
            "US": {"live": 56, "season": 60, "evergreen": 89},
            "JP": {"live": 50, "season": 54, "evergreen": 83},
            "TWHK": {"live": 57, "season": 61, "evergreen": 86},
        },
        "seed_platforms_cn": {"netease": 68, "bilibili_music": 63, "bangumi": 86, "apple_music_cn": 52},
        "seed_platforms_os": {
            "AU": {"youtube": 66, "anilist": 83, "apple_music": 46, "reddit": 58},
            "US": {"youtube": 68, "anilist": 83, "apple_music": 48, "reddit": 61},
            "JP": {"youtube": 58, "anilist": 83, "apple_music": 45, "reddit": 52},
            "TWHK": {"youtube": 65, "anilist": 83, "apple_music": 52, "reddit": 54},
        },
        "seed_vel": 4.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [84, 83, 81, 80, 82, 81, 82],
    },
    {
        "entity_id": "music-tamashii-eva",
        "kind": "music",
        "canonical_title": "Tamashii no Refrain",
        "title_cn": "魂之轮回 (EVA)",
        "title_jp": "魂のルフラン",
        "anime_title": "Neon Genesis Evangelion",
        "anime_title_cn": "新世纪福音战士",
        "artist": "Yoko Takahashi",
        "era": "1990s",
        "is_crossover": False,
        "tags": ["1990s Classic", "Millennium", "Sing-Along"],
        "aliases": ["tamashii no refrain", "魂のルフラン", "魂之轮回", "evangelion", "新世纪福音战士", "eva"],
        "seed_cn": {"live": 62, "season": 65, "evergreen": 91},
        "seed_os": {
            "AU": {"live": 45, "season": 49, "evergreen": 79},
            "US": {"live": 43, "season": 47, "evergreen": 77},
            "JP": {"live": 72, "season": 75, "evergreen": 95},
            "TWHK": {"live": 69, "season": 72, "evergreen": 90},
        },
        "seed_platforms_cn": {"netease": 73, "bilibili_music": 68, "bangumi": 89, "apple_music_cn": 56},
        "seed_platforms_os": {
            "AU": {"youtube": 52, "anilist": 73, "apple_music": 42, "reddit": 46},
            "US": {"youtube": 50, "anilist": 73, "apple_music": 40, "reddit": 45},
            "JP": {"youtube": 76, "anilist": 73, "apple_music": 78, "reddit": 60},
            "TWHK": {"youtube": 74, "anilist": 73, "apple_music": 72, "reddit": 55},
        },
        "seed_vel": 2.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [88, 86, 85, 85, 86, 84, 85],
    },
    {
        "entity_id": "music-tori-no-uta-air",
        "kind": "music",
        "canonical_title": "Tori no Uta",
        "title_cn": "鸟之诗 (AIR)",
        "title_jp": "鳥の詩",
        "anime_title": "AIR",
        "anime_title_cn": "AIR (国歌)",
        "artist": "Lia",
        "era": "2000s",
        "is_crossover": False,
        "tags": ["2000s Classic", "Key", "CN Otaku Anthem"],
        "aliases": ["tori no uta", "鳥の詩", "鸟之诗", "lia", "air op"],
        "seed_cn": {"live": 66, "season": 69, "evergreen": 93},
        "seed_os": {
            "AU": {"live": 31, "season": 34, "evergreen": 58},
            "US": {"live": 29, "season": 32, "evergreen": 56},
            "JP": {"live": 63, "season": 66, "evergreen": 91},
            "TWHK": {"live": 72, "season": 75, "evergreen": 92},
        },
        "seed_platforms_cn": {"netease": 78, "bilibili_music": 74, "bangumi": 90, "apple_music_cn": 48},
        "seed_platforms_os": {
            "AU": {"youtube": 36, "anilist": 52, "apple_music": 24, "reddit": 28},
            "US": {"youtube": 34, "anilist": 52, "apple_music": 22, "reddit": 26},
            "JP": {"youtube": 69, "anilist": 52, "apple_music": 64, "reddit": 46},
            "TWHK": {"youtube": 76, "anilist": 52, "apple_music": 70, "reddit": 50},
        },
        "seed_vel": 1.0,
        "seed_lifecycle": "CN/JP Veteran Classic",
        "seed_spark": [85, 84, 83, 82, 83, 82, 82],
    },
    {
        "entity_id": "music-renai-circulation",
        "kind": "music",
        "canonical_title": "Renai Circulation",
        "title_cn": "恋爱循环",
        "title_jp": "恋愛サーキュレーション",
        "anime_title": "Bakemonogatari",
        "anime_title_cn": "化物语",
        "artist": "Kana Hanazawa",
        "era": "2010s",
        "is_crossover": True,
        "tags": ["OP", "Meme Classic", "Universal"],
        "aliases": ["renai circulation", "恋爱循环", "恋愛サーキュレーション", "恋爱サーキュレーション", "bakemonogatari", "化物语"],
        "seed_cn": {"live": 68, "season": 72, "evergreen": 95},
        "seed_os": {
            "AU": {"live": 64, "season": 68, "evergreen": 93},
            "US": {"live": 66, "season": 70, "evergreen": 94},
            "JP": {"live": 65, "season": 69, "evergreen": 92},
            "TWHK": {"live": 71, "season": 74, "evergreen": 95},
        },
        "seed_platforms_cn": {"netease": 79, "bilibili_music": 82, "bangumi": 88, "apple_music_cn": 62},
        "seed_platforms_os": {
            "AU": {"youtube": 76, "anilist": 84, "apple_music": 58, "reddit": 70},
            "US": {"youtube": 78, "anilist": 84, "apple_music": 60, "reddit": 72},
            "JP": {"youtube": 74, "anilist": 84, "apple_music": 62, "reddit": 64},
            "TWHK": {"youtube": 80, "anilist": 84, "apple_music": 68, "reddit": 66},
        },
        "seed_vel": 3.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [90, 89, 88, 87, 88, 87, 88],
    },
    {
        "entity_id": "music-lagtrain-vocaloid",
        "kind": "music",
        "canonical_title": "Lagtrain",
        "title_cn": "稻叶昙 - 滞后列车 (Lagtrain)",
        "title_jp": "ラグトレイン",
        "anime_title": "Vocaloid",
        "anime_title_cn": "Vocaloid / 术力口",
        "artist": "inabakumori",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["Vocaloid", "Animation Meme", "Universal"],
        "aliases": ["lagtrain", "ラグトレイン", "inabakumori", "稻叶昙", "滞后列车"],
        "seed_cn": {"live": 71, "season": 74, "evergreen": 86},
        "seed_os": {
            "AU": {"live": 68, "season": 72, "evergreen": 85},
            "US": {"live": 71, "season": 74, "evergreen": 86},
            "JP": {"live": 75, "season": 78, "evergreen": 88},
            "TWHK": {"live": 74, "season": 77, "evergreen": 87},
        },
        "seed_platforms_cn": {"netease": 78, "bilibili_music": 84, "bangumi": 60, "apple_music_cn": 62},
        "seed_platforms_os": {
            "AU": {"youtube": 82, "anilist": 55, "apple_music": 64, "reddit": 68},
            "US": {"youtube": 85, "anilist": 55, "apple_music": 66, "reddit": 71},
            "JP": {"youtube": 86, "anilist": 55, "apple_music": 72, "reddit": 66},
            "TWHK": {"youtube": 84, "anilist": 55, "apple_music": 70, "reddit": 64},
        },
        "seed_vel": 6.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [45, 76, 84, 82, 78, 76, 77],
    },
    {
        "entity_id": "music-mesmerizer-vocaloid",
        "kind": "music",
        "canonical_title": "Mesmerizer",
        "title_cn": "催眠者 (Mesmerizer)",
        "title_jp": "メズマライザー",
        "anime_title": "Vocaloid",
        "anime_title_cn": "Vocaloid / 术力口",
        "artist": "32ki (feat. Miku & Teto)",
        "era": "2024-2026",
        "is_crossover": True,
        "tags": ["Vocaloid", "High-BPM", "Meme Crossover"],
        "aliases": ["mesmerizer", "メズマライザー", "32ki", "催眠者", "miku teto"],
        "seed_cn": {"live": 83, "season": 87, "evergreen": 82},
        "seed_os": {
            "AU": {"live": 81, "season": 85, "evergreen": 80},
            "US": {"live": 85, "season": 88, "evergreen": 83},
            "JP": {"live": 88, "season": 91, "evergreen": 86},
            "TWHK": {"live": 86, "season": 89, "evergreen": 84},
        },
        "seed_platforms_cn": {"netease": 86, "bilibili_music": 91, "bangumi": 64, "apple_music_cn": 70},
        "seed_platforms_os": {
            "AU": {"youtube": 89, "anilist": 58, "apple_music": 74, "reddit": 79},
            "US": {"youtube": 92, "anilist": 58, "apple_music": 77, "reddit": 83},
            "JP": {"youtube": 94, "anilist": 58, "apple_music": 86, "reddit": 76},
            "TWHK": {"youtube": 91, "anilist": 58, "apple_music": 82, "reddit": 74},
        },
        "seed_vel": 21.0,
        "seed_lifecycle": "Seasonal Rocket",
        "seed_spark": [15, 62, 92, 90, 86, 85, 86],
    },
    # --- MEME / 梗 RADAR ---
    {
        "entity_id": "meme-mygo-lifetime-band",
        "kind": "meme",
        "canonical_title": "Why Did You Play Haruhikage?! / 一辈子乐队",
        "title_cn": "你为什么要演奏春日影 / 一辈子乐队",
        "title_jp": "なんで春日影やったの！？",
        "anime_title": "BanG Dream! It's MyGO!!!!!",
        "anime_title_cn": "迷途之子!!!!!",
        "artist": "CN ACG / Bilibili 二创",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["鬼畜", "扭曲文学", "Moegirl 梗", "Band Meme"],
        "aliases": ["为什么要演奏春日影", "一辈子乐队", "重力场", "假药", "mygo meme", "soy", "长崎爽世"],
        "seed_cn": {"live": 97, "season": 98, "evergreen": 95},
        "seed_os": {
            "AU": {"live": 29, "season": 31, "evergreen": 25},
            "US": {"live": 18, "season": 20, "evergreen": 16},
            "JP": {"live": 60, "season": 65, "evergreen": 56},
            "TWHK": {"live": 93, "season": 95, "evergreen": 91},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 98, "moegirl": 96, "bangumi": 94, "netease": 92},
        "seed_platforms_os": {
            "AU": {"reddit": 20, "youtube": 34, "anilist": 28},
            "US": {"reddit": 15, "youtube": 21, "anilist": 28},
            "JP": {"reddit": 35, "youtube": 66, "anilist": 45},
            "TWHK": {"reddit": 48, "youtube": 92, "anilist": 60},
        },
        "seed_vel": 26.0,
        "seed_lifecycle": "CN Cult Ecosystem",
        "seed_spark": [15, 65, 95, 98, 95, 97, 97],
    },
    {
        "entity_id": "meme-shikanoko",
        "kind": "meme",
        "canonical_title": "Shikanoko Nokonoko Koshitantan",
        "title_cn": "鹿乃子乃子乃子虎视眈眈",
        "title_jp": "しかのこのこのここしたんたん",
        "anime_title": "My Deer Friend Nokotan",
        "anime_title_cn": "鹿乃子乃子乃子虎视眈眈",
        "artist": "Shika-bu",
        "era": "2024-2026",
        "is_crossover": True,
        "tags": ["Brainrot OP", "鬼畜", "Shorts", "Medley Gag"],
        "aliases": ["shikanoko", "nokotan", "鹿乃子", "しかのこ", "deer friend"],
        "seed_cn": {"live": 58, "season": 86, "evergreen": 60},
        "seed_os": {
            "AU": {"live": 62, "season": 91, "evergreen": 63},
            "US": {"live": 66, "season": 94, "evergreen": 65},
            "JP": {"live": 61, "season": 89, "evergreen": 62},
            "TWHK": {"live": 64, "season": 90, "evergreen": 63},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 68, "moegirl": 64, "bangumi": 52, "netease": 58},
        "seed_platforms_os": {
            "AU": {"reddit": 68, "youtube": 76, "anilist": 54},
            "US": {"reddit": 73, "youtube": 80, "anilist": 54},
            "JP": {"reddit": 60, "youtube": 72, "anilist": 54},
            "TWHK": {"reddit": 58, "youtube": 75, "anilist": 54},
        },
        "seed_vel": -19.0,
        "seed_lifecycle": "Viral Spike → Fast Decay",
        "seed_spark": [8, 99, 94, 72, 58, 52, 46],
    },
    {
        "entity_id": "meme-lobotomy-kaisen",
        "kind": "meme",
        "canonical_title": "Nah, I'd Win / Lobotomy Kaisen",
        "title_cn": "会赢的 / 2.5条悟",
        "title_jp": "勝つさ",
        "anime_title": "Jujutsu Kaisen",
        "anime_title_cn": "咒术回战",
        "artist": "Manga / Anime Community",
        "era": "2020s",
        "is_crossover": False,
        "tags": ["Cross-Border Meme", "Reddit", "Moegirl 梗"],
        "aliases": ["nah id win", "nah, i'd win", "会赢的", "lobotomy kaisen", "2.5条悟", "五条悟"],
        "seed_cn": {"live": 74, "season": 80, "evergreen": 88},
        "seed_os": {
            "AU": {"live": 86, "season": 90, "evergreen": 94},
            "US": {"live": 91, "season": 94, "evergreen": 96},
            "JP": {"live": 76, "season": 80, "evergreen": 85},
            "TWHK": {"live": 79, "season": 84, "evergreen": 89},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 81, "moegirl": 85, "bangumi": 66, "netease": 50},
        "seed_platforms_os": {
            "AU": {"reddit": 92, "youtube": 86, "anilist": 80},
            "US": {"reddit": 96, "youtube": 91, "anilist": 80},
            "JP": {"reddit": 74, "youtube": 80, "anilist": 80},
            "TWHK": {"reddit": 76, "youtube": 82, "anilist": 80},
        },
        "seed_vel": 7.0,
        "seed_lifecycle": "Hall-of-Fame Meme",
        "seed_spark": [14, 95, 96, 90, 86, 84, 85],
    },
    {
        "entity_id": "meme-frieren-smug",
        "kind": "meme",
        "canonical_title": "Frieren Smug / Aura KYS / Low-Angle",
        "title_cn": "芙莉莲屑表情 / 阿乌拉自尽吧",
        "title_jp": "アウラ、自害しろ",
        "anime_title": "Frieren: Beyond Journey's End",
        "anime_title_cn": "葬送的芙莉莲",
        "artist": "Cross-Border Formats",
        "era": "2020s",
        "is_crossover": False,
        "tags": ["Template Meme", "Universal", "High Longevity"],
        "aliases": ["frieren meme", "aura", "阿乌拉", "芙莉莲", "zoltraak", "mimic"],
        "seed_cn": {"live": 79, "season": 83, "evergreen": 85},
        "seed_os": {
            "AU": {"live": 85, "season": 87, "evergreen": 89},
            "US": {"live": 88, "season": 90, "evergreen": 91},
            "JP": {"live": 82, "season": 84, "evergreen": 86},
            "TWHK": {"live": 81, "season": 84, "evergreen": 86},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 77, "moegirl": 82, "bangumi": 88, "netease": 62},
        "seed_platforms_os": {
            "AU": {"reddit": 90, "youtube": 83, "anilist": 94},
            "US": {"reddit": 93, "youtube": 86, "anilist": 94},
            "JP": {"reddit": 78, "youtube": 85, "anilist": 94},
            "TWHK": {"reddit": 78, "youtube": 84, "anilist": 94},
        },
        "seed_vel": 18.0,
        "seed_lifecycle": "Steady Evergreen Format",
        "seed_spark": [22, 66, 79, 83, 81, 84, 86],
    },
    {
        "entity_id": "meme-jojo-tbc",
        "kind": "meme",
        "canonical_title": "To Be Continued / Giorno Piano",
        "title_cn": "未完待续 (Roundabout) / 乔鲁诺处刑曲",
        "title_jp": "処刑用BGM / To Be Continued",
        "anime_title": "JoJo's Bizarre Adventure",
        "anime_title_cn": "JOJO的奇妙冒险",
        "artist": "Yes / Yugo Kanno",
        "era": "2010s",
        "is_crossover": True,
        "tags": ["Audio Meme", "Instant Riff", "Immortal"],
        "aliases": ["to be continued", "roundabout", "giorno theme", "il vento d'oro", "jojo", "处刑曲"],
        "seed_cn": {"live": 70, "season": 74, "evergreen": 93},
        "seed_os": {
            "AU": {"live": 82, "season": 85, "evergreen": 95},
            "US": {"live": 85, "season": 88, "evergreen": 96},
            "JP": {"live": 74, "season": 78, "evergreen": 90},
            "TWHK": {"live": 76, "season": 80, "evergreen": 91},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 84, "moegirl": 88, "bangumi": 80, "netease": 76},
        "seed_platforms_os": {
            "AU": {"reddit": 88, "youtube": 91, "anilist": 84},
            "US": {"reddit": 90, "youtube": 93, "anilist": 84},
            "JP": {"reddit": 76, "youtube": 82, "anilist": 84},
            "TWHK": {"reddit": 78, "youtube": 84, "anilist": 84},
        },
        "seed_vel": 3.0,
        "seed_lifecycle": "Immortal Audio Meme",
        "seed_spark": [90, 91, 90, 89, 89, 88, 89],
    },
    {
        "entity_id": "meme-pururin",
        "kind": "meme",
        "canonical_title": "Purupuru Pururin",
        "title_cn": "ぷるぷるんシャルム (欢迎加入NHK)",
        "title_jp": "ぷるぷるんシャルム",
        "anime_title": "Welcome to the N.H.K.",
        "anime_title_cn": "欢迎加入NHK！",
        "artist": "Rina Satou",
        "era": "2000s",
        "is_crossover": True,
        "tags": ["Retro Audio Meme", "Deep Cut", "Otaku Laugh"],
        "aliases": ["purupuru pururin", "puru puru pururin", "pururin", "ぷるぷるんシャルム", "欢迎加入nhk"],
        "seed_cn": {"live": 47, "season": 51, "evergreen": 69},
        "seed_os": {
            "AU": {"live": 36, "season": 40, "evergreen": 58},
            "US": {"live": 42, "season": 46, "evergreen": 64},
            "JP": {"live": 44, "season": 48, "evergreen": 66},
            "TWHK": {"live": 46, "season": 50, "evergreen": 65},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 56, "moegirl": 64, "bangumi": 72, "netease": 54},
        "seed_platforms_os": {
            "AU": {"reddit": 38, "youtube": 44, "anilist": 55},
            "US": {"reddit": 44, "youtube": 48, "anilist": 55},
            "JP": {"reddit": 42, "youtube": 48, "anilist": 55},
            "TWHK": {"reddit": 45, "youtube": 50, "anilist": 55},
        },
        "seed_vel": 5.0,
        "seed_lifecycle": "Deep-Cut Cult Meme",
        "seed_spark": [62, 60, 58, 59, 61, 60, 62],
    },
    # --- ADDITIONAL CATEGORIZED ANIME, VOCALOID, GAME-TIED, AND MEME ANCHORS ---
    {
        "entity_id": "music-gurenge-demonslayer",
        "kind": "music",
        "category": "anime",
        "canonical_title": "Gurenge",
        "title_cn": "红莲华 (鬼灭之刃)",
        "title_jp": "紅蓮華",
        "anime_title": "Demon Slayer",
        "anime_title_cn": "鬼灭之刃",
        "artist": "LiSA",
        "era": "2010s",
        "is_crossover": False,
        "tags": ["OP", "Anime", "Universal"],
        "aliases": ["gurenge", "紅蓮華", "红莲华", "demon slayer", "kimetsu no yaiba", "鬼灭之刃", "鬼滅の刃"],
        "seed_cn": {"live": 74, "season": 79, "evergreen": 95},
        "seed_os": {
            "AU": {"live": 78, "season": 82, "evergreen": 95},
            "US": {"live": 81, "season": 85, "evergreen": 96},
            "JP": {"live": 80, "season": 84, "evergreen": 97},
            "TWHK": {"live": 82, "season": 86, "evergreen": 96},
        },
        "seed_platforms_cn": {"netease": 80, "bilibili_music": 84, "bangumi": 78, "apple_music_cn": 70},
        "seed_platforms_os": {
            "AU": {"youtube": 84, "anilist": 82, "apple_music": 72, "reddit": 74},
            "US": {"youtube": 87, "anilist": 82, "apple_music": 75, "reddit": 78},
            "JP": {"youtube": 86, "anilist": 82, "apple_music": 84, "reddit": 70},
            "TWHK": {"youtube": 88, "anilist": 82, "apple_music": 82, "reddit": 68},
        },
        "seed_vel": 8.0,
        "seed_lifecycle": "Evergreen Mega-Hit",
        "seed_spark": [82, 86, 84, 80, 79, 77, 78],
    },
    {
        "entity_id": "music-mixed-nuts-spyxfamily",
        "kind": "music",
        "category": "anime",
        "canonical_title": "Mixed Nuts",
        "title_cn": "Mixed Nuts (间谍过家家)",
        "title_jp": "ミックスナッツ",
        "anime_title": "SPY x FAMILY",
        "anime_title_cn": "间谍过家家",
        "artist": "Official HIGE DANDism",
        "era": "2020s",
        "is_crossover": False,
        "tags": ["OP", "Anime", "Jazz Rock"],
        "aliases": ["mixed nuts", "ミックスナッツ", "spy x family", "spyxfamily", "间谍过家家", "間諜家家酒"],
        "seed_cn": {"live": 72, "season": 78, "evergreen": 88},
        "seed_os": {
            "AU": {"live": 73, "season": 78, "evergreen": 87},
            "US": {"live": 74, "season": 79, "evergreen": 88},
            "JP": {"live": 81, "season": 85, "evergreen": 92},
            "TWHK": {"live": 80, "season": 84, "evergreen": 90},
        },
        "seed_platforms_cn": {"netease": 76, "bilibili_music": 80, "bangumi": 77, "apple_music_cn": 68},
        "seed_platforms_os": {
            "AU": {"youtube": 78, "anilist": 81, "apple_music": 68, "reddit": 71},
            "US": {"youtube": 79, "anilist": 81, "apple_music": 69, "reddit": 73},
            "JP": {"youtube": 86, "anilist": 81, "apple_music": 84, "reddit": 68},
            "TWHK": {"youtube": 85, "anilist": 81, "apple_music": 81, "reddit": 66},
        },
        "seed_vel": 9.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [70, 84, 82, 78, 76, 74, 75],
    },
    {
        "entity_id": "music-catch-you-sakura",
        "kind": "music",
        "category": "anime",
        "canonical_title": "Catch You Catch Me",
        "title_cn": "Catch You Catch Me (魔卡少女樱)",
        "title_jp": "Catch You Catch Me",
        "anime_title": "Cardcaptor Sakura",
        "anime_title_cn": "百变小樱 / 魔卡少女樱",
        "artist": "Gumi",
        "era": "1990s",
        "is_crossover": False,
        "tags": ["OP", "1990s Classic", "Anime"],
        "aliases": ["catch you catch me", "cardcaptor sakura", "百变小樱", "魔卡少女樱", "カードキャプターさくら"],
        "seed_cn": {"live": 64, "season": 68, "evergreen": 90},
        "seed_os": {
            "AU": {"live": 48, "season": 52, "evergreen": 78},
            "US": {"live": 46, "season": 50, "evergreen": 77},
            "JP": {"live": 60, "season": 64, "evergreen": 86},
            "TWHK": {"live": 68, "season": 72, "evergreen": 91},
        },
        "seed_platforms_cn": {"netease": 70, "bilibili_music": 76, "bangumi": 84, "apple_music_cn": 50},
        "seed_platforms_os": {
            "AU": {"youtube": 52, "anilist": 72, "apple_music": 38, "reddit": 44},
            "US": {"youtube": 50, "anilist": 72, "apple_music": 36, "reddit": 42},
            "JP": {"youtube": 64, "anilist": 72, "apple_music": 58, "reddit": 48},
            "TWHK": {"youtube": 72, "anilist": 72, "apple_music": 66, "reddit": 52},
        },
        "seed_vel": 3.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [80, 79, 78, 77, 78, 77, 78],
    },
    {
        "entity_id": "music-memories-onepiece",
        "kind": "music",
        "category": "anime",
        "canonical_title": "Memories",
        "title_cn": "Memories (海贼王)",
        "title_jp": "memories",
        "anime_title": "One Piece",
        "anime_title_cn": "航海王 / 海贼王",
        "artist": "Maki Otsuki",
        "era": "1990s",
        "is_crossover": False,
        "tags": ["ED", "1990s Classic", "Anime"],
        "aliases": ["memories one piece", "one piece", "航海王", "海贼王", "ワンピース", "maki otsuki"],
        "seed_cn": {"live": 68, "season": 72, "evergreen": 90},
        "seed_os": {
            "AU": {"live": 66, "season": 70, "evergreen": 88},
            "US": {"live": 69, "season": 73, "evergreen": 89},
            "JP": {"live": 72, "season": 75, "evergreen": 92},
            "TWHK": {"live": 71, "season": 74, "evergreen": 90},
        },
        "seed_platforms_cn": {"netease": 72, "bilibili_music": 74, "bangumi": 86, "apple_music_cn": 58},
        "seed_platforms_os": {
            "AU": {"youtube": 72, "anilist": 84, "apple_music": 54, "reddit": 68},
            "US": {"youtube": 75, "anilist": 84, "apple_music": 56, "reddit": 71},
            "JP": {"youtube": 78, "anilist": 84, "apple_music": 70, "reddit": 62},
            "TWHK": {"youtube": 76, "anilist": 84, "apple_music": 68, "reddit": 60},
        },
        "seed_vel": 4.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [82, 81, 80, 81, 82, 80, 81],
    },
    {
        "entity_id": "music-tetoris-vocaloid",
        "kind": "music",
        "category": "vocaloid",
        "canonical_title": "Tetoris",
        "title_cn": "俄罗斯方块 (テトリス / 重音Teto)",
        "title_jp": "テトリス",
        "anime_title": "Vocaloid / SynthV",
        "anime_title_cn": "Vocaloid / 重音Teto",
        "artist": "Hiiragi Magnetite (feat. Kasane Teto)",
        "era": "2024-2026",
        "is_crossover": True,
        "tags": ["Vocaloid", "Kasane Teto", "High-BPM"],
        "aliases": ["tetoris", "テトリス", "hiiragi magnetite", "kasane teto", "重音teto", "重音テト"],
        "seed_cn": {"live": 81, "season": 85, "evergreen": 78},
        "seed_os": {
            "AU": {"live": 77, "season": 81, "evergreen": 74},
            "US": {"live": 80, "season": 84, "evergreen": 76},
            "JP": {"live": 88, "season": 91, "evergreen": 84},
            "TWHK": {"live": 84, "season": 87, "evergreen": 80},
        },
        "seed_platforms_cn": {"netease": 84, "bilibili_music": 89, "bangumi": 58, "apple_music_cn": 62},
        "seed_platforms_os": {
            "AU": {"youtube": 84, "anilist": 50, "apple_music": 68, "reddit": 72},
            "US": {"youtube": 87, "anilist": 50, "apple_music": 71, "reddit": 76},
            "JP": {"youtube": 93, "anilist": 50, "apple_music": 86, "reddit": 72},
            "TWHK": {"youtube": 89, "anilist": 50, "apple_music": 80, "reddit": 68},
        },
        "seed_vel": 24.0,
        "seed_lifecycle": "Seasonal Rocket",
        "seed_spark": [18, 52, 82, 88, 86, 84, 85],
    },
    {
        "entity_id": "music-world-is-mine-vocaloid",
        "kind": "music",
        "category": "vocaloid",
        "canonical_title": "World is Mine",
        "title_cn": "世界第一公主殿下 (World is Mine)",
        "title_jp": "ワールドイズマイン",
        "anime_title": "Vocaloid",
        "anime_title_cn": "Vocaloid / 初音未来",
        "artist": "ryo (supercell)",
        "era": "2000s",
        "is_crossover": False,
        "tags": ["Vocaloid", "Classic Anthem", "Miku"],
        "aliases": ["world is mine", "ワールドイズマイン", "世界第一公主殿下", "supercell", "hatsune miku"],
        "seed_cn": {"live": 64, "season": 68, "evergreen": 93},
        "seed_os": {
            "AU": {"live": 65, "season": 69, "evergreen": 92},
            "US": {"live": 67, "season": 71, "evergreen": 93},
            "JP": {"live": 68, "season": 72, "evergreen": 95},
            "TWHK": {"live": 69, "season": 73, "evergreen": 93},
        },
        "seed_platforms_cn": {"netease": 76, "bilibili_music": 78, "bangumi": 72, "apple_music_cn": 55},
        "seed_platforms_os": {
            "AU": {"youtube": 76, "anilist": 58, "apple_music": 54, "reddit": 64},
            "US": {"youtube": 78, "anilist": 58, "apple_music": 56, "reddit": 67},
            "JP": {"youtube": 80, "anilist": 58, "apple_music": 66, "reddit": 60},
            "TWHK": {"youtube": 79, "anilist": 58, "apple_music": 64, "reddit": 60},
        },
        "seed_vel": 2.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [86, 85, 84, 84, 85, 84, 84],
    },
    {
        "entity_id": "music-bad-apple-touhou",
        "kind": "music",
        "category": "game",
        "canonical_title": "Bad Apple!!",
        "title_cn": "Bad Apple!! (东方Project)",
        "title_jp": "Bad Apple!! feat. nomico",
        "anime_title": "Touhou Project",
        "anime_title_cn": "东方Project",
        "artist": "Alstroemeria Records / nomico",
        "era": "2000s",
        "is_crossover": True,
        "tags": ["Game-Tied", "Touhou", "Audio Meme", "Universal"],
        "aliases": ["bad apple", "touhou", "东方project", "東方project", "alstroemeria records", "nomico"],
        "seed_cn": {"live": 73, "season": 76, "evergreen": 95},
        "seed_os": {
            "AU": {"live": 74, "season": 77, "evergreen": 94},
            "US": {"live": 77, "season": 80, "evergreen": 95},
            "JP": {"live": 76, "season": 79, "evergreen": 96},
            "TWHK": {"live": 78, "season": 81, "evergreen": 95},
        },
        "seed_platforms_cn": {"netease": 82, "bilibili_music": 88, "bangumi": 80, "apple_music_cn": 58},
        "seed_platforms_os": {
            "AU": {"youtube": 86, "anilist": 60, "apple_music": 62, "reddit": 82},
            "US": {"youtube": 89, "anilist": 60, "apple_music": 64, "reddit": 85},
            "JP": {"youtube": 85, "anilist": 60, "apple_music": 70, "reddit": 76},
            "TWHK": {"youtube": 86, "anilist": 60, "apple_music": 68, "reddit": 76},
        },
        "seed_vel": 6.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [88, 87, 86, 88, 87, 86, 88],
    },
    {
        "entity_id": "music-unwelcome-school-ba",
        "kind": "music",
        "category": "game",
        "canonical_title": "Unwelcome School",
        "title_cn": "Unwelcome School (蔚蓝档案)",
        "title_jp": "Unwelcome School",
        "anime_title": "Blue Archive",
        "anime_title_cn": "蔚蓝档案 (Blue Archive)",
        "artist": "Mitsukiyo",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["Game-Tied", "Instrumental", "Meme BGM"],
        "aliases": ["unwelcome school", "blue archive", "蔚蓝档案", "ブルーアーカイブ", "mitsukiyo"],
        "seed_cn": {"live": 79, "season": 82, "evergreen": 86},
        "seed_os": {
            "AU": {"live": 70, "season": 74, "evergreen": 82},
            "US": {"live": 72, "season": 76, "evergreen": 84},
            "JP": {"live": 82, "season": 85, "evergreen": 89},
            "TWHK": {"live": 84, "season": 87, "evergreen": 88},
        },
        "seed_platforms_cn": {"netease": 84, "bilibili_music": 87, "bangumi": 74, "apple_music_cn": 60},
        "seed_platforms_os": {
            "AU": {"youtube": 79, "anilist": 56, "apple_music": 58, "reddit": 74},
            "US": {"youtube": 81, "anilist": 56, "apple_music": 60, "reddit": 77},
            "JP": {"youtube": 86, "anilist": 56, "apple_music": 76, "reddit": 72},
            "TWHK": {"youtube": 88, "anilist": 56, "apple_music": 78, "reddit": 70},
        },
        "seed_vel": 12.0,
        "seed_lifecycle": "Evergreen Modern Classic",
        "seed_spark": [58, 76, 82, 80, 79, 78, 80],
    },
    {
        "entity_id": "music-last-surprise-p5",
        "kind": "music",
        "category": "game",
        "canonical_title": "Last Surprise",
        "title_cn": "Last Surprise (女神异闻录5)",
        "title_jp": "Last Surprise",
        "anime_title": "Persona 5",
        "anime_title_cn": "女神异闻录5 (P5)",
        "artist": "Lyn / Shoji Meguro",
        "era": "2010s",
        "is_crossover": True,
        "tags": ["Game-Tied", "Acid Jazz", "Overseas Hit"],
        "aliases": ["last surprise", "persona 5", "女神异闻录5", "ペルソナ5", "never see it coming"],
        "seed_cn": {"live": 64, "season": 68, "evergreen": 86},
        "seed_os": {
            "AU": {"live": 78, "season": 81, "evergreen": 93},
            "US": {"live": 82, "season": 85, "evergreen": 95},
            "JP": {"live": 72, "season": 76, "evergreen": 90},
            "TWHK": {"live": 70, "season": 74, "evergreen": 88},
        },
        "seed_platforms_cn": {"netease": 74, "bilibili_music": 72, "bangumi": 80, "apple_music_cn": 52},
        "seed_platforms_os": {
            "AU": {"youtube": 85, "anilist": 68, "apple_music": 66, "reddit": 82},
            "US": {"youtube": 88, "anilist": 68, "apple_music": 70, "reddit": 86},
            "JP": {"youtube": 78, "anilist": 68, "apple_music": 72, "reddit": 70},
            "TWHK": {"youtube": 76, "anilist": 68, "apple_music": 68, "reddit": 68},
        },
        "seed_vel": 5.0,
        "seed_lifecycle": "Evergreen Classic",
        "seed_spark": [84, 83, 82, 81, 82, 82, 83],
    },
    {
        "entity_id": "music-megalovania-undertale",
        "kind": "music",
        "category": "game",
        "canonical_title": "MEGALOVANIA",
        "title_cn": "MEGALOVANIA (传说之下)",
        "title_jp": "MEGALOVANIA",
        "anime_title": "Undertale",
        "anime_title_cn": "传说之下 (Undertale)",
        "artist": "Toby Fox",
        "era": "2010s",
        "is_crossover": True,
        "tags": ["Game-Tied", "Rock Instrumental", "Audio Meme"],
        "aliases": ["megalovania", "undertale", "传说之下", "toby fox", "sans"],
        "seed_cn": {"live": 66, "season": 70, "evergreen": 88},
        "seed_os": {
            "AU": {"live": 79, "season": 82, "evergreen": 94},
            "US": {"live": 84, "season": 87, "evergreen": 96},
            "JP": {"live": 73, "season": 76, "evergreen": 89},
            "TWHK": {"live": 70, "season": 74, "evergreen": 88},
        },
        "seed_platforms_cn": {"netease": 76, "bilibili_music": 80, "bangumi": 68, "apple_music_cn": 52},
        "seed_platforms_os": {
            "AU": {"youtube": 87, "anilist": 50, "apple_music": 64, "reddit": 84},
            "US": {"youtube": 91, "anilist": 50, "apple_music": 68, "reddit": 88},
            "JP": {"youtube": 80, "anilist": 50, "apple_music": 66, "reddit": 70},
            "TWHK": {"youtube": 78, "anilist": 50, "apple_music": 62, "reddit": 68},
        },
        "seed_vel": 4.0,
        "seed_lifecycle": "Immortal Game Meme",
        "seed_spark": [86, 85, 84, 85, 84, 84, 85],
    },
    {
        "entity_id": "meme-hachimi-umamusume",
        "kind": "meme",
        "category": "meme",
        "canonical_title": "Hachimi / 哈基米 (Uma Musume)",
        "title_cn": "哈基米 / 赛马娘二创",
        "title_jp": "はちみー (ウマ娘)",
        "anime_title": "Uma Musume: Pretty Derby",
        "anime_title_cn": "赛马娘",
        "artist": "Game / Bilibili 鬼畜",
        "era": "2020s",
        "is_crossover": True,
        "tags": ["Game-Tied", "鬼畜", "CN Cult Meme"],
        "aliases": ["哈基米", "hachimi", "はちみー", "uma musume", "赛马娘", "ウマ娘", "umapyoi"],
        "seed_cn": {"live": 92, "season": 94, "evergreen": 88},
        "seed_os": {
            "AU": {"live": 24, "season": 28, "evergreen": 25},
            "US": {"live": 20, "season": 24, "evergreen": 22},
            "JP": {"live": 62, "season": 66, "evergreen": 72},
            "TWHK": {"live": 82, "season": 85, "evergreen": 80},
        },
        "seed_platforms_cn": {"bilibili_kichiku": 96, "moegirl": 90, "bangumi": 76, "netease": 82},
        "seed_platforms_os": {
            "AU": {"reddit": 18, "youtube": 28, "anilist": 30},
            "US": {"reddit": 16, "youtube": 24, "anilist": 30},
            "JP": {"reddit": 35, "youtube": 68, "anilist": 58},
            "TWHK": {"reddit": 40, "youtube": 84, "anilist": 55},
        },
        "seed_vel": 22.0,
        "seed_lifecycle": "CN Cult Ecosystem",
        "seed_spark": [35, 68, 86, 91, 90, 93, 92],
    },
]


def _norm(text: str) -> str:
    return re.sub(r"[\s\-_!?:;.,'\"()（）【】・…~～/\[\]]+", "", text.lower())


def _slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+", "-", text.lower()).strip("-")
    return cleaned[:48] or "entity"


class EntityResolver:
    """Resolves noisy multilingual signals into canonical bilingual anime music/meme entities."""

    def __init__(self, anchors: Optional[List[Dict]] = None) -> None:
        self.anchors = anchors if anchors is not None else ANCHOR_CATALOG
        self._alias_index: List[Tuple[str, Dict]] = []
        for entry in self.anchors:
            keys = set(entry.get("aliases") or [])
            keys.update(
                [
                    entry.get("canonical_title", ""),
                    entry.get("title_cn", ""),
                    entry.get("title_jp", ""),
                    entry.get("anime_title", ""),
                    entry.get("anime_title_cn", ""),
                ]
            )
            for key in keys:
                nk = _norm(key)
                if len(nk) >= 2:
                    self._alias_index.append((nk, entry))
        # Longest aliases first so specific songs match before generic anime titles
        self._alias_index.sort(key=lambda pair: len(pair[0]), reverse=True)

    def match_anchor(self, signal: PlatformSignal) -> Optional[Dict]:
        """Match a raw signal to a canonical anchor entry by domain and alias."""
        # For structured song-name sources (AnimeThemes), match by song title only so a new OP/ED
        # from the same artist or franchise spawns its own canonical song rather than merging into an older song.
        if signal.source_id == "animethemes":
            song_norm = _norm(signal.entity_hint)
            if not song_norm:
                return None
            for entry in self.anchors:
                if entry["kind"] != "music":
                    continue
                for title_field in (entry.get("canonical_title", ""), entry.get("title_cn", ""), entry.get("title_jp", "")):
                    nt = _norm(re.sub(r"\([^)]*\)|（[^）]*）", "", title_field))
                    if nt and len(nt) >= 3 and (song_norm == nt or (len(song_norm) >= 6 and song_norm in nt)):
                        return entry
            return None

        haystack = _norm(f"{signal.entity_hint} {signal.anime_hint} {signal.artist_hint}")
        if not haystack:
            return None

        best: Optional[Dict] = None
        for alias_norm, entry in self._alias_index:
            if alias_norm in haystack:
                if entry["kind"] == signal.domain:
                    return entry
                if best is None:
                    best = entry
        return best

    def build_entities_from_signals(
        self,
        signals: List[PlatformSignal],
        include_seed_anchors: bool = True,
    ) -> Tuple[Dict[str, CanonicalEntity], Dict[str, List[PlatformSignal]]]:
        """Group signals onto verified songs & memes, blocking C-Pop and noisy raw titles."""
        entities: Dict[str, CanonicalEntity] = {}
        grouped_signals: Dict[str, List[PlatformSignal]] = {}

        if include_seed_anchors:
            for anchor in self.anchors:
                eid = anchor["entity_id"]
                entities[eid] = self._entity_from_anchor(anchor)
                grouped_signals[eid] = []

        # Dynamic index for clean verified songs discovered from AnimeThemes / JP music charts
        dynamic_lookup: Dict[str, str] = {}
        dynamic_alias_map: List[Tuple[str, str]] = []

        def _register_dynamic_song(sig: PlatformSignal) -> Optional[str]:
            if sig.domain != "music":
                return None
            if sig.source_id not in DYNAMIC_SONG_SPAWN_SOURCES:
                return None
            if sig.extra.get("allow_dynamic_spawn") is False:
                return None
            if is_chinese_song_related(sig.entity_hint, sig.artist_hint, sig.anime_hint, sig.extra.get("genres") or ()):
                return None
            if is_western_or_kpop_mainstream(sig.entity_hint, sig.artist_hint, sig.anime_hint, sig.extra.get("genres") or ()):
                return None
            category = classify_music_category(
                sig.entity_hint,
                artist=sig.artist_hint,
                anime=sig.anime_hint,
                genres=sig.extra.get("genres") or (),
                from_animethemes=(sig.source_id == "animethemes"),
            )
            if not category:
                return None

            norm_song = _norm(sig.entity_hint)
            if len(norm_song) < 2:
                return None
            existing_eid = dynamic_lookup.get(norm_song)
            if existing_eid:
                return existing_eid

            eid = f"dyn-music-{_slugify(sig.entity_hint)}"
            dynamic_lookup[norm_song] = eid
            if eid not in entities:
                entities[eid] = CanonicalEntity(
                    entity_id=eid,
                    kind="music",
                    canonical_title=sig.entity_hint[:68],
                    category=category,
                    title_jp=sig.extra.get("title_native") or "",
                    anime_title=sig.anime_hint or "",
                    artist=sig.artist_hint or "",
                    era=str(sig.extra.get("year") or sig.extra.get("season_year") or "2025-2026"),
                    tags=[category, sig.source_id, "Verified Song"],
                    aliases=[x for x in (sig.entity_hint, sig.anime_hint) if x],
                )
                grouped_signals[eid] = []
                for alias in (sig.entity_hint, sig.anime_hint):
                    na = _norm(alias)
                    if len(na) >= 3:
                        dynamic_alias_map.append((na, eid))
                dynamic_alias_map.sort(key=lambda pair: len(pair[0]), reverse=True)
            return eid

        # Pass 1: Process AnimeThemes OP/ED songs first so subsequent Bilibili/AniList/Reddit signals
        # can resolve directly onto newly-aired anime songs!
        ordered_signals = sorted(signals, key=lambda s: 0 if s.source_id == "animethemes" else 1)

        for sig in ordered_signals:
            if is_chinese_song_related(sig.entity_hint, sig.artist_hint, sig.anime_hint, sig.extra.get("genres") or ()):
                continue
            if is_western_or_kpop_mainstream(sig.entity_hint, sig.artist_hint, sig.anime_hint, sig.extra.get("genres") or ()):
                continue

            anchor = self.match_anchor(sig)
            if anchor is not None:
                eid = anchor["entity_id"]
                if eid not in entities:
                    entities[eid] = self._entity_from_anchor(anchor)
                    grouped_signals[eid] = []
                if entities[eid].kind != sig.domain:
                    entities[eid].is_crossover = True
                self._enrich_external_ids(entities[eid], sig)
                grouped_signals[eid].append(sig)
                continue

            # Try matching against dynamically discovered verified JP songs (e.g. AnimeThemes OPs)
            haystack = _norm(f"{sig.entity_hint} {sig.anime_hint} {sig.artist_hint}")
            matched_dyn_eid = next((deid for alias, deid in dynamic_alias_map if alias in haystack), None)
            if matched_dyn_eid:
                self._enrich_external_ids(entities[matched_dyn_eid], sig)
                grouped_signals[matched_dyn_eid].append(sig)
                continue

            # Only clean, verified JP anime/J-Rock song sources may create a new entity row
            new_eid = _register_dynamic_song(sig)
            if new_eid:
                self._enrich_external_ids(entities[new_eid], sig)
                grouped_signals[new_eid].append(sig)

        return entities, grouped_signals

    def _entity_from_anchor(self, anchor: Dict) -> CanonicalEntity:
        cat = anchor.get("category")
        if not cat:
            if anchor["kind"] == "meme":
                cat = "meme"
            elif "Vocaloid" in (anchor.get("tags") or []):
                cat = "vocaloid"
            elif "Game-Tied" in (anchor.get("tags") or []):
                cat = "game"
            elif anchor["entity_id"] == "music-night-dancer-imase":
                cat = "jmusic"
            else:
                cat = "anime"
        return CanonicalEntity(
            entity_id=anchor["entity_id"],
            kind=anchor["kind"],
            canonical_title=anchor["canonical_title"],
            category=cat,
            title_cn=anchor.get("title_cn", ""),
            title_jp=anchor.get("title_jp", ""),
            anime_title=anchor.get("anime_title", ""),
            anime_title_cn=anchor.get("anime_title_cn", ""),
            artist=anchor.get("artist", ""),
            era=anchor.get("era", ""),
            tags=list(anchor.get("tags") or []),
            aliases=list(anchor.get("aliases") or []),
            is_crossover=bool(anchor.get("is_crossover", False)),
        )

    def _enrich_external_ids(self, entity: CanonicalEntity, sig: PlatformSignal) -> None:
        for id_key in ("anilist_id", "bangumi_id", "mal_id", "netease_id", "animethemes_anime_id"):
            if sig.extra.get(id_key) and id_key not in entity.external_ids:
                entity.external_ids[id_key] = sig.extra[id_key]
        if sig.url and len(entity.sample_links) < 4:
            existing_urls = {l["url"] for l in entity.sample_links}
            if sig.url not in existing_urls:
                entity.sample_links.append({"source": sig.source_id, "url": sig.url})
