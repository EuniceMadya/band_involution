"""Reference artist recognition baseline (0-100) for Japanese ACG / J-Rock / Vocaloid / Game artists."""

from __future__ import annotations

from typing import Dict

# Curated baseline recognition scores across JP/CN/Overseas anime & J-Rock communities
ARTIST_FAME_INDEX: Dict[str, float] = {
    "yoasobi": 98.0,
    "kenshi yonezu": 97.0,
    "米津玄師": 97.0,
    "米津玄师": 97.0,
    "ado": 95.0,
    "mrs. green apple": 95.0,
    "lisa": 93.0,
    "official hige dandism": 92.0,
    "official髭男dism": 92.0,
    "creepy nuts": 91.0,
    "king gnu": 90.0,
    "one ok rock": 92.0,
    "radwimps": 91.0,
    "hikaru utada": 94.0,
    "宇多田ヒカル": 94.0,
    "fujii kaze": 91.0,
    "藤井 風": 91.0,
    "藤井風": 91.0,
    "vaundy": 90.0,
    "aimer": 89.0,
    "aimyon": 89.0,
    "あいみょん": 89.0,
    "yorushika": 88.0,
    "ヨルシカ": 88.0,
    "deco*27": 88.0,
    "eve": 87.0,
    "back number": 88.0,
    "hiroyuki sawano": 88.0,
    "sawano": 88.0,
    "ryo": 86.0,
    "supercell": 86.0,
    "imase": 84.0,
    "kessoku band": 84.0,
    "結束バンド": 84.0,
    "flow": 83.0,
    "kalafina": 83.0,
    "kana hanazawa": 85.0,
    "hanazawa kana": 85.0,
    "zutomayo": 84.0,
    "ずっと真夜中でいいのに": 84.0,
    "yoko takahashi": 82.0,
    "wowaka": 84.0,
    "kanaria": 82.0,
    "inabakumori": 80.0,
    "reona": 80.0,
    "milet": 82.0,
    "tatsuya kitani": 81.0,
    "mygo": 79.0,
    "ave mujica": 76.0,
    "toby fox": 86.0,
    "shoji meguro": 82.0,
    "lyn": 78.0,
    "lia": 76.0,
    "mitsukiyo": 74.0,
    "32ki": 72.0,
    "hiiragi magnetite": 72.0,
    "alstroemeria records": 76.0,
    "nomico": 72.0,
    "gumi": 72.0,
    "maki otsuki": 72.0,
    "μ's": 82.0,
    "ho-kago tea time": 82.0,
    "sakurakou k-onbu": 82.0,
    "tuyu": 78.0,
    "wands": 81.0,
    "spitz": 88.0,
    "スピッツ": 88.0,
    "godiego": 78.0,
    "ゴダイゴ": 78.0,
    "hatsuboshi": 72.0,
    "初星学園": 72.0,
}


def estimate_artist_fame(artist: str, live_chart_score: float = 0.0) -> float:
    """Estimate artist fame (0-100) from curated JP/ACG baseline + live chart presence."""
    low = (artist or "").lower().strip()
    best = 0.0
    if low:
        for key, score in ARTIST_FAME_INDEX.items():
            if key in low:
                best = max(best, score)
    if best > 0.0:
        # Small live boost if artist is currently charting high
        return round(min(100.0, best + max(0.0, (live_chart_score - 70.0) * 0.12)), 1)
    # Unknown/emerging artist: infer conservatively from live chart performance
    return round(min(82.0, max(42.0, 44.0 + live_chart_score * 0.35)), 1)
