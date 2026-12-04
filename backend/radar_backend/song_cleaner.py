"""Extract pure song names from noisy YouTube/Bilibili titles and fuzzy-match canonical songs."""

from __future__ import annotations

import difflib
import re
from typing import Dict, Iterable, List, Optional, Tuple

# Quoted title patterns commonly used on YouTube & Bilibili: 「Song」, 『Song』, ｢Song｣, 《Song》, "Song"
_QUOTED_SONG_PATTERNS = [
    re.compile(r"[「『｢]([^「」『』｢｣]{1,48})[」』｣]"),
    re.compile(r"《([^《》]{1,42})》"),
    re.compile(r'"([^"]{2,42})"'),
]

# Non-song tour/live/idol-show indicators that should be rejected if no clean song title survives
_NON_SONG_VIDEO_RE = re.compile(
    r"(?:\b(?:live\s+tour|tour\s+20\d\d|budokan|special\s+live|digest|teaser|trailer|behind\s+the\s+scenes|"
    r"making\s+of|interview|medley|mashup|megamix|1\s*hour|10\s*hours|slowed|reverb|nightcore|"
    r"karaoke|piano\s+tutorial|guitar\s+lesson|drum\s+cover\s+lesson|full\s+set|vs\.?)\b|"
    r"日本武道館|武道馆|ライブツアー|より$|ダイジェスト|ティザー|予告|メイキング|インタビュー|"
    r"串烧|合集|盘点|吐槽|解说|杂谈|教学|教程|翻唱合集|鬼畜全明星)",
    re.I,
)

# Japanese non-ACG idol boyband/girlgroup channels & rap-battle noise
_NON_ACG_IDOL_NOISE_RE = re.compile(
    r"(?:ジュニアchannel|なにわ男子|aぇ!\s*group|timelesz|タイムレス|sixtones|snowman|snow\s+man|"
    r"乃木坂46|櫻坂46|日向坂46|akb48|m!lk|=love|ebidan|neo\s+genesis|ミメイ|filix王|桑田佳祐)",
    re.I,
)

# Noise prefixes/suffixes stripped from YouTube/Bilibili video titles
_STRIP_BRACKETS_RE = re.compile(
    r"[\(\[（【][^)\]）】]*(?:official|music\s*video|lyric\s*video|audio|mv|pv|ver\.?|version|"
    r"remaster|feat\.?|ft\.?|cover|live|tv\s*size|full|short|youtube|first\s*take|from\s+|"
    r"翻唱|完整|高音质|官方|中字|歌词|字幕|高清|纯享|原版|动画|主题曲|片头曲|片尾曲|插曲)[^)\]）】]*[\)\]）】]",
    re.I,
)
_STRIP_TRAIL_RE = re.compile(
    r"(?:\s*(?:/|\||｜)\s*(?:the\s+first\s+take|official.*|music\s*video.*|mv.*|cover.*|.*cover.*|.*にじさんじ.*|.*ホロライブ.*|.*ver\.?.*))$",
    re.I,
)
_STRIP_WORDS_RE = re.compile(
    r"\b(?:official\s+music\s+video|official\s+video|music\s+video|lyric\s+video|official\s+audio|"
    r"special\s+live\s+performance\s+video|live\s+performance\s+video|acoustic\s+cover|mv|pv)\b",
    re.I,
)
_STRIP_FEAT_RE = re.compile(r"\s+(?:feat\.?|ft\.?|with)\s+.*$", re.I)
_TOPIC_SUFFIX_RE = re.compile(r"\s*-\s*Topic$", re.I)
_LEADING_MV_RE = re.compile(r"^(?:【[^】]{1,18}】|\[[^\]]{1,18}\]|mv\s+|pv\s+)+", re.I)


def normalize_for_fuzzy(text: str) -> str:
    """Normalize multilingual text for fuzzy comparison (lowercase, strip punctuation/spaces)."""
    if not text:
        return ""
    s = text.lower()
    # Strip parenthetical notes like (Code Geass) or (feat. Miku)
    s = re.sub(r"[\(\[（【][^)\]）】]*[\)\]）】]", "", s)
    s = re.sub(r"[\s\-_!?:;.,'\"`~～・…/\\|｜&＆+＋「」『』｢｣《》]+", "", s)
    return s.strip()


def clean_artist_name(artist: str) -> str:
    if not artist:
        return ""
    s = _TOPIC_SUFFIX_RE.sub("", artist).strip()
    s = re.sub(r"\s*(?:official\s+youtube\s+channel|official\s+channel|official)$", "", s, flags=re.I).strip()
    s = re.sub(r"【[^】]*】", "", s).strip()
    return s


def is_non_acg_idol_or_tour_noise(title: str, artist: str = "") -> bool:
    combined = f"{title} {artist}"
    if _NON_ACG_IDOL_NOISE_RE.search(combined):
        return True
    if _NON_SONG_VIDEO_RE.search(title):
        # Allow if a clean quoted song title exists inside (e.g. 'ONE OK ROCK - "Fever" Special Live')
        for pat in _QUOTED_SONG_PATTERNS:
            m = pat.search(title)
            if m and 2 <= len(m.group(1).strip()) <= 36 and not _NON_SONG_VIDEO_RE.search(m.group(1)):
                return False
        return True
    return False


def extract_clean_song_title(raw_title: str, artist: str = "") -> Optional[str]:
    """Extract ONLY the pure song name from a YouTube/Bilibili/Apple Music title.

    Examples:
      'YOASOBI「KILLA」Official Music Video' -> 'KILLA'
      'Mrs. GREEN APPLE「プロジェクト4」Official Music Video' -> 'プロジェクト4'
      'ゴダイゴ - 銀河鉄道999 / THE FIRST TAKE' -> '銀河鉄道999'
      'DECO*27 - ジェスチャ feat. 初音ミク' -> 'ジェスチャ'
      'アンノウン・マザーグース - wowaka / 町田ちま(Cover)' -> 'アンノウン・マザーグース'
      'MV めいちゃん × nqrse 「ゴーストタウン」' -> 'ゴーストタウン'
    """
    t = (raw_title or "").strip()
    if not t:
        return None
    if is_non_acg_idol_or_tour_noise(t, artist):
        return None

    # 1. Strongest signal on JP/CN YouTube & Bilibili: explicit quoted song name 「...」 / 『...』 / "..."
    for pat in _QUOTED_SONG_PATTERNS:
        matches = [m.group(1).strip() for m in pat.finditer(t)]
        for cand in matches:
            if not cand or len(cand) < 1 or len(cand) > 42:
                continue
            if _NON_SONG_VIDEO_RE.search(cand) or _STRIP_WORDS_RE.fullmatch(cand):
                continue
            cand = _STRIP_FEAT_RE.sub("", cand).strip()
            if cand:
                return cand

    # 2. Clean brackets, trailing '/ THE FIRST TAKE' or '/ Cover', and MV/PV words
    s = _LEADING_MV_RE.sub("", t).strip()
    s = _STRIP_TRAIL_RE.sub("", s).strip()
    s = _STRIP_BRACKETS_RE.sub("", s).strip()
    s = _STRIP_WORDS_RE.sub("", s).strip()

    # If pipe/slash remains, keep the left segment (usually 'Artist - Song' or 'Song - Artist')
    for sep in (" / ", " | ", " ｜ "):
        if sep in s:
            s = s.split(sep, 1)[0].strip()

    # 3. Handle 'Artist - Song' vs 'Song - Artist'
    clean_art = clean_artist_name(artist)
    if " - " in s:
        left, right = [p.strip() for p in s.split(" - ", 1)]
        n_art = normalize_for_fuzzy(clean_art)
        n_left = normalize_for_fuzzy(left)
        n_right = normalize_for_fuzzy(right)
        if n_art and (n_art in n_left or n_left in n_art):
            s = right
        elif n_art and (n_art in n_right or n_right in n_art):
            s = left
        elif len(left) <= 22 and len(right) >= 2:
            # Standard 'Artist - Song' format (e.g. 'DECO*27 - ジェスチャ', 'ゴダイゴ - 銀河鉄道999')
            # Unless right looks like a well-known producer name after a song title (e.g. 'アンノウン・マザーグース - wowaka')
            if right.lower() in {"wowaka", "deco*27", "kanaria", "inabakumori", "ryo", "ayase", "yoasobi", "ado", "vaundy"}:
                s = left
            else:
                s = right
        else:
            s = left

    # 4. Strip trailing feat./ft. & leftover punctuation
    s = _STRIP_FEAT_RE.sub("", s).strip()
    s = re.sub(r"[\s\-–—|/｜:：]+$", "", s).strip()
    s = re.sub(r"^[\s\-–—|/｜:：]+", "", s).strip()

    # Final cleanliness gate: reject leftover sentences / clickbait / overly long non-song strings
    if not s or len(s) < 2 or len(s) > 46:
        return None
    if _NON_SONG_VIDEO_RE.search(s):
        return None
    if s.count(" ") >= 7:
        return None
    return s


def fuzzy_similarity(a: str, b: str) -> float:
    """Compute fuzzy match similarity in [0, 1] between two song/anime titles."""
    na = normalize_for_fuzzy(a)
    nb = normalize_for_fuzzy(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    # Strong containment boost when a canonical song name sits cleanly inside a longer video title
    shorter, longer = (na, nb) if len(na) <= len(nb) else (nb, na)
    if len(shorter) >= 4 and shorter in longer:
        return max(0.88, len(shorter) / len(longer))
    if len(shorter) >= 2 and shorter in longer and not shorter.isascii():
        # CJK/Japanese song names like '春日影', '勇者', '怪物', '晴る', '鳥の詩' are compact (2-3 chars)
        return 0.90
    return difflib.SequenceMatcher(None, na, nb).ratio()


def fuzzy_match_best(
    raw_title: str,
    extracted_title: Optional[str],
    extra_hints: Iterable[str],
    candidate_aliases: List[Tuple[str, str]],
    threshold: float = 0.80,
) -> Optional[str]:
    """Return the best matching entity_id from `(alias, entity_id)` pairs using fuzzy matching.

    Checks both the cleaned extracted song title (high precision) and the raw video title
    (containment match for song names embedded inside YouTube/Bilibili titles).
    """
    probes = [p for p in [extracted_title, raw_title, *extra_hints] if p]
    if not probes:
        return None

    best_id: Optional[str] = None
    best_score = 0.0

    for alias, eid in candidate_aliases:
        n_alias = normalize_for_fuzzy(alias)
        if len(n_alias) < 2:
            continue
        # Require >= 4 chars for ASCII aliases to prevent short-word false matches (e.g. 'air' in 'fairy')
        if n_alias.isascii() and len(n_alias) < 4:
            continue

        # 1. High-precision fuzzy ratio against extracted pure song title
        if extracted_title:
            sim = fuzzy_similarity(extracted_title, alias)
            if sim > best_score:
                best_score = sim
                best_id = eid

        # 2. Substring / fuzzy scan inside raw title + extra hints (for song names embedded in video titles)
        for probe in probes:
            n_probe = normalize_for_fuzzy(probe)
            if not n_probe:
                continue
            if n_alias in n_probe:
                score = 0.94 if n_alias == n_probe else (0.91 if not n_alias.isascii() or len(n_alias) >= 5 else 0.84)
                if score > best_score:
                    best_score = score
                    best_id = eid

    return best_id if best_score >= threshold else None
