"""Strict content filters and category classification (anime / vocaloid / game / jmusic).

Explicitly rejects Chinese songs (Simplified & Traditional C-Pop/Mandopop/Cantopop),
Western mainstream pop (Ed Sheeran, Mariah Carey, Taylor Swift, GTA VI pop, etc.),
K-Pop (BLACKPINK LISA, BTS, aespa, BIGBANG, etc.), and noisy Bilibili/Reddit chatter.
"""

from __future__ import annotations

import re
from typing import Iterable, Optional

_JP_KANA_RE = re.compile(r"[\u3040-\u309F\u30A0-\u30FF]")
_CJK_RE = re.compile(r"[\u4E00-\u9FFF]")

# --- Explicit Blocklists (Zero Tolerance for Non-ACG / Non-JP Mainstream Pop) ---

# Simplified + Traditional Chinese C-Pop / Mandopop / Cantopop / Chinese donghua
_CHINESE_SONG_BLOCK_RE = re.compile(
    r"(?:\b(?:mandopop|cantopop|c-?pop|chinese\s+pop|guofeng|donghua|jay\s+chou|jj\s+lin|"
    r"g\.?e\.?m\.?|eason\s+chan|joker\s+xue|eric\s+chou|mayday|tfboys|xiao\s+zhan|wang\s+yibo|"
    r"zhou\s+shen|mao\s+buyi|xu\s+song|hua\s+chenyu|faye\s+wong|wu\s+bai|a-?lin|stefanie\s+sun|"
    r"khalil\s+fong|fish\s+leong|david\s+tao)\b|"
    r"华语|華語|国语|國語|粤语|粵語|闽南语|閩南語|国风|國風|古风|古風|国漫|國漫|国产动画|國產動畫|国创|國創|"
    r"中国风|中國風|中文版|中文翻唱|中文填词|中文填詞|填词翻唱|填詞翻唱|抖音热歌|抖音熱歌|网络热歌|網絡熱歌|"
    r"广场舞|伤感|情歌|说唱|民谣|春晚|电视剧|電視劇|影集|電影《|电影《|"
    r"周杰伦|周杰倫|林俊杰|林俊傑|邓紫棋|鄧紫棋|薛之谦|薛之謙|陈奕迅|陳奕迅|周深|毛不易|凤凰传奇|鳳凰傳奇|"
    r"许嵩|許嵩|华晨宇|華晨宇|五月天|陶喆|王力宏|李荣浩|李榮浩|汪苏泷|汪蘇瀧|张杰|張傑|张学友|張學友|"
    r"王菲|林宥嘉|告五人|草东|草東|刀郎|张碧晨|單依純|单依纯|蔡徐坤|时代少年团|孫燕姿|孙燕姿|周興哲|周兴哲|"
    r"方大同|梁靜茹|梁静茹|宇宙人|王艷薇|馬也|光头强|甲亢哥|黑神话|王者荣耀|和平精英)",
    re.I,
)

# K-Pop & Western mainstream pop blocklist (prevents BLACKPINK LISA vs anime LiSA, Ed Sheeran, GTA VI pop, etc.)
_WESTERN_AND_KPOP_BLOCK_RE = re.compile(
    r"(?:\b(?:k-?pop|lalisa|lisaofficialvevo|blackpink|bigbang|bts|aespa|taeyeon|ateez|"
    r"newjeans|stray\s+kids|twice|le\s+sserafim|seventeen|jungkook|jimin|enhypen|hearts2hearts|"
    r"rescene|bestie|ive|itzy|txt|exo|nct|red\s+velvet|mamamoo|g-?dragon|rose\s+vevo|"
    r"ed\s+sheeran|taylor\s+swift|mariah\s+carey|dua\s+lipa|travis\s+scott|kanye\s+west|"
    r"the\s+weeknd|harry\s+styles|olivia\s+rodrigo|olivia\s+dean|tate\s+mcrae|sabrina\s+carpenter|"
    r"billie\s+eilish|ariana\s+grande|bruno\s+mars|drake|sza|tame\s+impala|tove\s+lo|"
    r"sam\s+fender|jamie\s+miller|ella\s+langley|alex\s+warren|creed|post\s+malone|bad\s+bunny|"
    r"justin\s+bieber|beyonce|rihanna|adele|coldplay|imagine\s+dragons|maroon\s+5|katy\s+perry|"
    r"lady\s+gaga|shawn\s+mendes|charlie\s+puth|dhanda\s+nyoliwala|cheema\s+y|jordan\s+sandhu|"
    r"gtavi|gta\s+vi|gta\s+6|grand\s+theft\s+auto)\b|"
    r"防彈少年團|防弹少年团|金泰妍|太妍)",
    re.I,
)

# Non-song / non-meme Bilibili, YouTube, and Reddit chatter noise
_NOISE_TITLE_RE = re.compile(
    r"(?:盘点|盤點|吐槽|解说|解說|杂谈|雜談|合集|串烧|串燒|测评|測評|开箱|開箱|教程|教学|教學|攻略|实况|實況|"
    r"直播|回放|切片|录屏|錄屏|配音|配乐赏析|乐评|反应|reaction|tier\s*list|episode\s+\d+|"
    r"discussion\s+thread|fan\s*art|cosplay|spoiler|unboxing|vlog|review|ranking\s+every|top\s+\d+|"
    r"为什么.*不|如何评价|震惊|震驚|离谱|離譜|笑死|爆笑|沙雕|人类迷惑|耗时\d+|全网最|一口气看完|"
    r"深度解析|剧情解析|幕后|采访|新闻|热搜|鬼畜全明星|鸡你太美|只因|科目三|华强|买瓜|杰哥|中美往事|"
    r"模板:|分类:|分類:|user:|wikipedia:|help:|special:|talk:|file:|category:)",
    re.I,
)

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
    "christian",
    "gospel",
    "holiday",
    "christmas",
    "r&b/soul",
    "hip-hop/rap",
    "punjabi",
    "bollywood",
    "indian",
    "regional mexicano",
    "afrobeats",
    "reggaeton",
}

# --- Positive Category Classifiers ---

_VOCALOID_RE = re.compile(
    r"(?:\b(?:vocaloid|hatsune\s+miku|kasane\s+teto|kagamine\s+rin|kagamine\s+len|megurine\s+luka|"
    r"kafu|vflower|synthesizer\s+v|utaite|inabakumori|kanaria|deco\*?27|32ki|satsuki|pinocchiop|wowaka|"
    r"doriko|ryo\s*\(?supercell\)?|kairiki\s+bear|syudou|ayase|sasakure|maretu|kikuo|harumaki|"
    r"yoshida\s+yasei|hallo\s+cel|jamiep|jamie\s+paige|jon-?yakitory|siinamota|iyowa|neru|kz|"
    r"mesmerizer|lagtrain|world\s+is\s+mine|senbonzakura|tetoris|monitoring|rabbit\s+hole|override|"
    r"konton\s+boogie|young\s+girl\s+a|rolling\s+girl|ghost\s+rule|hibana|kyu-?kurarin|birdbrain|"
    r"teto\s+the\s+31st|god-?ish|aishite|romeo\s+and\s+cinderella)\b|"
    r"ボカロ|初音ミク|重音テト|鏡音リン|鏡音レン|术力口|稲葉曇|稻叶昙|メズマライザー|ラグトレイン|"
    r"千本桜|神っぽいな|テトリス|モニタリング|ワールドイズマイン|オーバーライド|ラビットホール|"
    r"混沌ブギ|少女A|ローリンガール|ゴーストルール|ヒバナ|きゅうくらりん|ジェスチャ)",
    re.I,
)

_GAME_TIED_RE = re.compile(
    r"(?:\b(?:touhou|bad\s+apple|night\s+of\s+nights|persona\s*[345]|last\s+surprise|life\s+will\s+change|"
    r"it'?s\s+going\s+down\s+now|beneath\s+the\s+mask|river\s+in\s+the\s+desert|"
    r"nier:?automata|weight\s+of\s+the\s+world|song\s+of\s+the\s+ancients|blue\s+archive|unwelcome\s+school|"
    r"constant\s+moderato|uma\s+musume|umapyoi|project\s+sekai|proseka|prsk|gunjou\s+sanka|"
    r"undertale|megalovania|hopes\s+and\s+dreams|final\s+fantasy|one-?winged\s+angel|to\s+zanarkand|"
    r"devil\s+may\s+cry|bury\s+the\s+light|devil\s+trigger|guilty\s+gear|smell\s+of\s+the\s+game|"
    r"town\s+inside\s+me|kingdom\s+hearts|simple\s+and\s+clean|zelda|pokemon|pokémon|splatoon|"
    r"monster\s+hunter|proof\s+of\s+a\s+hero|sonic\s+frontiers|undefeatable|"
    r"clair\s+obscur|expedition\s+33|lorien\s+testard|lumiere|lumière|une\s+vie|"
    r"hollow\s+knight|silksong|christopher\s+larkin|mantis\s+lords|celeste|deltarune|"
    r"limbus\s+company|mili|through\s+patches\s+of\s+violet|arcaea|phigros|maimai|freedom\s+dive|"
    r"hoyoverse|hoyo-?mix|honkai|star\s+rail|wildfire|hope\s+is\s+the\s+thing\s+with\s+feathers|"
    r"white\s+night|genshin\s+impact|polumnia\s+omnia|rex\s+incognito|zenless\s+zone\s+zero|zzz|"
    r"burning\s+desires|come\s+alive|arknights|monster\s+siren|operation\s+pyrite|speed\s+of\s+light|"
    r"wuthering\s+waves|saving\s+light|azur\s+lane|fate/grand\s+order|fgo|bandori|bang\s+dream|"
    r"idolmaster|imas|hatsuboshi|fighting\s+my\s+way|fire\s+bird)\b|"
    r"東方|东方|ブルーアーカイブ|蔚蓝档案|ウマ娘|赛马娘|プロセカ|世界计划|ペルソナ|ニーア|ファイナルファンタジー|"
    r"初星学園|学園アイドルマスター|学マス|哈基米|音游|节奏游戏|星穹铁道|原神|绝区零|明日方舟|鸣潮|边狱巴士|33号远征队|空洞骑士|丝之歌)",
    re.I,
)

# Note: LiSA is matched case-sensitively separately to avoid matching BLACKPINK's 'LISA'
_ANIME_RE = re.compile(
    r"(?:\b(?:anime|anisong|opening\s+theme|ending\s+theme|op\d?|ed\d?|ost|kessoku\s+band|bocchi|"
    r"mygo|ave\s+mujica|kalafina|hiroyuki\s+sawano|sawano|kohta\s+yamamoto|yoko\s+takahashi|"
    r"kana\s+hanazawa|hanazawa\s+kana|ho-?kago\s+tea\s+time|sakurakou|μ's|aqours|claris|fripside|"
    r"egoi?st|supercell|reona|aimer|radwimps|flow|l'arc-?en-?ciel|asian\s+kung-?fu\s+generation|"
    r"kana-?boon|man\s+with\s+a\s+mission|spyair|blue\s+encount|ling\s+tosite\s+sigure|tk\s+from|"
    r"burnout\s+syndromes|myth\s*&\s*roid|oxt|unison\s+square\s+garden|bump\s+of\s+chicken|"
    r"creepy\s+nuts|otonoke|bling-?bang-?bang-?born|kick\s+back|specialz|gurenge|homura|unravel|"
    r"iris\s+out|jane\s+doe|lulu\.|aizo|lilac|plazma|reawaker|hashire\s+sakamoto|wrong\s+world|"
    r"be\s+a\s+flower|fatal|togenashi\s+togeari|girls\s+band\s+cry|apothecary\s+diaries|"
    r"cruel\s+angel|tamashii\s+no\s+refrain|tori\s+no\s+uta|renai\s+circulation|snow\s+halation|"
    r"fuwa\s+fuwa\s+time|haruhikage|mayoiuta|fukashigi\s+no\s+carte|mixed\s+nuts|kaikai\s+kitan|"
    r"shinzo\s+wo\s+sasageyo|guren\s+no\s+yumiya|catch\s+you\s+catch\s+me|moonlight\s+densetsu|"
    r"blue\s+bird|silhouette|butter-?fly|crossing\s+field|only\s+my\s+railgun|god\s+knows|"
    r"zenzenzense|sparkle|bauklötze|call\s+of\s+silence|to\s+the\s+beginning|magia|"
    r"crucifix\s+x|purupuru\s+pururin|shikanoko|demon\s+slayer|frieren|dandadan|dan\s+da\s+dan|"
    r"oshi\s+no\s+ko|jujutsu\s+kaisen|chainsaw\s+man|attack\s+on\s+titan|code\s+geass|evangelion|"
    r"spy\s*x\s*family|solo\s+leveling|sakamoto\s+days|cardcaptor\s+sakura|sailor\s+moon|one\s+piece|"
    r"madoka\s+magica|fate/zero|angel\s+beats|bakemonogatari|k-?on!?|love\s+live|beastars|gundam|digimon|naruto|bleach)\b|"
    r"アニメ|主題歌|結束バンド|泽野弘之|澤野弘之|花泽香菜|花澤香菜|番剧|新番|日漫|孤独摇滚|葬送的芙莉莲|"
    r"胆大党|我推的孩子|咒术回战|电锯人|鬼灭之刃|间谍过家家|进击的巨人|反叛的鲁路修|新世纪福音战士|"
    r"百变小樱|魔卡少女樱|美少女战士|海贼王|航海王|春日影|鸟之诗|鳥の詩|魂のルフラン|恋爱循环|"
    r"ライラック|雑踏、僕らの街|花になって|残酷な天使のテーゼ|紅蓮の弓矢|前前前世|药屋少女|少女乐队的呐喊)",
    re.I,
)

# Explicit allowlist for Game-to-Animation Hybrids (Edgerunners / Arcane / Castlevania / DMC)
# Checked BEFORE Western Pop blocklist so tracks like Arcane's "Enemy" pass while generic pop stays blocked.
_GAME_CROSSOVER_RE = re.compile(
    r"(?:\b(?:cyberpunk:?\s*edgerunners|cyberpunk\s*2077|i\s+really\s+want\s+to\s+stay\s+at\s+your\s+house|"
    r"rosa\s+walton|hallie\s+coggins|this\s+fffire|arcane|ma\s+meilleure\s+ennemie|stromae.*pomme|"
    r"enemy\s*.*arcane|arcane\s*.*enemy|wasteland\s*.*arcane|paint\s+the\s+town\s+blue|"
    r"castlevania|bloody\s+tears|vampire\s+killer|devil\s+may\s+cry)\b|"
    r"赛博朋克|边缘行者|双城之战|恶魔城)",
    re.I,
)

# Western ACG / Con-Hit Animation & Co-Production Crossovers (Hazbin Hotel, Spider-Verse, To Be Hero X, Link Click)
_CROSSOVER_CON_RE = re.compile(
    r"(?:\b(?:hazbin\s+hotel|helluva\s+boss|loser,?\s*baby|hell\s+is\s+forever|poison\s*.*hazbin|blake\s+roman|"
    r"spider-?verse|sunflower\s*.*spider|am\s+i\s+dreaming\s*.*spider|to\s+be\s+hero\s+x|inertia\s*.*sawano|"
    r"link\s+click|dive\s+back\s+in\s+time|vortex\s*.*link\s+click|amazing\s+digital\s+circus|gooseworx|"
    r"steven\s+universe|stronger\s+than\s+you|gravity\s+falls)\b|"
    r"地狱客栈|蜘蛛侠.*纵横宇宙|凸变英雄\s*x|时光代理人|神奇数字马戏团)",
    re.I,
)

# Strictly Japanese J-Pop / J-Rock artists (used ONLY after Western/K-Pop/C-Pop blocklists pass)
_JMUSIC_RE = re.compile(
    r"(?:\b(?:j-?pop|j-?rock|first\s+take|yoasobi|ado|kenshi\s+yonezu|yorushika|king\s+gnu|"
    r"eve|imase|mrs\.?\s*green\s+apple|official\s+hige\s+dandism|vaundy|milet|tatsuya\s+kitani|"
    r"fujii\s+kaze|tuyu|zutomayo|zutto\s+mayonaka|aimyon|back\s+number|sekai\s+no\s+owari|"
    r"one\s+ok\s+rock|babymetal|scandal|band-?maid|kenshi|yonezu|hikaru\s+utada|sheena\s+ringo|"
    r"yuuri|natori|kocchi\s+no\s+kento|atarashii\s+gakko|babymetal|night\s+dancer|yoru\s+ni\s+kakeru|"
    r"usseewa|shinunoga\s+e-?wa|pretender|iris\s+out)\b|"
    r"米津玄师|米津玄師|藤井風|藤井风|ヨルシカ|ずっと真夜中でいいのに|優里|なとり|こっちのけんと)",
    re.I,
)

# Case-sensitive check for Japanese anime rock vocalist LiSA (avoids BLACKPINK's 'LISA')
_ANIME_LISA_CASE_RE = re.compile(r"\bLiSA\b")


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

    # Pure Hanzi title + pure Hanzi artist with NO Japanese kana and NO verified JP/ACG keyword -> C-Pop
    if has_cjk(title) and not has_japanese_kana(combined):
        if not (_ANIME_RE.search(combined) or _VOCALOID_RE.search(combined) or _GAME_TIED_RE.search(combined) or _JMUSIC_RE.search(combined)):
            if artist and has_cjk(artist) and not has_japanese_kana(artist):
                return True
    return False


def is_western_or_kpop_mainstream(title: str, artist: str = "", extra_text: str = "", genres: Iterable[str] = ()) -> bool:
    """Return True if the track is clearly Western pop (Ed Sheeran, etc.) or K-Pop (BLACKPINK, BTS)."""
    combined = f"{title} {artist} {extra_text}".strip()
    if not combined:
        return False
    # Never block verified Game-Animation Hybrids (Edgerunners, Arcane) or Western ACG Con Hits (Spider-Verse, Hazbin)
    if _GAME_CROSSOVER_RE.search(combined) or _CROSSOVER_CON_RE.search(combined):
        return False
    genre_lowers = {g.lower().strip() for g in genres if g}
    if genre_lowers & _FOREIGN_NON_JP_GENRES:
        return True
    if _WESTERN_AND_KPOP_BLOCK_RE.search(combined):
        return True
    return False


def is_chatter_or_noise_title(title: str) -> bool:
    """Return True if a raw string looks like a commentary video, Reddit post, or wiki noise rather than a song/meme."""
    t = (title or "").strip()
    if not t or len(t) < 2:
        return True
    if len(t) > 68:
        return True
    if _NOISE_TITLE_RE.search(t):
        return True
    if t.startswith(("【", "[")) and len(t) > 28:
        return True
    if t.count("，") >= 2 or t.count("。") >= 1 or t.count("！") >= 2:
        return True
    return False


def classify_music_category(
    title: str,
    artist: str = "",
    anime: str = "",
    genres: Iterable[str] = (),
    from_animethemes: bool = False,
) -> Optional[str]:
    """Classify a candidate track into 'anime' | 'vocaloid' | 'game' | 'crossover' | 'jmusic', or None to reject."""
    combined = f"{title} {artist} {anime}"
    if is_chatter_or_noise_title(title):
        return None
    # Explicit allowlist for verified Game-Animation Hybrids & Western ACG / Con Crossovers
    if _GAME_CROSSOVER_RE.search(combined):
        return "game"
    if _CROSSOVER_CON_RE.search(combined):
        return "crossover"

    if is_chinese_song_related(title, artist, anime, genres):
        return None
    if is_western_or_kpop_mainstream(title, artist, anime, genres):
        return None

    genre_lowers = {g.lower().strip() for g in genres if g}

    # Priority order: Vocaloid -> Game-Tied -> Anime -> J-Music
    if _VOCALOID_RE.search(combined):
        return "vocaloid"
    if _GAME_TIED_RE.search(combined):
        return "game"
    if from_animethemes or "anime" in genre_lowers or _ANIME_RE.search(combined) or _ANIME_LISA_CASE_RE.search(combined):
        return "anime"
    if _JMUSIC_RE.search(combined) or (genre_lowers & {"j-pop", "j-rock", "kayokyoku"}):
        return "jmusic"
    # Japanese kana in title/artist (after blocking all C-Pop, K-Pop, Western Pop & chatter) -> jmusic
    if has_japanese_kana(title) or has_japanese_kana(artist):
        return "jmusic"

    return None


def is_verified_jp_anime_song(
    title: str,
    artist: str = "",
    anime: str = "",
    genres: Iterable[str] = (),
    from_animethemes: bool = False,
) -> bool:
    """Return True only when a track cleanly classifies into anime / vocaloid / game / jmusic."""
    return classify_music_category(title, artist, anime, genres, from_animethemes=from_animethemes) is not None
