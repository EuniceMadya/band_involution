"""Strict content filters to eliminate Chinese songs (C-Pop/Mandopop) and noisy non-song/non-meme video titles."""

from __future__ import annotations

import re
from typing import Iterable

# Japanese Hiragana + Katakana range (strong positive signal for Japanese tracks/anime)
_JP_KANA_RE = re.compile(r"[\u3040-\u309F\u30A0-\u30FF]")
# CJK Unified Ideographs (shared by Chinese and Japanese Kanji)
_CJK_RE = re.compile(r"[\u4E00-\u9FFF]")

# Word-boundary anime / J-music signals (fixes substring traps like 'op' in 'Pop' or 'ed' in 'Released')
_ANIME_MUSIC_WORD_RE = re.compile(
    r"(?:\b(?:anime|anisong|opening|ending|op\d?|ed\d?|ost|vocaloid|hatsune\s+miku|kasane\s+teto|"
    r"j-?pop|j-?rock|first\s+take|kessoku|bocchi|mygo|ave\s+mujica|bang\s+dream|"
    r"yoasobi|ado|lisa|creepy\s+nuts|kenshi\s+yonezu|yorushika|king\s+gnu|eve|imase|"
    r"mrs\.?\s*green\s+apple|official\s+hige\s+dandism|vaundy|aimer|kalafina|sawano|"
    r"flow|fripSide|radwimps|kanaria|inabakumori|deco\*?27|32ki|tuyu|zutto|zutomayo|"
    r"reona|milet|tatsuya\s+kitani|kessoku\s+band|ho-?kago\s+tea\s+time)\b|"
    r"アニメ|主題歌|ボカロ|初音ミク|結束バンド|米津玄师|米津玄師|泽野弘之|澤野弘之|花泽香菜|花澤香菜|术力口|日漫|番剧|新番)",
    re.I,
)

# Explicit Chinese-song / C-Pop / Chinese-donghua blocklist
_CHINESE_SONG_BLOCK_RE = re.compile(
    r"(?:\b(?:mandopop|cantopop|c-?pop|chinese\s+pop|guofeng|donghua|jay\s+chou|jj\s+lin|"
    r"g\.?e\.?m\.?|eason\s+chan|joker\s+xue|eric\s+chou|mayday|tfboys|xiao\s+zhan|wang\s+yibo|"
    r"zhou\s+shen|mao\s+buyi|xu\s+song|hua\s+chenyu|faye\s+wong|wu\s+bai)\b|"
    r"华语|国语|粤语|闽南语|国风|古风|国漫|国产动画|国创|中国风|中文版|中文翻唱|中文填词|填词翻唱|"
    r"抖音热歌|网络热歌|广场舞|伤感|情歌|说唱|民谣|春晚|电视剧|插曲|片尾曲.*国产|"
    r"周杰伦|林俊杰|邓紫棋|薛之谦|陈奕迅|周深|毛不易|凤凰传奇|许嵩|华晨宇|五月天|陶喆|王力宏|"
    r"李荣浩|汪苏泷|张杰|张学友|王菲|林宥嘉|告五人|草东|刀郎|张碧晨|单依纯|蔡徐坤|时代少年团|"
    r"黑神话|王者荣耀|和平精英|崩坏|绝区零)",
    re.I,
)

# Non-song / non-meme Bilibili, YouTube, and Reddit chatter noise (cannot spawn standalone entities)
_NOISE_TITLE_RE = re.compile(
    r"(?:盘点|吐槽|解说|杂谈|合集|串烧|测评|开箱|教程|教学|攻略|实况|直播|回放|切片|录屏|"
    r"配音|配乐赏析|乐评|反应|reaction|tier\s*list|episode\s+\d+|discussion\s+thread|"
    r"fan\s*art|cosplay|spoiler|unboxing|vlog|review|ranking\s+every|top\s+\d+|"
    r"为什么.*不|如何评价|震惊|离谱|笑死|爆笑|沙雕|人类迷惑|耗时\d+|全网最|一口气看完|"
    r"深度解析|剧情解析|幕后|采访|新闻|热搜|鬼畜全明星|鸡你太美|只因|科目三|华强|买瓜|杰哥|"
    r"模板:|分类:|user:|wikipedia:|help:|special:|talk:|file:|category:)",
    re.I,
)

# Explicitly non-Japanese foreign music genres to reject even if mixed script appears
_FOREIGN_NON_JP_GENRES = {
    "mandopop",
    "cantopop",
    "c-pop",
    "chinese",
    "chinese pop",
    "chinese rock",
    "chinese folk",
    "chinese hip-hop",
    "k-pop",
    "country",
    "latin",
}


def has_japanese_kana(text: str) -> bool:
    return bool(_JP_KANA_RE.search(text or ""))


def has_cjk(text: str) -> bool:
    return bool(_CJK_RE.search(text or ""))


def is_chinese_song_related(title: str, artist: str = "", extra_text: str = "", genres: Iterable[str] = ()) -> bool:
    """Return True if the track/signal appears to be a Chinese song, C-Pop, or Chinese donghua."""
    combined = f"{title} {artist} {extra_text}".strip()
    if not combined:
        return False

    genre_lowers = {g.lower().strip() for g in genres if g}
    if genre_lowers & {"mandopop", "cantopop", "c-pop", "chinese", "chinese pop", "chinese rock", "chinese folk", "chinese hip-hop"}:
        return True

    if _CHINESE_SONG_BLOCK_RE.search(combined):
        return True

    # Pure Hanzi title + pure Hanzi artist with NO Japanese kana and NO known anime/JP keyword -> C-Pop / Chinese song
    if has_cjk(title) and not has_japanese_kana(combined) and not _ANIME_MUSIC_WORD_RE.search(combined):
        if artist and has_cjk(artist) and not has_japanese_kana(artist):
            return True
    return False


def is_chatter_or_noise_title(title: str) -> bool:
    """Return True if a raw string looks like a commentary video, Reddit post, or wiki noise rather than a song/meme."""
    t = (title or "").strip()
    if not t or len(t) < 2:
        return True
    # Raw video essays & Reddit sentence titles are usually long or stuffed with brackets/questions
    if len(t) > 68:
        return True
    if _NOISE_TITLE_RE.search(t):
        return True
    # Titles starting with Bilibili clickbait brackets like 【吐槽】...
    if t.startswith(("【", "[")) and len(t) > 28:
        return True
    # Sentence-like punctuation rarely appears in clean song names
    if t.count("，") >= 2 or t.count("。") >= 1 or t.count("！") >= 2:
        return True
    return False


def is_verified_jp_anime_song(
    title: str,
    artist: str = "",
    anime: str = "",
    genres: Iterable[str] = (),
    from_animethemes: bool = False,
) -> bool:
    """Return True only for clean Japanese anime / Vocaloid / J-Rock song candidates."""
    if is_chinese_song_related(title, artist, anime, genres):
        return False
    if is_chatter_or_noise_title(title):
        return False
    if from_animethemes:
        return True

    genre_lowers = {g.lower().strip() for g in genres if g}
    if genre_lowers & {"anime", "j-pop", "j-rock", "kayokyoku", "enka"}:
        return True

    combined = f"{title} {artist} {anime}"
    if _ANIME_MUSIC_WORD_RE.search(combined):
        return True

    # Japanese kana in title or artist (strong indicator of JP song vs Chinese/Western pop)
    if has_japanese_kana(title) or has_japanese_kana(artist):
        if genre_lowers & _FOREIGN_NON_JP_GENRES:
            return False
        return True

    return False
