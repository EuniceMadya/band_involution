/**
 * !NVOLUTION Simplified Trend Radar Frontend (v2)
 * - 4 Leaderboards: 7d (近一周旬榜), 3m (近三月榜), 6m (近半年旬榜), classic (经典榜)
 * - Clean Dropdowns: 歌曲 (动漫曲/J-Rock/游戏曲/Vocaloid/全部) | 动漫 | 游戏 + Region
 * - 4-Dimension Evaluation Matrix:
 *     1. 歌曲本身有名程度 (song_fame)
 *     2. 联动动漫/游戏讨论度 (tie_in_buzz)
 *     3. 歌手知名度 (artist_fame)
 *     4. Trendy 程度 (trendy)
 *   Always renders the selected item overlaid against curated representative benchmark songs.
 */

(() => {
  const STORAGE_API_KEY = 'involution-radar-api-url';
  const STORAGE_TOKEN_KEY = 'involution-radar-sync-token';

  const WINDOW_LABELS = {
    '7d': '7d Weekly / 近一周旬榜',
    '3m': '3m Quarter / 近三月榜',
    '6m': '6m Half-Year / 近半年旬榜',
    classic: 'Classic / 经典榜',
  };

  const TYPE_LABELS = {
    song: 'Songs / 歌曲',
    anime: 'Anime / 动漫',
    game: 'Games / 游戏',
  };

  const SUBCAT_LABELS = {
    all: 'All Songs / 全部歌曲',
    anime: 'Anime / 动漫曲',
    jrock: 'J-Rock / J-Pop',
    game: 'Game / 游戏曲',
    vocaloid: 'Vocaloid',
    crossover: 'Crossover / 跨界漫展曲',
  };

  const REGION_LABELS = {
    ALL: 'All / 全部地区',
    CN: 'China Mainland / 中国大陆',
    TWHK: 'China Taiwan & HK / 中国台湾香港',
    AU: 'AU / 澳洲',
    JP: 'JP / 日本',
    US: 'US / 欧美',
  };

  const METRIC_LABELS = {
    song_fame: 'Song Fame / 歌曲知名度',
    tie_in_buzz: 'Tie-In Buzz / 动漫游戏讨论度',
    artist_fame: 'Artist Fame / 歌手知名度',
    trendy: 'Trendy / 趋势上升度',
  };

  const BENCH_COLORS = ['#38bdf8', '#10b981', '#c084fc', '#f59e0b', '#ec4899', '#94a3b8'];

  const state = {
    snapshot: null,
    window: '7d', // '7d' | '3m' | '6m' | 'classic'
    itemType: 'song', // 'song' | 'anime' | 'game'
    subCategory: 'all', // 'all' | 'anime' | 'jrock' | 'game' | 'vocaloid' | 'crossover'
    region: 'ALL', // 'ALL' | 'CN' | 'AU' | 'JP' | 'TWHK' | 'US'
    repertoireFilter: 'all',
    audienceFilter: 'all', // 'all' | 'dual' | 'cn_heavy' | 'au_west' | 'jp_leading'
    shelfLifeFilter: 'all', // 'all' | 'long_tail' | 'short_flash' | 'classic' | 'upcoming'
    upcomingCollapsed: false,
    search: '',
    selectedId: null,
    matrixView: 'radar', // 'radar' | 'scatter'
    xAxis: 'song_fame',
    yAxis: 'trendy',
    activeBenchmarks: new Set(),
    benchmarksInitialized: false,
    relatedMode: false,
    relatedQuery: '',
    relatedItems: [],
    relatedLoading: false,
    relatedSeq: 0,
    mobileSheetOpen: false,
    apiUrl: localStorage.getItem(STORAGE_API_KEY) || '',
    syncToken: localStorage.getItem(STORAGE_TOKEN_KEY) || '',
    usingLiveApi: false,
  };

  // --- Theme Engine (compatible with layout-loader.js 'selected-theme' key) ---
  function initThemeSwitcher() {
    const saved = localStorage.getItem('selected-theme') || 'dark';
    applyTheme(saved);
    const buttons = document.querySelectorAll('#theme-switcher .theme-btn');
    buttons.forEach((btn) => {
      const t = btn.getAttribute('data-theme');
      btn.classList.toggle('active', t === saved);
      btn.addEventListener('click', () => {
        localStorage.setItem('selected-theme', t);
        applyTheme(t);
        buttons.forEach((b) => b.classList.toggle('active', b === btn));
        renderAll();
      });
    });
  }

  function applyTheme(theme) {
    document.body.classList.remove('theme-dark', 'theme-bright', 'theme-pink');
    document.body.classList.add(`theme-${theme}`);
    const logo = document.querySelector('.logo-img');
    if (logo) {
      if (theme === 'dark') logo.src = 'logos/involution%20band%20logo%20bright.png';
      else if (theme === 'bright') logo.src = 'logos/involution%20band%20logo%20dark.png';
      else if (theme === 'pink') logo.src = 'logos/involution%20band%20logo%20pink.png';
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isMobileViewport() {
    return window.matchMedia('(max-width: 900px)').matches;
  }

  function isCompactChartViewport() {
    return window.matchMedia('(max-width: 640px)').matches;
  }

  function openMobileSheet() {
    if (!isMobileViewport()) return;
    state.mobileSheetOpen = true;
    const panel = document.getElementById('matrix-panel');
    const backdrop = document.getElementById('mobile-sheet-backdrop');
    if (panel) {
      panel.classList.add('mobile-sheet-open');
      panel.scrollTop = 0;
    }
    if (backdrop) backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    updateMobileNavState();
  }

  function closeMobileSheet() {
    state.mobileSheetOpen = false;
    const panel = document.getElementById('matrix-panel');
    const backdrop = document.getElementById('mobile-sheet-backdrop');
    if (panel) panel.classList.remove('mobile-sheet-open');
    if (backdrop) backdrop.classList.remove('open');
    document.body.style.overflow = '';
    updateMobileNavState();
  }

  function updateMobileNavState() {
    const chartBtn = document.getElementById('btn-mnav-chart');
    const matrixBtn = document.getElementById('btn-mnav-matrix');
    if (chartBtn) chartBtn.classList.toggle('active', !state.mobileSheetOpen);
    if (matrixBtn) matrixBtn.classList.toggle('active', state.mobileSheetOpen);
  }

  function updateMobileFilterSummary() {
    const el = document.getElementById('mobile-filter-summary');
    if (!el) return;
    const cat = state.itemType === 'song'
      ? (state.subCategory === 'all' ? 'Songs' : state.subCategory.toUpperCase())
      : state.itemType.toUpperCase();
    const parts = [cat, state.region];
    let extras = 0;
    if (state.itemType === 'song' && state.repertoireFilter !== 'all') extras++;
    if (state.audienceFilter !== 'all') extras++;
    if (state.shelfLifeFilter !== 'all') extras++;
    if (extras > 0) parts.push(`+${extras}`);
    el.textContent = `(${parts.join('·')})`;
  }

  // --- Data Loading ---
  async function loadSnapshot() {
    const pill = document.getElementById('mode-status-pill');
    const urlInput = document.getElementById('api-url-input');
    const baseApi = state.apiUrl.trim().replace(/\/+$/, '');
    if (urlInput && urlInput.value !== baseApi) urlInput.value = baseApi;

    if (baseApi) {
      try {
        pill.textContent = 'Connecting...';
        pill.className = 'radar-pill warn';
        const resp = await fetch(`${baseApi}/api/snapshot`, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        state.snapshot = await resp.json();
        state.usingLiveApi = true;
        initDefaultBenchmarks();
        updateStatusBadge();
        renderAll();
        return;
      } catch (err) {
        console.warn('Backend unreachable, using static snapshot:', err);
        state.usingLiveApi = false;
      }
    }

    try {
      const resp = await fetch('data/radar-snapshot.json', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.snapshot = await resp.json();
      state.usingLiveApi = false;
      initDefaultBenchmarks();
      updateStatusBadge(baseApi ? 'API Offline → Static / 静态数据' : null);
      renderAll();
    } catch (err) {
      pill.textContent = 'Load Failed / 加载失败';
      pill.className = 'radar-pill err';
      document.getElementById('rank-list').innerHTML =
        `<div class="panel-meta" style="color:#ef4444;">Failed to load data/radar-snapshot.json / 无法加载数据 (${escapeHtml(String(err))})</div>`;
    }
  }

  async function triggerBackendSync() {
    const baseApi = state.apiUrl.trim().replace(/\/+$/, '');
    if (!baseApi) {
      alert('Enter your backend API URL first (e.g. http://localhost:8000) / 请先输入后端 API 地址再点击 Run Sync。');
      return;
    }
    const btn = document.getElementById('btn-trigger-sync');
    btn.textContent = 'Syncing...';
    btn.disabled = true;
    try {
      const headers = {};
      if (state.syncToken) headers['X-Sync-Token'] = state.syncToken;
      const resp = await fetch(`${baseApi}/api/sync`, { method: 'POST', headers });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      await loadSnapshot();
    } catch (err) {
      alert(`Sync failed: ${err.message}`);
    } finally {
      btn.textContent = 'Run Sync';
      btn.disabled = false;
    }
  }

  function updateStatusBadge(override) {
    const pill = document.getElementById('mode-status-pill');
    const lbl = document.getElementById('last-sync-label');
    if (!state.snapshot) return;
    const mode = state.snapshot.mode || 'seed_baseline';
    if (override) {
      pill.textContent = override;
      pill.className = 'radar-pill warn';
    } else if (state.usingLiveApi) {
      pill.textContent = mode === 'live_sync' ? 'LIVE API' : `API (${mode})`;
      pill.className = mode === 'live_sync' ? 'radar-pill ok' : 'radar-pill warn';
    } else {
      pill.textContent = mode === 'live_sync' ? 'DAILY SYNC' : 'SEED BASELINE';
      pill.className = mode === 'live_sync' ? 'radar-pill ok' : 'radar-pill warn';
    }
    const ts = state.snapshot.synced_at ? state.snapshot.synced_at.replace('T', ' ').replace('+00:00', ' UTC') : '--';
    lbl.textContent = `Sync: ${ts}`;
  }

  // --- Data Normalization & Helpers ---
  function getEntities() {
    return (state.snapshot && state.snapshot.entities) || [];
  }

  function getScore(entity, region = state.region, win = state.window) {
    const rs = entity.region_scores || {};
    return Number(((rs[region] || rs.ALL || {})[win]) || 0);
  }

  function getMatrix(entity) {
    const m = entity.matrix || {};
    return {
      song_fame: Number(m.song_fame || 0),
      tie_in_buzz: Number(m.tie_in_buzz || 0),
      artist_fame: Number(m.artist_fame || 0),
      trendy: Number(m.trendy || 0),
    };
  }

  function getBenchmarkSongs() {
    const all = getEntities();
    const explicit = all.filter((e) => e.benchmark_role);
    if (explicit.length) return explicit;
    // Fallback: pick top 5 diverse songs by each axis
    const songs = all.filter((e) => e.item_type === 'song');
    return songs.slice(0, 5);
  }

  function initDefaultBenchmarks() {
    if (state.benchmarksInitialized) return;
    const benches = getBenchmarkSongs();
    // Enable the top 3 contrasting benchmarks by default so the 4-axis radar stays clean & easy to read
    benches.slice(0, 3).forEach((b) => state.activeBenchmarks.add(b.entity_id));
    state.benchmarksInitialized = true;
  }

  function getShelfLife(entity) {
    if (entity.shelf_life && entity.shelf_life_label) {
      return { code: entity.shelf_life, label: entity.shelf_life_label };
    }
    const m = getMatrix(entity);
    const w7 = getScore(entity, 'ALL', '7d');
    const wcl = getScore(entity, 'ALL', 'classic');
    if (w7 - wcl >= 14 && wcl < 78 && m.trendy >= 80) {
      return { code: 'short_flash', label: '⚡ Short Flash / 短期抢热' };
    }
    if (wcl >= 86 && m.trendy < 62) {
      return { code: 'classic', label: '⭐ Timeless Classic / 经典常青' };
    }
    if (m.song_fame >= 82 && wcl >= 80) {
      return { code: 'long_tail', label: '💎 Long-Tail ROI / 长期必排' };
    }
    return { code: 'rising_watch', label: '🌱 Rising Watch / 潜力观察' };
  }

  function getAudienceFit(entity) {
    if (entity.audience_fit && entity.audience_fit_label) {
      return { code: entity.audience_fit, label: entity.audience_fit_label };
    }
    const blend = (r) => getScore(entity, r, '7d') * 0.65 + getScore(entity, r, 'classic') * 0.35;
    const cn = Math.max(blend('CN'), blend('TWHK'));
    const west = Math.max(blend('AU'), blend('US'));
    const jp = blend('JP');
    if (cn - west >= 12) return { code: 'cn_heavy', label: '🏮 CN Crowd Bomb / 华语专场核弹' };
    if (west - cn >= 12) return { code: 'au_west', label: '🇦🇺 AU·West Con Bomb / 澳洲西人漫展核弹' };
    if (jp - Math.max(cn, west) >= 9) return { code: 'jp_leading', label: '🇯🇵 JP Leading / 日本先行热曲' };
    if (cn >= 68 && west >= 68) return { code: 'dual', label: '🤝 Dual-Crowd Safe / 双圈通吃' };
    return { code: 'niche', label: '🎯 Cult / Niche / 特色选曲' };
  }

  function getFilteredList() {
    const q = state.search.trim().toLowerCase();
    const filtered = getEntities().filter((e) => {
      if (e.item_type !== state.itemType) return false;
      if (state.itemType === 'song' && state.subCategory !== 'all' && e.sub_category !== state.subCategory) {
        return false;
      }
      if (state.itemType === 'song') {
        if (state.repertoireFilter === 'covered' && !e.in_repertoire) return false;
        if (state.repertoireFilter === 'gap' && e.in_repertoire) return false;
      }
      if (state.audienceFilter !== 'all' && getAudienceFit(e).code !== state.audienceFilter) {
        return false;
      }
      if (state.shelfLifeFilter !== 'all') {
        if (state.shelfLifeFilter === 'upcoming') {
          if (!e.catalyst_label) return false;
        } else if (getShelfLife(e).code !== state.shelfLifeFilter) {
          return false;
        }
      }
      if (q) {
        const hay = [
          e.canonical_title,
          e.title_cn,
          e.title_jp,
          e.tie_in_title,
          e.tie_in_title_cn,
          e.artist,
          e.sub_category,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      const diff = getScore(b) - getScore(a);
      if (Math.abs(diff) > 0.05) return diff;
      return getMatrix(b).song_fame - getMatrix(a).song_fame;
    });
    return filtered;
  }

  function getActiveList() {
    if (state.relatedMode) {
      let rel = state.relatedItems.slice();
      if (state.repertoireFilter === 'covered') rel = rel.filter((e) => e.in_repertoire);
      else if (state.repertoireFilter === 'gap') rel = rel.filter((e) => !e.in_repertoire);
      if (state.audienceFilter !== 'all') rel = rel.filter((e) => getAudienceFit(e).code === state.audienceFilter);
      if (state.shelfLifeFilter !== 'all') {
        rel = state.shelfLifeFilter === 'upcoming'
          ? rel.filter((e) => Boolean(e.catalyst_label))
          : rel.filter((e) => getShelfLife(e).code === state.shelfLifeFilter);
      }

      rel.sort((a, b) => {
        const diff = getScore(b) - getScore(a);
        if (Math.abs(diff) > 0.05) return diff;
        return getMatrix(b).song_fame - getMatrix(a).song_fame;
      });
      return rel;
    }
    return getFilteredList();
  }

  function findEntityById(eid) {
    if (!eid) return null;
    if (state.relatedMode) {
      const hit = state.relatedItems.find((e) => e.entity_id === eid);
      if (hit) return hit;
    }
    return getEntities().find((e) => e.entity_id === eid) || null;
  }

  // --- Real-Time Related Song Finder (Local Snapshot + Live AniList / Jikan / VocaDB / iTunes) ---
  const ALL_REGIONS = ['CN', 'AU', 'JP', 'TWHK', 'US'];
  const ALL_REGION_WEIGHTS = { CN: 0.28, AU: 0.24, JP: 0.22, TWHK: 0.14, US: 0.12 };
  const ARTIST_FAME_MAP = {
    yoasobi: 97, 'kenshi yonezu': 98, '米津玄師': 98, 'yonezu kenshi': 98,
    'mrs. green apple': 97, ado: 96, 'official higedandism': 95, 'official髭男dism': 95,
    'king gnu': 94, lisa: 94, 'creepy nuts': 93, radwimps: 94, vaundy: 92, aimyon: 93,
    yorushika: 90, 'ヨルシカ': 90, zutomayo: 88, 'ずっと真夜中でいいのに': 88, eve: 90,
    aimer: 91, 'one ok rock': 95, 'bump of chicken': 92, 'back number': 92,
    'asian kung-fu generation': 89, 'kana-boon': 85, spyair: 86, flow: 86,
    'man with a mission': 87, ikimonogakari: 90, 'いきものがかり': 90,
    supercell: 88, egoist: 86, claris: 85, fripside: 84, milet: 87, reona: 83,
    'tatsuya kitani': 87, 'キタニタツヤ': 87, 'kessoku band': 88, '結束バンド': 88,
    'mygo': 83, 'ave mujica': 82, 'togenashi togeari': 81, 'トゲナシトゲアリ': 81,
    'deco*27': 90, pinocchiop: 86, 'ピノキオピー': 86, kanaria: 85, wowaka: 87,
    '32ki': 84, 'サツキ': 84, 'hoyo-mix': 91, 'hiroyuki sawano': 92, '澤野弘之': 92,
    'yuki kajiura': 91, kalafina: 88, 'ling tosite sigure': 87, 'tk from': 88,
    'kocchi no kento': 87, 'こっちのけんと': 87, mili: 83, 'imase': 86,
  };

  function normFuzzyJS(s) {
    return String(s || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '');
  }

  function fuzzySimJS(a, b) {
    const na = normFuzzyJS(a);
    const nb = normFuzzyJS(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    if (na.length >= 2 && nb.length >= 2 && (na.includes(nb) || nb.includes(na))) {
      return Math.min(0.95, Math.min(na.length, nb.length) / Math.max(na.length, nb.length) + 0.25);
    }
    if (na.length < 3 || nb.length < 3) return 0;
    const grams = (x) => {
      const set = new Set();
      for (let i = 0; i <= x.length - 2; i++) set.add(x.slice(i, i + 2));
      return set;
    };
    const ga = grams(na);
    const gb = grams(nb);
    let inter = 0;
    ga.forEach((g) => {
      if (gb.has(g)) inter++;
    });
    return (2 * inter) / (ga.size + gb.size);
  }

  function cleanSongTitleJS(raw, artist) {
    let t = String(raw || '').trim();
    if (!t) return '';
    // Prefer inner bracket title if MV-wrapped like YOASOBI「アイドル」Official Music Video
    const jpQuote = t.match(/[「『]([^「」『』]{1,50})[」』]/);
    if (jpQuote && /(official|mv|music\s*video|lyric|ver|cover|the first take)/i.test(t)) {
      t = jpQuote[1].trim();
    }
    t = t
      .replace(/\s*[\(\[（【](?:official\s*(?:music\s*)?video|mv|lyric\s*video|audio|tv\s*size|tv\s*ver\.?|short\s*ver\.?|full\s*ver\.?|live.*|feat\.?[^)\]）】]*)[\)\]）】]/gi, '')
      .replace(/\s*(?:official\s*music\s*video|music\s*video|\bMV\b|\bPV\b|\/\s*THE FIRST TAKE).*$/i, '')
      .replace(/\s+feat\.?\s+.+$/i, '')
      .trim();
    if (artist) {
      const esc = artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`^${esc}\\s*[-–—:：/]+\\s*`, 'i'), '').trim();
    }
    return t.replace(/^["'「『]+|["'」』]+$/g, '').trim();
  }

  function isBlockedNoiseJS(title, artist) {
    const combo = `${title || ''} ${artist || ''}`.toLowerCase();
    const blocked = [
      '周杰伦', '周杰倫', '林俊杰', '林俊傑', '陈奕迅', '陳奕迅', '邓紫棋', '鄧紫棋',
      '孙燕姿', '孫燕姿', '薛之谦', '薛之謙', '五月天', '毛不易', '告五人', '张学友', '王菲',
      'mandopop', 'cantopop', 'ed sheeran', 'taylor swift', 'mariah carey', 'justin bieber',
      'bruno mars', 'billie eilish', 'lady gaga', 'drake', 'the weeknd', 'ariana grande',
      'blackpink', 'lalisa', 'lisaofficialvevo', '防弹少年团', '防彈少年團', 'newjeans',
      'aespa', 'stray kids', 'seventeen', 'le sserafim', 'off vocal', 'instrumental',
      'karaoke', 'backing track', 'live tour', 'tv size', 'drama cd', 'voice drama',
    ];
    return blocked.some((w) => combo.includes(w));
  }

  function estimateArtistFameJS(artist, liveScore) {
    const low = String(artist || '').toLowerCase();
    for (const [k, v] of Object.entries(ARTIST_FAME_MAP)) {
      if (low.includes(k)) return v;
    }
    return Math.round(Math.min(92, Math.max(44, liveScore * 0.78 + 14)));
  }

  function matchRepertoireJS(title) {
    const tracks = (state.snapshot && state.snapshot.repertoire_tracks) || [];
    const nt = normFuzzyJS(title);
    if (!nt || nt.length < 2) return [false, null];
    for (const tr of tracks) {
      const ntr = normFuzzyJS(tr.title);
      if (!ntr) continue;
      if (nt === ntr || (nt.length >= 4 && ntr.length >= 4 && (nt.includes(ntr) || ntr.includes(nt)))) {
        return [true, tr.title];
      }
    }
    return [false, null];
  }

  function classifyTrendJS(trendy, vel, classicScore) {
    if (vel >= 20 || trendy >= 88) return ['rising_fast', '🔥 Rising Fast / 急速上升'];
    if (vel >= 8 || trendy >= 74) return ['rising', '📈 Trending Up / 热度走高'];
    if (vel <= -8) return ['cooling', '📉 Cooling / 峰值回落'];
    if (classicScore >= 85 && trendy < 60) return ['evergreen', '⭐ Evergreen / 经典常青'];
    return ['steady', '⚡ Steady / 稳步流行'];
  }

  function parseJikanThemeLineJS(line) {
    const m = String(line || '').match(/"([^"]+)"(?:\s*\([^)]*\))?\s+by\s+([^\(]+)/i);
    if (m) return { title: m[1].trim(), artist: m[2].trim().replace(/,\s*$/, '') };
    return { title: '', artist: '' };
  }

  function scoreLiveSongJS({ title, artist, tieIn, subCategory, popHint, trendHint, scoreHint, era, relTag, prio }) {
    const popNorm = Math.min(96, Math.max(45, (popHint / 450000) * 55 + 40));
    const trendNorm = Math.min(96, Math.max(35, trendHint * 1.4 + 38));
    const tieInBuzz = subCategory === 'anime'
      ? Math.round(Math.min(96, Math.max(28, popNorm * 0.6 + scoreHint * 0.4)) * 10) / 10
      : 28.0;
    const artistFame = estimateArtistFameJS(artist, popNorm);
    const songFame = Math.round(Math.min(95, Math.max(48, popNorm * 0.55 + artistFame * 0.35 + 8)) * 10) / 10;
    const trendy = Math.round(Math.min(95, Math.max(34, trendNorm * 0.65 + popNorm * 0.35)) * 10) / 10;

    const base7d = Math.round(Math.min(95, trendy * 0.65 + songFame * 0.35) * 10) / 10;
    const base3m = Math.round(Math.min(95, base7d * 0.96 + 2) * 10) / 10;
    const base6m = Math.round(Math.min(95, base7d * 0.92 + 4) * 10) / 10;
    const baseClassic = Math.round(Math.min(96, songFame * 0.85 + 8) * 10) / 10;

    const mults = { CN: 0.96, AU: 0.98, JP: 1.03, TWHK: 0.99, US: 0.97 };
    const regionScores = {};
    ALL_REGIONS.forEach((r) => {
      const m = mults[r];
      regionScores[r] = {
        '7d': Math.round(Math.min(98, base7d * m) * 10) / 10,
        '3m': Math.round(Math.min(98, base3m * m) * 10) / 10,
        '6m': Math.round(Math.min(98, base6m * m) * 10) / 10,
        classic: Math.round(Math.min(98, baseClassic * m) * 10) / 10,
      };
    });
    regionScores.ALL = {};
    ['7d', '3m', '6m', 'classic'].forEach((w) => {
      const val = ALL_REGIONS.reduce((acc, r) => acc + regionScores[r][w] * ALL_REGION_WEIGHTS[r], 0);
      regionScores.ALL[w] = Math.round(val * 10) / 10;
    });

    const [inRep, repMatch] = matchRepertoireJS(title);
    const vel = Math.round((trendy - 60) * 0.65 * 10) / 10;
    const [trendStatus, trendLabel] = classifyTrendJS(trendy, vel, baseClassic);
    const slug = normFuzzyJS(title).slice(0, 36) || `live-${Math.random().toString(36).slice(2, 7)}`;

    return {
      entity_id: `live-rel-${slug}`,
      item_type: 'song',
      sub_category: subCategory,
      canonical_title: title,
      title_cn: '',
      title_jp: '',
      tie_in_title: tieIn || '',
      tie_in_title_cn: '',
      artist: artist || 'Unknown Artist',
      era: era || '2020s',
      tags: [subCategory, 'live-related'],
      in_repertoire: inRep,
      repertoire_match: repMatch,
      region_scores: regionScores,
      matrix: {
        song_fame: songFame,
        tie_in_buzz: tieInBuzz,
        artist_fame: artistFame,
        trendy,
      },
      velocity_7d_pct: vel,
      trend_status: trendStatus,
      trend_label: trendLabel,
      benchmark_role: '',
      relation_tag: relTag,
      relation_priority: prio,
      strategy_note:
        `Live related discovery (${relTag}) — Song Fame ${Math.round(songFame)}, Tie-In Buzz ${Math.round(tieInBuzz)}, Artist Fame ${Math.round(artistFame)}, Trendy ${Math.round(trendy)}. / ` +
        `实时检索关联曲目（${relTag}）— 歌曲知名度 ${Math.round(songFame)}、联动讨论度 ${Math.round(tieInBuzz)}、歌手知名度 ${Math.round(artistFame)}、趋势 ${Math.round(trendy)}。`,
    };
  }

  function findRelatedLocal(query) {
    const q = query.trim();
    const nq = normFuzzyJS(q);
    const all = getEntities();
    const songs = all.filter((e) => e.item_type === 'song');

    // Match against both songs and anime/game entities so searching an anime or game name works seamlessly
    let bestSeed = null;
    let bestSim = 0;
    all.forEach((e) => {
      const fields = [
        e.canonical_title,
        e.title_cn,
        e.title_jp,
        e.tie_in_title,
        e.tie_in_title_cn,
        e.artist,
        ...(e.aliases || []),
      ];
      const sim = Math.max(...fields.map((f) => fuzzySimJS(q, f)));
      if (sim > bestSim) {
        bestSim = sim;
        bestSeed = e;
      }
    });

    const hasSeed = bestSeed && bestSim >= 0.58;
    const seedArtist = hasSeed && bestSeed.item_type === 'song' ? normFuzzyJS(bestSeed.artist) : nq;
    const seedTie = hasSeed
      ? normFuzzyJS(bestSeed.item_type === 'song' ? bestSeed.tie_in_title : bestSeed.canonical_title)
      : nq;
    const seedTieCn = hasSeed
      ? normFuzzyJS(bestSeed.item_type === 'song' ? bestSeed.tie_in_title_cn : bestSeed.title_cn)
      : nq;
    const seedSub = hasSeed && bestSeed.item_type === 'song' ? bestSeed.sub_category : '';
    const seedTags = new Set(hasSeed ? (bestSeed.tags || []) : []);

    const matches = [];
    const seen = new Set();

    songs.forEach((s) => {
      const nTitle = normFuzzyJS(s.canonical_title);
      const nCn = normFuzzyJS(s.title_cn);
      const nJp = normFuzzyJS(s.title_jp);
      const nTie = normFuzzyJS(s.tie_in_title);
      const nTieCn = normFuzzyJS(s.tie_in_title_cn);
      const nArt = normFuzzyJS(s.artist);

      let reason = '';
      let prio = 0;
      if (
        (hasSeed && s.entity_id === bestSeed.entity_id && bestSim >= 0.72) ||
        (nq.length >= 2 && (nTitle.includes(nq) || nCn.includes(nq) || nJp.includes(nq)))
      ) {
        reason = '🎯 Direct Match / 匹配曲';
        prio = 4;
      } else if (
        (seedTie.length >= 3 && nTie && (nTie.includes(seedTie) || seedTie.includes(nTie))) ||
        (seedTieCn.length >= 2 && nTieCn && (nTieCn.includes(seedTieCn) || seedTieCn.includes(nTieCn))) ||
        (nq.length >= 2 && ((nTie && nTie.includes(nq)) || (nTieCn && nTieCn.includes(nq))))
      ) {
        reason = '📺 Same Franchise / 同作品';
        prio = 3;
      } else if (seedArtist.length >= 3 && nArt && (nArt.includes(seedArtist) || seedArtist.includes(nArt))) {
        reason = '🎤 Same Artist / 同歌手';
        prio = 2;
      } else if (
        seedSub &&
        s.sub_category === seedSub &&
        (s.tags || []).some((t) => t !== seedSub && seedTags.has(t))
      ) {
        reason = '✨ Similar Vibe / 同风格推荐';
        prio = 1;
      }

      if (reason && !seen.has(s.entity_id)) {
        seen.add(s.entity_id);
        matches.push({ ...s, relation_tag: reason, relation_priority: prio });
      }
    });

    return { matches, bestSeed: hasSeed ? bestSeed : null };
  }

  function setRelatedStatus(msg) {
    const el = document.getElementById('related-status');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.remove('open');
    } else {
      el.textContent = msg;
      el.classList.add('open');
    }
  }

  function exitRelatedMode() {
    state.relatedMode = false;
    state.relatedQuery = '';
    state.relatedItems = [];
    state.relatedLoading = false;
    state.relatedSeq++;
    const exitBtn = document.getElementById('btn-exit-related');
    if (exitBtn) exitBtn.style.display = 'none';
    setRelatedStatus('');
    renderAll();
  }

  // Official Apple iTunes Search JSONP helper (avoids browser CORS blocks on static GitHub Pages)
  function fetchItunesJsonp(term, limit = 12, timeoutMs = 6000) {
    return new Promise((resolve) => {
      const cbName = `__radarItunes_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      const script = document.createElement('script');
      let finished = false;
      const cleanup = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        try { delete window[cbName]; } catch (_e) { window[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      };
      const timer = setTimeout(() => {
        cleanup();
        resolve(null);
      }, timeoutMs);
      window[cbName] = (data) => {
        cleanup();
        resolve(data || null);
      };
      script.onerror = () => {
        cleanup();
        resolve(null);
      };
      script.src = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&country=jp&limit=${limit}&callback=${cbName}`;
      document.head.appendChild(script);
    });
  }

  async function runRelatedSearch(rawQuery) {
    let q = String(rawQuery || '').trim();
    const inputEl = document.getElementById('related-query-input');
    if (!q) {
      const topSearch = (document.getElementById('search-input')?.value || document.getElementById('search-input-mobile')?.value || '').trim();
      if (topSearch) q = topSearch;
    }
    if (!q) {
      const relBar = document.getElementById('related-bar');
      if (relBar) relBar.classList.add('mobile-open');
      setRelatedStatus(
        'Please type an anime song, show, or artist first (or tap one of the quick examples above). / 请先输入动漫曲、番剧或歌手名（或直接点击上方快捷示例）。'
      );
      if (inputEl) inputEl.focus();
      return;
    }

    const seq = ++state.relatedSeq;
    state.relatedMode = true;
    state.relatedQuery = q;
    state.relatedLoading = true;

    const findBtn = document.getElementById('btn-find-related');
    const origBtnText = 'Find & Rank / 实时查找并排序';
    if (findBtn) {
      findBtn.textContent = '⏳ Searching... / 检索中...';
      findBtn.disabled = true;
    }
    if (inputEl && inputEl.value !== q) inputEl.value = q;
    const exitBtn = document.getElementById('btn-exit-related');
    if (exitBtn) exitBtn.style.display = 'inline-flex';
    const relBar = document.getElementById('related-bar');
    const relToggle = document.getElementById('btn-mobile-related');
    if (relBar) relBar.classList.add('mobile-open');
    if (relToggle) relToggle.classList.add('active');
    if (state.mobileSheetOpen) closeMobileSheet();

    try {
      // Step 1: Instant local snapshot matches for immediate feedback
      const { matches: localMatches, bestSeed } = findRelatedLocal(q);
      state.relatedItems = localMatches;
      if (localMatches.length) {
        state.selectedId = localMatches[0].entity_id;
      }
      setRelatedStatus(
        `Searching Snapshot + AniList + Jikan + iTunes JP for "${q}"... / 正在为「${q}」实时检索曲库、AniList、Jikan 与 iTunes...`
      );
      renderAll();

      // Scroll leaderboard gently into view if below viewport
      const lbPanel = document.getElementById('leaderboard-panel');
      if (lbPanel && lbPanel.getBoundingClientRect().top > window.innerHeight * 0.65) {
        lbPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      // Step 2: Prefer live FastAPI backend if connected
      const baseApi = state.apiUrl.trim().replace(/\/+$/, '');
      if (state.usingLiveApi && baseApi) {
        try {
          const url = `${baseApi}/api/related?q=${encodeURIComponent(q)}&region=${encodeURIComponent(state.region)}&window=${encodeURIComponent(state.window)}`;
          const resp = await fetch(url, { cache: 'no-store' });
          if (resp.ok) {
            const data = await resp.json();
            if (seq !== state.relatedSeq) return;
            state.relatedItems = data.entities || localMatches;
            state.relatedLoading = false;
            setRelatedStatus(
              `Live API found ${state.relatedItems.length} related songs for "${q}" — ranked identically to the main chart. / 后端实时找到 ${state.relatedItems.length} 首「${q}」相关曲，按当前榜单规则排序。`
            );
            renderAll();
            return;
          }
        } catch (err) {
          console.warn('Backend /api/related failed, falling back to browser live APIs:', err);
        }
      }

      // Step 3: Zero-server browser live discovery (works directly on GitHub Pages)
      const snapSongsByNorm = new Map();
      getEntities()
        .filter((e) => e.item_type === 'song')
        .forEach((s) => {
          [s.canonical_title, s.title_cn, s.title_jp].forEach((k) => {
            const nk = normFuzzyJS(k);
            if (nk.length >= 2 && !snapSongsByNorm.has(nk)) snapSongsByNorm.set(nk, s);
          });
        });

      const combined = localMatches.slice();
      const seenNorms = new Set(combined.map((e) => normFuzzyJS(e.canonical_title)));

      const addDiscovered = (item) => {
        const nk = normFuzzyJS(item.canonical_title);
        if (!nk || seenNorms.has(nk)) return;
        seenNorms.add(nk);
        const snapHit = snapSongsByNorm.get(nk);
        if (snapHit) {
          combined.push({ ...snapHit, relation_tag: item.relation_tag, relation_priority: item.relation_priority });
        } else {
          combined.push(item);
        }
      };

      let seedAnimeQuery = q;
      let seedArtistQuery = q;
      if (bestSeed) {
        if (bestSeed.item_type === 'anime') {
          seedAnimeQuery = bestSeed.canonical_title;
        } else if (bestSeed.tie_in_title && !/standalone|vocaloid|j-rock|artist track/i.test(bestSeed.tie_in_title)) {
          seedAnimeQuery = bestSeed.tie_in_title;
        }
        if (bestSeed.item_type === 'song' && bestSeed.artist) {
          seedArtistQuery = bestSeed.artist;
        }
      }

      const liveSourcesHit = [];

      // 3A. AniList GraphQL (with Jikan anime search fallback) -> Jikan OP/ED themes
      const fetchAniListAndJikan = async () => {
        const targets = [];
        try {
          const gql = `
            query ($search: String) {
              Media(search: $search, type: ANIME, countryOfOrigin: JP) {
                id idMal popularity trending averageScore seasonYear
                title { romaji english native }
                recommendations(page: 1, perPage: 3, sort: [RATING_DESC]) {
                  nodes {
                    mediaRecommendation {
                      id idMal popularity trending averageScore seasonYear
                      title { romaji english native }
                    }
                  }
                }
              }
            }
          `;
          const resp = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ query: gql, variables: { search: seedAnimeQuery } }),
          });
          if (resp.ok) {
            const media = (await resp.json())?.data?.Media;
            if (media && media.idMal) {
              targets.push({ m: media, tag: '📺 Same Anime OP/ED / 同番主题曲', prio: 3 });
              ((media.recommendations && media.recommendations.nodes) || []).slice(0, 2).forEach((n) => {
                if (n.mediaRecommendation && n.mediaRecommendation.idMal) {
                  targets.push({ m: n.mediaRecommendation, tag: '✨ Related Anime / 相似番剧曲', prio: 2 });
                }
              });
            }
          }
        } catch (_err) {
          // Fall through to Jikan anime search
        }

        // Jikan v4 fallback search if AniList missed
        if (!targets.length) {
          try {
            const jResp = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(seedAnimeQuery)}&limit=1`);
            if (jResp.ok) {
              const first = ((await jResp.json())?.data || [])[0];
              if (first && first.mal_id) {
                targets.push({
                  m: {
                    idMal: first.mal_id,
                    title: { english: first.title_english || first.title, romaji: first.title },
                    popularity: first.members || 80000,
                    trending: 20,
                    averageScore: (first.score || 7.6) * 10,
                    seasonYear: first.year || '2020s',
                  },
                  tag: '📺 Same Anime OP/ED / 同番主题曲',
                  prio: 3,
                });
              }
            }
          } catch (_err) {
            // Skip Jikan fallback error
          }
        }

        if (!targets.length) return;

        let gotThemes = false;
        for (const { m, tag, prio } of targets) {
          if (seq !== state.relatedSeq) return;
          try {
            const tResp = await fetch(`https://api.jikan.moe/v4/anime/${m.idMal}/themes`);
            if (!tResp.ok) continue;
            const tData = (await tResp.json())?.data || {};
            const animeName = (m.title && (m.title.english || m.title.romaji)) || seedAnimeQuery;
            const lines = [...(tData.openings || []).slice(0, 3), ...(tData.endings || []).slice(0, 2)];
            if (lines.length) gotThemes = true;
            lines.forEach((line) => {
              const { title: rawT, artist: rawA } = parseJikanThemeLineJS(line);
              const pure = cleanSongTitleJS(rawT, rawA) || rawT;
              if (!pure || isBlockedNoiseJS(pure, rawA)) return;
              addDiscovered(
                scoreLiveSongJS({
                  title: pure,
                  artist: rawA || 'Anime Artist',
                  tieIn: animeName,
                  subCategory: 'anime',
                  popHint: Number(m.popularity || 25000),
                  trendHint: Number(m.trending || 12),
                  scoreHint: Number(m.averageScore || 76),
                  era: String(m.seasonYear || '2020s'),
                  relTag: tag,
                  prio,
                })
              );
            });
          } catch (_err) {
            // Skip individual Jikan hiccup gracefully
          }
        }
        if (gotThemes) liveSourcesHit.push('AniList+Jikan');
      };

      // 3B. iTunes Japan JSONP Search (CORS-free on GitHub Pages!) for any song or artist
      const fetchItunes = async () => {
        const data = await fetchItunesJsonp(seedArtistQuery, 12);
        const rows = (data && data.results) || [];
        if (!rows.length) return;
        liveSourcesHit.push('iTunes JP');

        let discoveredArtist = '';
        rows.slice(0, 10).forEach((item, idx) => {
          const rawT = item.trackName || '';
          const art = item.artistName || '';
          const pure = cleanSongTitleJS(rawT, art);
          if (!pure || isBlockedNoiseJS(pure, art)) return;
          if (!discoveredArtist && art) discoveredArtist = art;
          const isDirect = normFuzzyJS(pure) === normFuzzyJS(q);
          addDiscovered(
            scoreLiveSongJS({
              title: pure,
              artist: art,
              tieIn: item.collectionName || 'Artist Track',
              subCategory: 'jrock',
              popHint: Math.max(20000, (12 - idx) * 28000),
              trendHint: Math.max(10, (12 - idx) * 5.5),
              scoreHint: 78,
              era: (item.releaseDate || '').slice(0, 4) || '2020s',
              relTag: isDirect ? '🎯 Direct Match / 匹配曲' : '🎤 Same Artist / 同歌手热门',
              prio: isDirect ? 4 : 2,
            })
          );
        });

        // If user typed a song title not in our snapshot, also pull top tracks by its discovered artist!
        if (!bestSeed && discoveredArtist && normFuzzyJS(discoveredArtist) !== normFuzzyJS(seedArtistQuery)) {
          const data2 = await fetchItunesJsonp(discoveredArtist, 8);
          const rows2 = (data2 && data2.results) || [];
          rows2.forEach((item, idx) => {
            const pure = cleanSongTitleJS(item.trackName || '', item.artistName || '');
            if (!pure || isBlockedNoiseJS(pure, item.artistName || '')) return;
            addDiscovered(
              scoreLiveSongJS({
                title: pure,
                artist: item.artistName || discoveredArtist,
                tieIn: item.collectionName || 'Artist Track',
                subCategory: 'jrock',
                popHint: Math.max(18000, (10 - idx) * 24000),
                trendHint: Math.max(8, (10 - idx) * 5),
                scoreHint: 76,
                era: (item.releaseDate || '').slice(0, 4) || '2020s',
                relTag: '🎤 Same Artist / 同歌手热门',
                prio: 2,
              })
            );
          });
        }
      };

      // 3C. VocaDB Live Search (best-effort; silently ignored if browser blocks CORS)
      const fetchVocaDB = async () => {
        const isVoc =
          (bestSeed && bestSeed.sub_category === 'vocaloid') ||
          /(miku|ミク|teto|テト|vocaloid|synthv|deco|pinocchiop|kanaria|wowaka|vflower|kafu|gumi|初音|重音)/i.test(q);
        if (!isVoc && combined.length >= 6) return;
        const resp = await fetch(
          `https://vocadb.net/api/songs?query=${encodeURIComponent(isVoc && bestSeed ? bestSeed.artist : q)}&maxResults=8&sort=RatingScore&fields=Artists&lang=Default`
        );
        if (!resp.ok) return;
        const rows = ((await resp.json())?.items) || [];
        if (!rows.length) return;
        liveSourcesHit.push('VocaDB');
        rows.forEach((item) => {
          const rawT = item.defaultName || item.name || '';
          const art = item.artistString || 'Vocaloid Producer';
          const pure = cleanSongTitleJS(rawT, art) || rawT;
          if (!pure || isBlockedNoiseJS(pure, art)) return;
          const rating = Number(item.ratingScore || 120);
          addDiscovered(
            scoreLiveSongJS({
              title: pure,
              artist: art,
              tieIn: 'Vocaloid / SynthV',
              subCategory: 'vocaloid',
              popHint: Math.min(420000, rating * 180),
              trendHint: Math.min(45, rating * 0.04 + 12),
              scoreHint: 80,
              era: (item.publishDate || '').slice(0, 4) || '2020s',
              relTag: '💠 Vocaloid Match / 相关 Vocaloid',
              prio: 2,
            })
          );
        });
      };

      await Promise.allSettled([fetchAniListAndJikan(), fetchItunes(), fetchVocaDB()]);
      if (seq !== state.relatedSeq) return;

      state.relatedItems = combined.slice(0, 30);
      state.relatedLoading = false;
      const srcNote = liveSourcesHit.length
        ? `Snapshot + ${liveSourcesHit.join(' + ')}`
        : 'Local Snapshot / 本地曲库';
      setRelatedStatus(
        `Found ${state.relatedItems.length} related songs for "${q}" via ${srcNote} — switch 7d/3m/6m/Classic or Region above to re-rank live. / 已通过 ${srcNote} 为「${q}」找到 ${state.relatedItems.length} 首相关曲，切换上方榜单或地区即可实时重排。`
      );
      renderAll();
    } finally {
      if (seq === state.relatedSeq) {
        state.relatedLoading = false;
        if (findBtn) {
          findBtn.textContent = origBtnText;
          findBtn.disabled = false;
        }
      }
    }
  }

  // --- Rendering ---
  function renderAll() {
    if (!state.snapshot && !state.relatedMode) return;
    if (state.snapshot) renderSourceHealth();

    // Show/hide song-only dropdowns cleanly
    const isSong = state.relatedMode || state.itemType === 'song';
    document.getElementById('subcat-wrap').style.display = !state.relatedMode && state.itemType === 'song' ? 'inline-flex' : 'none';
    document.getElementById('rep-filter-wrap').style.display = isSong ? 'inline-flex' : 'none';

    const items = getActiveList();
    const all = getEntities();
    if (!state.selectedId || !items.some((e) => e.entity_id === state.selectedId)) {
      state.selectedId = items.length ? items[0].entity_id : (all[0]?.entity_id || null);
    }

    if (state.relatedMode) {
      document.getElementById('list-heading').textContent =
        `🔍 Related to "${state.relatedQuery}" / 相关曲排序 — ${WINDOW_LABELS[state.window]} (${REGION_LABELS[state.region]})`;
    } else {
      const catLabel = state.itemType === 'song' ? SUBCAT_LABELS[state.subCategory] : TYPE_LABELS[state.itemType];
      document.getElementById('list-heading').textContent =
        `${WINDOW_LABELS[state.window]} — ${catLabel} (${REGION_LABELS[state.region]})`;
    }
    document.getElementById('list-summary-meta').textContent = `${items.length} items / 共 ${items.length} 条`;

    renderRankList(items);
    renderUpcomingCatalysts();
    updateMobileFilterSummary();

    const selected = findEntityById(state.selectedId);
    const sheetPreview = document.getElementById('sheet-song-preview');
    const mnavMatrix = document.getElementById('btn-mnav-matrix');
    if (selected) {
      if (sheetPreview) sheetPreview.textContent = `4D Matrix — ${selected.canonical_title}`;
      if (mnavMatrix) {
        const shortName = selected.canonical_title.length > 14
          ? `${selected.canonical_title.slice(0, 14)}…`
          : selected.canonical_title;
        mnavMatrix.textContent = `📊 ${shortName} / 矩阵`;
      }
    }
    renderBenchmarkStrip();
    renderMatrixChart(selected);
    renderSelectedDetail(selected);
  }

  function renderSourceHealth() {
    const strip = document.getElementById('source-health-strip');
    const sources = state.snapshot.sources || [];
    strip.innerHTML = sources
      .map(
        (s) =>
          `<span class="source-chip" title="${escapeHtml(s.message || s.status)}">` +
          `<span class="source-dot ${escapeHtml(s.status)}"></span>${escapeHtml(s.name)}</span>`
      )
      .join('');
  }

  function renderUpcomingCatalysts() {
    const panel = document.getElementById('upcoming-panel');
    const strip = document.getElementById('upcoming-strip');
    if (!panel || !strip) return;
    const catalysts = (state.snapshot && state.snapshot.upcoming_catalysts) || [];
    if (!catalysts.length) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = '';
    strip.classList.toggle('collapsed', state.upcomingCollapsed);
    const toggleBtn = document.getElementById('btn-toggle-upcoming');
    if (toggleBtn) toggleBtn.textContent = state.upcomingCollapsed ? 'Show / 展开' : 'Hide / 收起';

    strip.innerHTML = catalysts
      .map((c) => {
        const cn = c.title_cn && c.title_cn !== c.title ? c.title_cn : '';
        const queryTarget = c.franchise_match || c.title;
        return `
          <button type="button" class="upcoming-card" data-upcoming-q="${escapeHtml(queryTarget)}" title="${escapeHtml(c.rehearsal_tip || c.title)}">
            <div class="upcoming-card-top">
              <span>${escapeHtml(c.window || 'Upcoming')}</span>
              <span>🔥 ${Math.round(Number(c.hype_score || 90))}</span>
            </div>
            <div class="upcoming-card-title">${escapeHtml(c.title)}</div>
            ${cn ? `<div class="upcoming-card-sub">${escapeHtml(cn)}</div>` : ''}
            <div class="upcoming-card-tip">${escapeHtml(c.rehearsal_tip || '')}</div>
          </button>
        `;
      })
      .join('');

    strip.querySelectorAll('.upcoming-card').forEach((card) => {
      card.addEventListener('click', () => {
        const q = card.getAttribute('data-upcoming-q');
        if (q) runRelatedSearch(q);
      });
    });
  }

  function renderRankList(items) {
    const list = document.getElementById('rank-list');
    if (!items.length) {
      if (state.relatedMode && state.relatedLoading) {
        list.innerHTML =
          `<div class="panel-meta" style="padding: 1rem 0; color: var(--accent-cyan);">⏳ Searching live sources for "${escapeHtml(state.relatedQuery)}"... / 正在实时检索「${escapeHtml(state.relatedQuery)}」相关曲目...</div>`;
      } else {
        list.innerHTML = '<div class="panel-meta" style="padding: 1rem 0;">No matching results / 当前筛选条件下暂无结果。</div>';
      }
      return;
    }

    list.innerHTML = items
      .map((e, idx) => {
        const score = Math.round(getScore(e));
        const isSel = e.entity_id === state.selectedId;
        const subBadge =
          e.item_type === 'song'
            ? `<span class="sub-badge sub-${escapeHtml(e.sub_category)}">${escapeHtml(SUBCAT_LABELS[e.sub_category] || e.sub_category)}</span>`
            : `<span class="sub-badge sub-${escapeHtml(e.item_type)}">${escapeHtml(TYPE_LABELS[e.item_type] || e.item_type)}</span>`;
        const repTag = e.in_repertoire
          ? '<span class="radar-pill ok" style="padding:0.06rem 0.4rem; font-size:0.65rem;">✓ Setlist / 已收录</span>'
          : '';
        const relTag = e.relation_tag
          ? `<span class="rel-badge">${escapeHtml(e.relation_tag)}</span>`
          : '';
        const catTag = e.catalyst_label
          ? '<span class="mini-cat-pill">⏳ Sequel / 续作</span>'
          : '';
        const cnTitle = e.title_cn && e.title_cn !== e.canonical_title ? ` (${e.title_cn})` : '';
        const tieInLabel =
          e.tie_in_title && e.tie_in_title_cn && e.tie_in_title_cn !== e.tie_in_title
            ? `${e.tie_in_title} (${e.tie_in_title_cn})`
            : e.tie_in_title || e.tie_in_title_cn;
        const metaLine =
          e.item_type === 'song'
            ? [e.artist, tieInLabel].filter(Boolean).join(' • ')
            : [e.artist, e.era].filter(Boolean).join(' • ');

        return `
          <div class="rank-item ${isSel ? 'selected' : ''}" data-eid="${escapeHtml(e.entity_id)}">
            <div class="rank-num ${idx < 3 ? 'top3' : ''}">#${idx + 1}</div>
            <div style="min-width: 0;">
              <div class="rank-title-row">
                <span class="rank-title">${escapeHtml(e.canonical_title)}</span>
                <span style="font-size:0.78rem; color:var(--text-secondary);">${escapeHtml(cnTitle)}</span>
                ${subBadge}
                ${catTag}
                ${relTag}
                ${repTag}
              </div>
              <div class="rank-sub">${escapeHtml(metaLine)}</div>
            </div>
            <div class="rank-right">
              <div style="display:flex; align-items:center; gap:0.25rem;">
                <span class="rank-score">${score}</span>
                <span class="rank-chevron" aria-hidden="true">›</span>
              </div>
              <span class="trend-chip trend-${escapeHtml(e.trend_status || 'steady')}">${escapeHtml(e.trend_label || 'Steady / 稳步')}</span>
            </div>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('.rank-item').forEach((row) => {
      row.addEventListener('click', () => {
        state.selectedId = row.getAttribute('data-eid');
        renderAll();
        if (isMobileViewport()) {
          openMobileSheet();
        }
      });
    });
  }

  function renderBenchmarkStrip() {
    const strip = document.getElementById('benchmark-strip');
    const benches = getBenchmarkSongs();
    const label = '<span class="panel-meta" style="margin-right:0.2rem;">Benchmarks / 代表曲目:</span>';
    const chips = benches
      .map((b, idx) => {
        const active = state.activeBenchmarks.has(b.entity_id);
        const color = BENCH_COLORS[idx % BENCH_COLORS.length];
        const shortRole = (b.benchmark_role || '').split(' ')[0];
        return `
          <button type="button" class="bench-chip ${active ? 'active' : ''}" data-bid="${escapeHtml(b.entity_id)}" title="${escapeHtml(b.benchmark_role || b.canonical_title)}">
            <span class="bench-dot" style="background:${color};"></span>
            <span>${escapeHtml(shortRole)} ${escapeHtml(b.canonical_title)}</span>
          </button>
        `;
      })
      .join('');
    strip.innerHTML = label + chips;

    strip.querySelectorAll('.bench-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.getAttribute('data-bid');
        if (state.activeBenchmarks.has(bid)) state.activeBenchmarks.delete(bid);
        else state.activeBenchmarks.add(bid);
        renderAll();
      });
    });
  }

  function renderMatrixChart(selected) {
    document.getElementById('axis-picker-row').classList.toggle('open', state.matrixView === 'scatter');
    if (state.matrixView === 'radar') {
      drawFourAxisRadar(selected);
    } else {
      drawTwoDimScatter(selected);
    }
  }

  // --- View A: 4-Axis Diamond Radar Chart (Desktop + Mobile-Adaptive ViewBox) ---
  function drawFourAxisRadar(selected) {
    const svg = document.getElementById('matrix-svg');
    const compact = isCompactChartViewport();
    const W = compact ? 380 : 520;
    const H = compact ? 335 : 330;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const cx = W / 2;
    const cy = compact ? H / 2 + 8 : H / 2 + 4;
    const R = compact ? 92 : 104;
    const enFs = compact ? '12' : '11';
    const cnFs = compact ? '11' : '10.2';

    // 4 axes clockwise from Top: song_fame, tie_in_buzz, trendy, artist_fame (bilingual 2-line labels)
    const axes = compact
      ? [
          { key: 'song_fame', en: 'Song Fame', cn: '歌曲知名度', angle: -Math.PI / 2, tx: cx, ty: cy - R - 24, anchor: 'middle' },
          { key: 'tie_in_buzz', en: 'Tie-In', cn: '联动讨论度', angle: 0, tx: cx + R + 10, ty: cy - 3, anchor: 'start' },
          { key: 'trendy', en: 'Trendy', cn: '趋势上升度', angle: Math.PI / 2, tx: cx, ty: cy + R + 18, anchor: 'middle' },
          { key: 'artist_fame', en: 'Artist', cn: '歌手知名度', angle: Math.PI, tx: cx - R - 10, ty: cy - 3, anchor: 'end' },
        ]
      : [
          { key: 'song_fame', en: 'Song Fame', cn: '歌曲本身有名程度', angle: -Math.PI / 2, tx: cx, ty: cy - R - 24, anchor: 'middle' },
          { key: 'tie_in_buzz', en: 'Tie-In Buzz', cn: '联动动漫/游戏讨论度', angle: 0, tx: cx + R + 12, ty: cy - 3, anchor: 'start' },
          { key: 'trendy', en: 'Trendy / Rising', cn: 'Trendy 趋势上升度', angle: Math.PI / 2, tx: cx, ty: cy + R + 18, anchor: 'middle' },
          { key: 'artist_fame', en: 'Artist Fame', cn: '歌手知名度', angle: Math.PI, tx: cx - R - 12, ty: cy - 3, anchor: 'end' },
        ];

    const pointFor = (val, angle) => {
      const r = (Math.max(0, Math.min(100, val)) / 100) * R;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    };

    let out = '';

    // Concentric diamond grid rings (25, 50, 75, 100)
    [25, 50, 75, 100].forEach((lvl) => {
      const pts = axes.map((a) => pointFor(lvl, a.angle).map((n) => n.toFixed(1)).join(',')).join(' ');
      out += `<polygon points="${pts}" fill="none" stroke="var(--text-secondary)" stroke-width="${lvl === 100 ? 1.2 : 0.8}" stroke-dasharray="${lvl === 100 ? '' : '3,3'}" opacity="${lvl === 100 ? 0.42 : 0.22}" />`;
      if (lvl === 50 || lvl === 100) {
        out += `<text x="${cx + 4}" y="${(cy - (lvl / 100) * R + 10).toFixed(1)}" fill="var(--text-secondary)" font-size="9.5" font-family="var(--font-mono)" opacity="0.55">${lvl}</text>`;
      }
    });

    // Axis spokes & bilingual 2-line labels
    axes.forEach((a) => {
      const [ex, ey] = pointFor(100, a.angle);
      out += `<line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="var(--text-secondary)" stroke-width="0.9" opacity="0.3" />`;
      out += `<text x="${a.tx}" y="${a.ty}" text-anchor="${a.anchor}" fill="var(--text-primary)" font-size="${enFs}" font-weight="700">${escapeHtml(a.en)}</text>`;
      out += `<text x="${a.tx}" y="${a.ty + (compact ? 14 : 13)}" text-anchor="${a.anchor}" fill="var(--text-secondary)" font-size="${cnFs}" font-weight="600">${escapeHtml(a.cn)}</text>`;
    });

    // Plot active representative benchmark polygons (dashed outlines)
    const benches = getBenchmarkSongs();
    benches.forEach((b, idx) => {
      if (!state.activeBenchmarks.has(b.entity_id)) return;
      if (selected && b.entity_id === selected.entity_id) return;
      const m = getMatrix(b);
      const color = BENCH_COLORS[idx % BENCH_COLORS.length];
      const pts = axes.map((a) => pointFor(m[a.key], a.angle).map((n) => n.toFixed(1)).join(',')).join(' ');
      out += `<polygon points="${pts}" fill="${color}" fill-opacity="0.08" stroke="${color}" stroke-width="1.8" stroke-dasharray="5,3" />`;
      axes.forEach((a) => {
        const [px, py] = pointFor(m[a.key], a.angle);
        out += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4" fill="${color}" />`;
      });
    });

    // Plot Selected Song boldly on top!
    if (selected) {
      const m = getMatrix(selected);
      const pts = axes.map((a) => pointFor(m[a.key], a.angle).map((n) => n.toFixed(1)).join(',')).join(' ');
      out += `<polygon points="${pts}" fill="var(--accent-primary)" fill-opacity="0.26" stroke="var(--accent-primary)" stroke-width="2.6" />`;
      axes.forEach((a) => {
        const [px, py] = pointFor(m[a.key], a.angle);
        out += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${compact ? '5.2' : '4.8'}" fill="var(--accent-primary)" stroke="var(--bg-primary)" stroke-width="1.5" />`;
      });
      // Compact legend badge inside top-left
      out += `<rect x="8" y="8" width="10" height="10" rx="2" fill="var(--accent-primary)" />`;
      out += `<text x="23" y="17" fill="var(--text-primary)" font-size="${compact ? '11.5' : '10.8'}" font-weight="700">Selected / 选中: ${escapeHtml(selected.canonical_title.slice(0, compact ? 16 : 20))}</text>`;
    }

    svg.innerHTML = out;
  }

  // --- View B: 2D Customizable Matrix Scatter (Benchmarks + Selected Song) ---
  function drawTwoDimScatter(selected) {
    const svg = document.getElementById('matrix-svg');
    const compact = isCompactChartViewport();
    const W = compact ? 380 : 520;
    const H = compact ? 305 : 330;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const padL = compact ? 38 : 44;
    const padR = compact ? 16 : 22;
    const padT = 20;
    const padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xPos = (v) => padL + (Math.max(0, Math.min(100, v)) / 100) * plotW;
    const yPos = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;

    let out = '';

    [25, 50, 75].forEach((lvl) => {
      const gx = xPos(lvl);
      const gy = yPos(lvl);
      out += `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${H - padB}" stroke="var(--text-secondary)" stroke-width="${lvl === 50 ? 1.1 : 0.7}" stroke-dasharray="4,4" opacity="${lvl === 50 ? 0.38 : 0.18}" />`;
      out += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="var(--text-secondary)" stroke-width="${lvl === 50 ? 1.1 : 0.7}" stroke-dasharray="4,4" opacity="${lvl === 50 ? 0.38 : 0.18}" />`;
    });
    out += `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="var(--glass-border)" stroke-width="1.2" rx="4" />`;

    out += `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" fill="var(--text-secondary)" font-size="${compact ? '11.5' : '11.5'}" font-weight="600">${escapeHtml(METRIC_LABELS[state.xAxis])} →</text>`;
    out += `<text x="14" y="${padT + plotH / 2}" text-anchor="middle" fill="var(--text-secondary)" font-size="${compact ? '11' : '11.5'}" font-weight="600" transform="rotate(-90 14 ${padT + plotH / 2})">${escapeHtml(METRIC_LABELS[state.yAxis])} →</text>`;

    // Collect all representative benchmarks + selected item
    const benches = getBenchmarkSongs();
    const plotNodes = [];
    benches.forEach((b, idx) => {
      if (!state.activeBenchmarks.has(b.entity_id) && (!selected || b.entity_id !== selected.entity_id)) return;
      plotNodes.push({
        entity: b,
        color: BENCH_COLORS[idx % BENCH_COLORS.length],
        isSel: selected && b.entity_id === selected.entity_id,
        isBench: true,
      });
    });
    if (selected && !plotNodes.some((n) => n.entity.entity_id === selected.entity_id)) {
      plotNodes.push({
        entity: selected,
        color: 'var(--accent-primary)',
        isSel: true,
        isBench: false,
      });
    }

    // Selected renders last on top
    plotNodes.sort((a, b) => Number(a.isSel) - Number(b.isSel));

    const placed = [];
    plotNodes.forEach(({ entity, color, isSel }) => {
      const m = getMatrix(entity);
      const xv = m[state.xAxis];
      const yv = m[state.yAxis];
      const cx = xPos(xv);
      const cy = yPos(yv);
      // Dot radius gently scales with artist_fame; larger on touch screens
      const r = isSel ? (compact ? 10.5 : 9.5) : (compact ? 6 : 5) + (m.artist_fame / 100) * 3.5;
      const anchor = xv > (compact ? 60 : 68) ? 'end' : 'start';
      const dx = xv > (compact ? 60 : 68) ? -12 : 12;
      let ly = cy + 4;
      for (let t = 0; t < 4; t++) {
        if (!placed.some((p) => Math.abs(p.x - (cx + dx)) < 75 && Math.abs(p.y - ly) < 15)) break;
        ly += t % 2 === 0 ? 14 : -26;
        ly = Math.max(padT + 14, Math.min(H - padB - 8, ly));
      }
      placed.push({ x: cx + dx, y: ly });

      const fill = isSel ? 'var(--accent-primary)' : color;
      out += `<g style="cursor:pointer;" data-scatter-eid="${escapeHtml(entity.entity_id)}">`;
      // Invisible larger touch hit target for thumbs on mobile
      out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${compact ? '22' : '14'}" fill="transparent" />`;
      if (isSel) {
        out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="16" fill="var(--accent-primary)" opacity="0.22" />`;
      }
      out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="var(--bg-primary)" stroke-width="1.6" />`;
      out += `<text x="${(cx + dx).toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="var(--text-primary)" font-size="${compact ? '11.8' : '11'}" font-weight="${isSel ? '800' : '600'}">${escapeHtml(entity.canonical_title.slice(0, compact ? 16 : 22))}</text>`;
      out += `</g>`;
    });

    svg.innerHTML = out;
    svg.querySelectorAll('g[data-scatter-eid]').forEach((g) => {
      g.addEventListener('click', () => {
        state.selectedId = g.getAttribute('data-scatter-eid');
        renderAll();
      });
    });
  }

  function renderSelectedDetail(entity) {
    if (!entity) return;
    const m = getMatrix(entity);

    document.getElementById('det-title').textContent = entity.canonical_title;
    const tieInBilingual =
      entity.tie_in_title && entity.tie_in_title_cn && entity.tie_in_title_cn !== entity.tie_in_title
        ? `${entity.tie_in_title} (${entity.tie_in_title_cn})`
        : entity.tie_in_title || entity.tie_in_title_cn;
    const subParts = [
      entity.title_cn && entity.title_cn !== entity.canonical_title ? entity.title_cn : '',
      entity.artist,
      tieInBilingual && entity.item_type === 'song' ? `Tie-in / 联动: ${tieInBilingual}` : '',
      entity.era,
    ].filter(Boolean);
    document.getElementById('det-sub').textContent = subParts.join(' • ');

    const trendBadge = document.getElementById('det-trend-badge');
    trendBadge.textContent = entity.trend_label || '⚡ Steady / 稳步流行';
    trendBadge.className = `trend-chip trend-${entity.trend_status || 'steady'}`;

    const repBadge = document.getElementById('det-rep-badge');
    repBadge.style.display = entity.in_repertoire ? 'inline-flex' : 'none';
    if (entity.in_repertoire) {
      repBadge.textContent = `✓ In Setlist / 已收录${entity.repertoire_match ? ': ' + entity.repertoire_match : ''}`;
    }

    const vel = Number(entity.velocity_7d_pct || 0);
    const velEl = document.getElementById('det-vel');
    velEl.textContent = `Velocity / 趋势变化: ${vel >= 0 ? '+' : ''}${vel.toFixed(0)}%`;
    velEl.style.color = vel < 0 ? '#f59e0b' : '#10b981';

    // Half-Life ROI + Dual-Crowd Audience Fit + Upcoming Sequel Catalyst pills
    const sl = getShelfLife(entity);
    const slEl = document.getElementById('det-shelflife');
    if (slEl) {
      slEl.textContent = sl.label;
      slEl.className = `insight-chip roi-${sl.code}`;
    }
    const aud = getAudienceFit(entity);
    const audEl = document.getElementById('det-audience');
    if (audEl) {
      audEl.textContent = aud.label;
      audEl.className = `insight-chip aud-${aud.code}`;
    }
    const catEl = document.getElementById('det-catalyst');
    if (catEl) {
      if (entity.catalyst_label) {
        catEl.textContent = entity.catalyst_label;
        catEl.style.display = 'inline-flex';
      } else {
        catEl.style.display = 'none';
      }
    }

    const setBar = (valId, barId, val) => {
      const v = Math.max(0, Math.min(100, Math.round(val)));
      document.getElementById(valId).textContent = `${v} / 100`;
      document.getElementById(barId).style.width = `${v}%`;
    };
    setBar('m-song-fame', 'bar-song-fame', m.song_fame);
    setBar('m-tie-in', 'bar-tie-in', m.tie_in_buzz);
    setBar('m-artist-fame', 'bar-artist-fame', m.artist_fame);
    setBar('m-trendy', 'bar-trendy', m.trendy);

    // Regional mini strip for the current leaderboard window
    const regs = ['CN', 'TWHK', 'AU', 'JP', 'US'];
    const regMiniNames = { CN: 'CN 中国大陆', TWHK: 'CN 中国台湾香港', AU: 'AU 澳洲', JP: 'JP 日本', US: 'US 欧美' };
    document.getElementById('region-mini-strip').innerHTML = regs
      .map((r) => {
        const val = Math.round(getScore(entity, r, state.window));
        const activeCls = state.region === r ? 'active-reg' : '';
        return `
          <div class="region-mini-box ${activeCls}">
            <div class="region-mini-lbl">${regMiniNames[r] || r}</div>
            <div class="region-mini-val">${val}</div>
          </div>
        `;
      })
      .join('');

    document.getElementById('det-strategy').textContent = entity.strategy_note || '';
  }

  // --- Events ---
  function bindEvents() {
    document.querySelectorAll('#window-tabs .seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.window = btn.getAttribute('data-window');
        document.querySelectorAll('#window-tabs .seg-tab').forEach((b) => b.classList.toggle('active', b === btn));
        renderAll();
      });
    });

    document.getElementById('sel-type').addEventListener('change', (e) => {
      state.itemType = e.target.value;
      if (state.itemType !== 'song') state.subCategory = 'all';
      document.getElementById('sel-subcat').value = state.subCategory;
      if (state.relatedMode) {
        exitRelatedMode();
        return;
      }
      renderAll();
    });

    document.getElementById('sel-subcat').addEventListener('change', (e) => {
      state.subCategory = e.target.value;
      renderAll();
    });

    document.getElementById('sel-region').addEventListener('change', (e) => {
      state.region = e.target.value;
      renderAll();
    });

    document.getElementById('sel-repertoire').addEventListener('change', (e) => {
      state.repertoireFilter = e.target.value;
      renderAll();
    });

    const selAudience = document.getElementById('sel-audience');
    if (selAudience) {
      selAudience.addEventListener('change', (e) => {
        state.audienceFilter = e.target.value;
        renderAll();
      });
    }

    const selShelfLife = document.getElementById('sel-shelflife');
    if (selShelfLife) {
      selShelfLife.addEventListener('change', (e) => {
        state.shelfLifeFilter = e.target.value;
        renderAll();
      });
    }

    const btnToggleUpcoming = document.getElementById('btn-toggle-upcoming');
    if (btnToggleUpcoming) {
      btnToggleUpcoming.addEventListener('click', () => {
        state.upcomingCollapsed = !state.upcomingCollapsed;
        renderUpcomingCatalysts();
      });
    }

    const btnMobUpcoming = document.getElementById('btn-mobile-upcoming');
    const upcomingPanel = document.getElementById('upcoming-panel');
    if (btnMobUpcoming && upcomingPanel) {
      btnMobUpcoming.addEventListener('click', () => {
        const isOpen = upcomingPanel.classList.toggle('mobile-open');
        btnMobUpcoming.classList.toggle('active', isOpen);
        if (isOpen) {
          state.upcomingCollapsed = false;
          renderUpcomingCatalysts();
        }
      });
    }

    const searchDesktop = document.getElementById('search-input');
    const searchMobile = document.getElementById('search-input-mobile');
    const onSearchInput = (val, mirrorEl) => {
      state.search = val;
      if (mirrorEl && mirrorEl.value !== val) mirrorEl.value = val;
      if (state.relatedMode && state.search.trim()) {
        exitRelatedMode();
        return;
      }
      renderAll();
    };
    searchDesktop.addEventListener('input', (e) => onSearchInput(e.target.value, searchMobile));
    if (searchMobile) {
      searchMobile.addEventListener('input', (e) => onSearchInput(e.target.value, searchDesktop));
    }

    // Mobile-only Drawer Toggles & Bottom Sheet Navigation
    const btnMobFilters = document.getElementById('btn-mobile-filters');
    const mobFiltersDrawer = document.getElementById('mobile-filters-drawer');
    const btnMobRelated = document.getElementById('btn-mobile-related');
    const relBar = document.getElementById('related-bar');
    if (btnMobFilters && mobFiltersDrawer) {
      btnMobFilters.addEventListener('click', () => {
        const isOpen = mobFiltersDrawer.classList.toggle('mobile-open');
        btnMobFilters.classList.toggle('active', isOpen);
      });
    }
    if (btnMobRelated && relBar) {
      btnMobRelated.addEventListener('click', () => {
        const isOpen = relBar.classList.toggle('mobile-open');
        btnMobRelated.classList.toggle('active', isOpen);
        if (isOpen) {
          const inp = document.getElementById('related-query-input');
          if (inp) inp.focus();
        }
      });
    }

    const btnCloseSheet = document.getElementById('btn-close-sheet');
    const sheetBackdrop = document.getElementById('mobile-sheet-backdrop');
    const btnMnavChart = document.getElementById('btn-mnav-chart');
    const btnMnavMatrix = document.getElementById('btn-mnav-matrix');
    if (btnCloseSheet) btnCloseSheet.addEventListener('click', closeMobileSheet);
    if (sheetBackdrop) sheetBackdrop.addEventListener('click', closeMobileSheet);
    if (btnMnavChart) btnMnavChart.addEventListener('click', closeMobileSheet);
    if (btnMnavMatrix) btnMnavMatrix.addEventListener('click', openMobileSheet);

    // Swipe-down gesture on mobile sheet header to dismiss smoothly
    const sheetHeader = document.getElementById('mobile-sheet-header');
    if (sheetHeader) {
      let touchStartY = 0;
      sheetHeader.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length) touchStartY = e.touches[0].clientY;
      }, { passive: true });
      sheetHeader.addEventListener('touchend', (e) => {
        const endY = (e.changedTouches && e.changedTouches[0]) ? e.changedTouches[0].clientY : touchStartY;
        if (endY - touchStartY > 45) closeMobileSheet();
      }, { passive: true });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.mobileSheetOpen) closeMobileSheet();
    });

    // Re-adapt SVG viewBox and sheet state cleanly on orientation change / viewport resize
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!isMobileViewport() && state.mobileSheetOpen) {
          closeMobileSheet();
        }
        renderAll();
      }, 120);
    });

    // Real-Time Related Song Finder events
    const relInput = document.getElementById('related-query-input');
    const findRelBtn = document.getElementById('btn-find-related');
    const exitRelBtn = document.getElementById('btn-exit-related');
    const detRelBtn = document.getElementById('btn-det-related');
    if (findRelBtn) {
      findRelBtn.addEventListener('click', () => {
        runRelatedSearch(relInput ? relInput.value : '');
      });
    }
    if (relInput) {
      relInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runRelatedSearch(relInput.value);
        }
      });
    }
    if (exitRelBtn) {
      exitRelBtn.addEventListener('click', () => {
        if (relInput) relInput.value = '';
        exitRelatedMode();
      });
    }
    if (detRelBtn) {
      detRelBtn.addEventListener('click', () => {
        const sel = findEntityById(state.selectedId);
        if (sel) runRelatedSearch(sel.canonical_title);
      });
    }
    document.querySelectorAll('.quick-chip[data-rel-example]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const ex = chip.getAttribute('data-rel-example');
        if (ex) runRelatedSearch(ex);
      });
    });

    document.querySelectorAll('#matrix-view-tabs .seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.matrixView = btn.getAttribute('data-mview');
        document.querySelectorAll('#matrix-view-tabs .seg-tab').forEach((b) => b.classList.toggle('active', b === btn));
        renderAll();
      });
    });

    document.getElementById('sel-x-axis').addEventListener('change', (e) => {
      state.xAxis = e.target.value;
      renderAll();
    });

    document.getElementById('sel-y-axis').addEventListener('change', (e) => {
      state.yAxis = e.target.value;
      renderAll();
    });

    document.getElementById('btn-toggle-backend').addEventListener('click', () => {
      document.getElementById('backend-drawer').classList.toggle('open');
    });

    const apiInput = document.getElementById('api-url-input');
    const tokInput = document.getElementById('sync-token-input');
    apiInput.value = state.apiUrl;
    tokInput.value = state.syncToken;

    document.getElementById('btn-connect-api').addEventListener('click', () => {
      state.apiUrl = apiInput.value.trim();
      state.syncToken = tokInput.value.trim();
      localStorage.setItem(STORAGE_API_KEY, state.apiUrl);
      localStorage.setItem(STORAGE_TOKEN_KEY, state.syncToken);
      loadSnapshot();
    });

    document.getElementById('btn-use-static').addEventListener('click', () => {
      state.apiUrl = '';
      apiInput.value = '';
      localStorage.removeItem(STORAGE_API_KEY);
      loadSnapshot();
    });

    document.getElementById('btn-trigger-sync').addEventListener('click', triggerBackendSync);
  }

  function boot() {
    initThemeSwitcher();
    bindEvents();
    loadSnapshot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
