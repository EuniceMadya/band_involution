/**
 * !NVOLUTION Band Song Planner & Setlist Health Check (Unlisted)
 * Lineup: 1 Drummer · 1 Keyboard · 1 Guitar · 1 Bass · 2 Violins · 3 Female Vocalists
 *
 * Features:
 * - Auto Multi-Dimensional Market Scorer: Overseas (0-5.0) + China Circle (0-5.0 x 50% = 0-2.5)
 *   powered by Trend Radar snapshot + live AniList + Jikan + Apple iTunes AU/JP JSONP.
 * - 9-Member 0-10 Band Passion Scoring (Rated Avg + <9/9 Pending + Polarizing Alert):
 *   Rynaldo, Eunice, Gloria, Justin, Chloe, Icy, Donggua, Lina, Rei.
 * - 4 Core 1-5 Band Ratings: Lineup Fit, Stage Identity, Crowd Hype, Rehearsal Feasibility.
 * - Origin Tags: Popular Song, Member Pick, Fan's Pick (+ IG Story batch paste & auto-score).
 * - 2D Quadrant & 6D Band Radar SVG Matrix, Setlist Builder + Health Check, TSV/JSON/URL Export & Share.
 */

(() => {
  const STORAGE_KEY = 'involution-band-planner-v2';
  const STORAGE_DIRTY_KEY = 'involution-band-planner-v2-dirty';
  const STORAGE_CLOUD_MODE = 'involution-planner-cloud-mode';
  const STORAGE_WORKER_URL = 'involution-planner-worker-url';
  const STORAGE_BAND_PIN = 'involution-planner-band-pin';
  const STORAGE_GH_TOKEN = 'involution-planner-gh-token';
  const STORAGE_AUTHOR = 'involution-planner-author';

  const GITHUB_REPO = 'EuniceMadya/band_involution';
  const GITHUB_FILE_PATH = 'data/band-planner.json';
  const GITHUB_BRANCH = 'main';
  const DEFAULT_WORKER_URL = 'https://invoplanner.bhixval.workers.dev';

  const MEMBERS = [
    { id: 'rynaldo', emoji: '⚽️', name: 'Rynaldo' },
    { id: 'eunice', emoji: '❄️', name: 'Eunice' },
    { id: 'gloria', emoji: '🎀', name: 'Gloria' },
    { id: 'justin', emoji: '🍰', name: 'Justin' },
    { id: 'chloe', emoji: '🐈', name: 'Chloe' },
    { id: 'icy', emoji: '🧊', name: 'Icy' },
    { id: 'donggua', emoji: '🐭', name: 'Donggua' },
    { id: 'lina', emoji: '🍋', name: 'Lina' },
    { id: 'rei', emoji: '𝄢', name: 'Rei' },
  ];
  const PASSION_LOW_CUTOFF = 2; // Scores <= 2 count toward Polarizing warning (>= 2 members)

  const ORIGIN_META = {
    popular: {
      code: 'popular',
      label: '🔥 Popular Song',
      bilingual: '🔥 Popular Song / 热门曲',
      cls: 'origin-popular',
    },
    member: {
      code: 'member',
      label: '🎸 Member Pick',
      bilingual: '🎸 Member Pick / 成员选',
      cls: 'origin-member',
    },
    fan: {
      code: 'fan',
      label: "💌 Fan's Pick",
      bilingual: "💌 Fan's Pick / 粉丝点歌",
      cls: 'origin-fan',
    },
  };

  const GIG_MODES = {
    passion: {
      label: 'Passion Based / 热爱优先',
      w: { passion: 45, fit_identity: 22, market: 18, hype: 15 },
      osFactor: 1.0,
      cnFactor: 0.5,
      marketDenom: 7.5,
      feasMaxDrop: 0.35,
      feasPower: 1.55,
    },
    balanced: {
      label: 'Sydney Balanced / 悉尼均衡',
      w: { passion: 35, fit_identity: 25, market: 20, hype: 20 },
      osFactor: 1.0,
      cnFactor: 0.5,
      marketDenom: 7.5,
      feasMaxDrop: 0.35,
      feasPower: 1.55,
    },
    au_con: {
      label: 'AU Con Stage / 澳洲漫展模式',
      w: { passion: 28, market: 27, hype: 25, fit_identity: 20 },
      osFactor: 1.0,
      cnFactor: 0.25,
      marketDenom: 6.25,
      feasMaxDrop: 0.35,
      feasPower: 1.55,
    },
    cn_live: {
      label: 'CN Livehouse / 华语专场模式',
      w: { passion: 38, fit_identity: 24, market: 21, hype: 17 },
      osFactor: 0.65,
      cnFactor: 0.85,
      marketDenom: 7.5,
      feasMaxDrop: 0.35,
      feasPower: 1.55,
    },
    rush: {
      label: 'Tight Deadline / 赶场速成',
      w: { passion: 30, fit_identity: 25, hype: 25, market: 20 },
      osFactor: 1.0,
      cnFactor: 0.5,
      marketDenom: 7.5,
      feasMaxDrop: 0.60,
      feasPower: 1.35,
    },
  };

  const SETLIST_ROLES = [
    { id: 'opener', label: '🔥 Opener / 开场炸场', energy: 'high' },
    { id: 'hype', label: '⚡ Hype / 燃曲推进', energy: 'high' },
    { id: 'showcase', label: '🎻 2V+3Vo Showcase / 双提琴三女声高光', energy: 'mid' },
    { id: 'ballad', label: '🌙 Ballad · Rest / 主唱喘气慢歌', energy: 'rest' },
    { id: 'encore', label: '🎉 Encore / 安可压轴', energy: 'high' },
  ];

  const TIER_META = {
    lock: { label: '🟢 Lock In / 优先定曲', cls: 'tier-lock', color: '#10b981' },
    challenge: { label: '🟣 Challenge / 硬核挑战曲', cls: 'tier-stretch', color: '#c084fc' },
    quick: { label: '🟡 Quick Win / 顺手速成', cls: 'tier-quick', color: '#f59e0b' },
    contend: { label: '🔵 Contender / 潜力备选', cls: 'tier-contend', color: '#38bdf8' },
    warn: { label: '🔴 Caution / 需改编解决卡点', cls: 'tier-warn', color: '#ef4444' },
    park: { label: '⚪ Park / 暂缓备选', cls: 'tier-park', color: '#94a3b8' },
    tbd: { label: '🆕 Unrated / 待评估', cls: 'tier-tbd', color: '#cbd5e1' },
    orig_priority: { label: '🟢 Priority Build / 优先推进', cls: 'tier-lock', color: '#10b981' },
    orig_big: { label: '🟣 Big Project / 大工程', cls: 'tier-stretch', color: '#c084fc' },
    orig_polish: { label: '🔵 Keep Polishing / 继续打磨', cls: 'tier-contend', color: '#38bdf8' },
  };

  const ORIGINAL_STAGES = [
    { id: 'demo', icon: '🎹', short: 'Demo', label: '🎹 Demo', bilingual: '🎹 Demo / 小样' },
    { id: 'lyrics', icon: '📓', short: 'Lyrics', label: '📓 Lyrics', bilingual: '📓 Lyrics / 作词' },
    { id: 'arrangement', icon: '🎼', short: 'Arr.', label: '🎼 Arrangement', bilingual: '🎼 Arrangement / 编曲' },
    { id: 'rehearsal', icon: '🥁', short: 'Reh.', label: '🥁 Rehearsal', bilingual: '🥁 Rehearsal / 排练' },
    { id: 'stage_ready', icon: '🎤', short: 'Ready', label: '🎤 Stage-Ready', bilingual: '🎤 Stage-Ready / 可上台' },
    { id: 'released', icon: '💿', short: 'Rel.', label: '💿 Released', bilingual: '💿 Released / 已发布' },
  ];
  const ORIGINAL_STAGE_MAP = Object.fromEntries(ORIGINAL_STAGES.map((s, i) => [s.id, { ...s, index: i }]));
  const ORIGINAL_STALE_DAYS = 21;
  const ORIGINAL_SCORING_MODE = {
    w: { passion: 50, fit_identity: 25, hype: 25 },
    feasMaxDrop: 0.35,
    feasPower: 1.55,
  };

  const state = {
    snapshot: null,
    candidates: [],
    setlist: [], // [{ uid, songId, title, artist, source: 'candidate'|'repertoire', role, os, cn, identity, feasibility, hl_violins, hl_vocals, origins, youtube_url, isOriginal, stage, lead, bpm, drive_url }]
    selectedId: null,
    poolType: 'cover', // 'cover' | 'original'
    stageFilter: 'all', // 'all' | ORIGINAL_STAGES[].id
    lastSelectedByPool: { cover: null, original: null },
    originalsInitialized: false,
    gigMode: 'passion',
    marketScale: 'raw75', // 'raw75' | 'norm5'
    originFilter: 'all', // 'all' | 'popular' | 'member' | 'fan'
    seriesFilter: 'all', // 'all' | IP_SERIES_DEFS[].id | 'standalone'
    onlyMyUnrated: false, // Show only songs active member hasn't passion-rated yet
    groupBySeries: false, // Group cover list by shared IP / series
    collapsedSeries: {}, // { [seriesId]: boolean }
    desktopView: 'pool', // 'pool' | 'setlist'
    chartMode: 'quadrant', // 'quadrant' | 'radar6'
    quadShowAll: false, // Default: show ONLY selected song in 2D Quadrant (scales cleanly to 100+ songs)
    mobileSheetOpen: false,
    rubricOpen: false,
    searchResults: [],
    searchSeq: 0,
    cloudSha: '',
    cloudUpdatedAt: '',
    cloudUpdatedBy: '',
    dirty: localStorage.getItem(STORAGE_DIRTY_KEY) === '1',
    saving: false,
    cloudMode: localStorage.getItem(STORAGE_CLOUD_MODE) || 'worker', // 'worker' | 'github'
    workerUrl: localStorage.getItem(STORAGE_WORKER_URL) || DEFAULT_WORKER_URL,
    bandPin: localStorage.getItem(STORAGE_BAND_PIN) || '',
    ghToken: localStorage.getItem(STORAGE_GH_TOKEN) || '',
    authorId: localStorage.getItem(STORAGE_AUTHOR) || 'eunice',
  };

  // --- Utilities ---
  function clamp(min, max, val) {
    return Math.max(min, Math.min(max, Number(val) || 0));
  }

  function round1(val) {
    return Math.round((Number(val) || 0) * 10) / 10;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normKey(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '');
  }

  function fuzzyScore(query, target) {
    const q = normKey(query);
    const t = normKey(target);
    if (!q || !t) return 0;
    if (q === t) return 1.0;
    if (t.includes(q)) return Math.min(0.95, 0.72 + (q.length / Math.max(t.length, 1)) * 0.23);
    if (q.includes(t) && t.length >= 3) return 0.7;
    let hits = 0;
    const tokens = String(query || '').toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
    if (tokens.length > 1) {
      tokens.forEach((tok) => {
        if (t.includes(normKey(tok))) hits++;
      });
      if (hits > 0) return (hits / tokens.length) * 0.78;
    }
    return 0;
  }

  function makeId(prefix = 'cand') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function isMobileViewport() {
    return window.matchMedia('(max-width: 900px)').matches;
  }

  function isCompactChart() {
    return window.matchMedia('(max-width: 640px)').matches;
  }

  function setSyncFeedback(msg, isError = false) {
    const el = document.getElementById('sync-feedback');
    if (!el) return;
    el.style.color = isError ? '#f87171' : 'var(--accent-cyan)';
    el.textContent = msg;
  }

  function setSearchStatus(msg) {
    const el = document.getElementById('search-status');
    if (!el) return;
    if (!msg) {
      el.style.display = 'none';
      el.textContent = '';
    } else {
      el.style.display = 'block';
      el.textContent = msg;
    }
  }

  // --- Theme Engine (shared with layout-loader.js and radar.js) ---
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
        renderMatrixSvg();
      });
    });
  }

  // --- Multi-Dimensional Market Auto-Scorer ---
  function peakRegionScore(regionScores, code) {
    const r = (regionScores && regionScores[code]) || {};
    return Math.max(
      Number(r['7d'] || 0),
      Number(r['3m'] || 0),
      Number(r['6m'] || 0) * 0.96,
      Number(r.classic || 0) * 0.94
    );
  }

  function computeMarketFromRadarEntity(entity) {
    const rs = entity.region_scores || {};
    const m = entity.matrix || {};
    const au = peakRegionScore(rs, 'AU');
    const us = peakRegionScore(rs, 'US');
    const jp = peakRegionScore(rs, 'JP');
    const cn = peakRegionScore(rs, 'CN');
    const twhk = peakRegionScore(rs, 'TWHK');
    const fame = Number(m.song_fame || 55);
    const buzz = Number(m.tie_in_buzz || 50);
    const trendy = Number(m.trendy || 50);

    const osRegion = 0.45 * au + 0.35 * us + 0.20 * jp;
    const cnRegion = Math.max(cn, twhk);

    const osRaw100 = 0.50 * osRegion + 0.20 * fame + 0.15 * buzz + 0.15 * trendy;
    const cnRaw100 = 0.60 * cnRegion + 0.20 * fame + 0.20 * buzz;

    const marketOs = round1(clamp(0.5, 5.0, osRaw100 / 20));
    const marketCn = round1(clamp(0.5, 5.0, cnRaw100 / 20));

    return {
      market_os: marketOs,
      market_cn: marketCn,
      auto_os: marketOs,
      auto_cn: marketCn,
      market_source: 'Radar Auto / 雷达多维测算',
      market_breakdown:
        `AU ${Math.round(au)} · US ${Math.round(us)} · JP ${Math.round(jp)} | ` +
        `CN Mainland ${Math.round(cn)} · CN TW&HK ${Math.round(twhk)} | ` +
        `Fame ${Math.round(fame)} · Buzz ${Math.round(buzz)} · Trendy ${Math.round(trendy)}`,
      has_sequel: Boolean(entity.catalyst_label),
    };
  }

  const ORIGIN_ORDER = ['popular', 'member', 'fan'];

  function normalizeOrigins(rawOrigins, fallbackOrigin) {
    if (Array.isArray(rawOrigins)) {
      const valid = rawOrigins.filter((k) => Boolean(ORIGIN_META[k]));
      return ORIGIN_ORDER.filter((k) => valid.includes(k));
    }
    if (fallbackOrigin && ORIGIN_META[fallbackOrigin]) {
      return [fallbackOrigin];
    }
    return ['popular'];
  }

  function addOriginTag(origins, tag) {
    const set = new Set(normalizeOrigins(origins));
    if (ORIGIN_META[tag]) set.add(tag);
    return ORIGIN_ORDER.filter((k) => set.has(k));
  }

  function roundHalf(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(clamp(0.5, 5, n) * 2) / 2;
  }

  function fmtHalf(val) {
    const n = Number(val) || 0;
    if (n <= 0) return 'TBD';
    return Number.isInteger(n) ? String(n) : n.toFixed(1);
  }

  function formatAuthorLabel(authorId) {
    const m = MEMBERS.find((x) => x.id === authorId);
    if (m) return `${m.emoji} ${m.name}`;
    return '🎸 Band Note';
  }

  function normalizeComments(rawComments) {
    if (!Array.isArray(rawComments)) return [];
    return rawComments
      .filter((c) => c && String(c.text || '').trim())
      .map((c) => ({
        id: c.id || makeId('cmt'),
        author: String(c.author || 'band'),
        text: String(c.text || '').trim(),
        date: String(c.date || ''),
      }));
  }

  function sanitizeExternalUrl(url) {
    const u = String(url || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
    return '';
  }

  function getSongYoutubeHref(song) {
    const custom = sanitizeExternalUrl(song && song.youtube_url);
    if (custom) return custom;
    const title = String((song && song.title) || '').trim();
    const artist = String((song && song.artist) || '').replace(/^(Custom|Unknown Artist|IG Fan Request).*$/i, '').trim();
    const q = `${title} ${artist}`.trim() || 'anime song';
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  }

  function normalizePassion(rawPassion) {
    const out = {};
    const validIds = new Set(MEMBERS.map((m) => m.id));
    if (rawPassion && typeof rawPassion === 'object' && !Array.isArray(rawPassion)) {
      Object.entries(rawPassion).forEach(([k, v]) => {
        const id = k === 'peter' ? 'icy' : k;
        if (!validIds.has(id)) return;
        if (v === null || v === undefined || v === '') return;
        const num = Number(v);
        if (!Number.isFinite(num)) return;
        out[id] = Math.round(clamp(0, 10, num));
      });
    }
    // Legacy binary emoji votes are intentionally cleared so all 9 members score 0-10 fresh
    return out;
  }

  function computePassionStats(passionMap, excludeTopIds = null) {
    const map = passionMap && typeof passionMap === 'object' ? passionMap : {};
    const entries = MEMBERS
      .filter((m) => map[m.id] !== undefined && map[m.id] !== null && map[m.id] !== '')
      .map((m) => ({ member: m, score: Math.round(clamp(0, 10, Number(map[m.id]))) }));
    const count = entries.length;
    if (!count) {
      return {
        entries: [],
        count: 0,
        avg: null,
        topAvg: null,
        blended: null,
        ratio: 0,
        lowCount: 0,
        isPendingQuorum: true,
        isPolarizing: false,
        excludedTopCount: 0,
        authorOnlyTop: false,
      };
    }
    const sum = entries.reduce((acc, e) => acc + e.score, 0);
    const rawAvg = sum / count;
    const hasExclusions = excludeTopIds && excludeTopIds.size > 0;
    const nonAuthorEntries = hasExclusions
      ? entries.filter((e) => !excludeTopIds.has(e.member.id))
      : entries;
    const authorOnlyTop = hasExclusions && nonAuthorEntries.length === 0;
    const topPool = authorOnlyTop ? entries : nonAuthorEntries;
    const excludedTopCount = hasExclusions ? entries.length - nonAuthorEntries.length : 0;

    const sortedScores = topPool.map((e) => e.score).sort((a, b) => b - a);
    const topK = sortedScores.slice(0, Math.min(3, sortedScores.length));
    const rawTopAvg = topK.reduce((acc, s) => acc + s, 0) / topK.length;
    // Champion-Weighted Passion: 60% Band Avg + 40% Top-3 Avg (excluding credited authors from Top-3 on Originals)
    const blended = round1(0.60 * rawAvg + 0.40 * rawTopAvg);
    const lowCount = entries.filter((e) => e.score <= PASSION_LOW_CUTOFF).length;
    return {
      entries,
      count,
      avg: round1(rawAvg),
      topAvg: round1(rawTopAvg),
      blended,
      ratio: clamp(0, 1, blended / 10),
      lowCount,
      isPendingQuorum: count < MEMBERS.length,
      isPolarizing: lowCount >= 2,
      excludedTopCount,
      authorOnlyTop,
    };
  }

  function isOriginalSong(song) {
    return Boolean(song && song.type === 'original');
  }

  function getOriginalStageMeta(stageId) {
    return ORIGINAL_STAGE_MAP[stageId] || ORIGINAL_STAGE_MAP.demo;
  }

  function isOriginalStageReady(stageId) {
    return stageId === 'stage_ready' || stageId === 'released';
  }

  function getMemberById(id) {
    const norm = id === 'peter' ? 'icy' : id;
    return MEMBERS.find((m) => m.id === norm) || null;
  }

  function formatMemberShort(id) {
    const m = getMemberById(id);
    return m ? `${m.emoji} ${m.name}` : 'Unassigned / 待定';
  }

  function normalizeMemberList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    arr.forEach((rawId) => {
      const m = getMemberById(String(rawId || '').trim());
      if (m) seen.add(m.id);
    });
    return MEMBERS.map((m) => m.id).filter((id) => seen.has(id));
  }

  function normalizeDebutLogs(rawLogs) {
    if (!Array.isArray(rawLogs)) return [];
    return rawLogs
      .filter((g) => g && (String(g.venue || '').trim() || String(g.date || '').trim() || String(g.notes || '').trim()))
      .map((g) => ({
        id: g.id || makeId('gig'),
        date: String(g.date || '').trim().slice(0, 10),
        venue: String(g.venue || '').trim(),
        reaction: Math.round(clamp(1, 5, Number(g.reaction || 4))),
        notes: String(g.notes || '').trim(),
      }));
  }

  function normalizeOriginalMeta(rawOrig) {
    const o = rawOrig && typeof rawOrig === 'object' ? rawOrig : {};
    const stage = ORIGINAL_STAGE_MAP[o.stage] ? o.stage : 'demo';
    const leadMember = getMemberById(o.lead);
    const rawCredits = o.credits && typeof o.credits === 'object' ? o.credits : {};
    const bpmText = String(o.bpm !== undefined && o.bpm !== null ? o.bpm : '?').trim() || '?';
    return {
      stage,
      lead: leadMember ? leadMember.id : '',
      bpm: bpmText.slice(0, 24),
      next_step: String(o.next_step || '').trim(),
      next_due: String(o.next_due || '').trim().slice(0, 10),
      stage_updated_at: String(o.stage_updated_at || new Date().toISOString().slice(0, 10)).trim().slice(0, 10),
      drive_url: sanitizeExternalUrl(o.drive_url),
      credits: {
        composer: normalizeMemberList(rawCredits.composer),
        lyricist: normalizeMemberList(rawCredits.lyricist),
        arranger: normalizeMemberList(rawCredits.arranger),
      },
      debut_logs: normalizeDebutLogs(o.debut_logs),
    };
  }

  function getCreditedAuthorIds(song) {
    const set = new Set();
    if (!isOriginalSong(song) || !song.original || !song.original.credits) return set;
    const c = song.original.credits;
    ['composer', 'lyricist', 'arranger'].forEach((role) => {
      (c[role] || []).forEach((id) => set.add(id));
    });
    return set;
  }

  function getOriginalStaleInfo(song) {
    if (!isOriginalSong(song) || !song.original) return { isStale: false, days: 0, weeks: 0 };
    if (isOriginalStageReady(song.original.stage)) return { isStale: false, days: 0, weeks: 0 };
    const iso = String(song.original.stage_updated_at || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return { isStale: false, days: 0, weeks: 0 };
    const ts = Date.parse(`${iso}T00:00:00Z`);
    if (!Number.isFinite(ts)) return { isStale: false, days: 0, weeks: 0 };
    const days = Math.floor((Date.now() - ts) / 86400000);
    if (days < ORIGINAL_STALE_DAYS) return { isStale: false, days: Math.max(0, days), weeks: 0 };
    return { isStale: true, days, weeks: Math.floor(days / 7) };
  }

  function touchOriginalProgress(song) {
    if (!isOriginalSong(song) || !song.original) return;
    song.original.stage_updated_at = new Date().toISOString().slice(0, 10);
    state.originalsInitialized = true;
  }

  function computeFeasibilityMultiplier(feas, mode) {
    const isEst = !(Number(feas) > 0);
    const effFeas = isEst ? 3.0 : clamp(1, 5, Number(feas));
    const maxDrop = mode && typeof mode.feasMaxDrop === 'number' ? mode.feasMaxDrop : 0.35;
    const power = mode && typeof mode.feasPower === 'number' ? mode.feasPower : 1.55;
    const normDiff = clamp(0, 1, (5 - effFeas) / 4);
    const rawMult = 1 - maxDrop * Math.pow(normDiff, power);
    return {
      mult: Math.round(rawMult * 100) / 100,
      isEst,
      effFeas,
    };
  }

  function normalizeFitIdentity(raw) {
    if (raw.fit_identity !== undefined && raw.fit_identity !== null && raw.fit_identity !== '') {
      return roundHalf(raw.fit_identity);
    }
    // Seamless migration from earlier split suitability + identity fields
    const s = roundHalf(raw.suitability ?? 0);
    const i = roundHalf(raw.identity ?? 0);
    if (s > 0 && i > 0) return roundHalf((s + i) / 2);
    return i > 0 ? i : s;
  }

  function normalizeCandidate(raw) {
    const type = raw.type === 'original' ? 'original' : 'cover';
    const passion = normalizePassion(raw.passion);
    const os = round1(clamp(0, 5, raw.market_os ?? raw.auto_os ?? 3.0));
    const cn = round1(clamp(0, 5, raw.market_cn ?? raw.auto_cn ?? 2.8));
    const autoOs = round1(clamp(0, 5, raw.auto_os ?? os));
    const autoCn = round1(clamp(0, 5, raw.auto_cn ?? cn));
    const origins = type === 'original' ? [] : normalizeOrigins(raw.origins, raw.origin);
    const base = {
      id: raw.id || makeId(type === 'original' ? 'orig' : 'cand'),
      type,
      radar_entity_id: raw.radar_entity_id || '',
      title: String(raw.title || (type === 'original' ? 'Untitled Original' : 'Untitled Song')).trim(),
      artist: String(raw.artist || (type === 'original' ? '!NVOLUTION Original' : 'Unknown Artist')).trim(),
      tie_in: String(raw.tie_in || '').trim(),
      origins,
      fan_requests: type === 'original' ? 0 : Math.max(0, Math.round(Number(raw.fan_requests || (origins.includes('fan') ? 1 : 0)))),
      market_os: os,
      market_cn: cn,
      auto_os: autoOs,
      auto_cn: autoCn,
      market_manual: Boolean(raw.market_manual),
      market_source: String(raw.market_source || 'Manual / 手动评分'),
      market_breakdown: String(raw.market_breakdown || ''),
      fit_identity: normalizeFitIdentity(raw),
      hype: roundHalf(raw.hype ?? 0),
      feasibility: roundHalf(raw.feasibility ?? 0),
      passion,
      hl_violins: Boolean(raw.hl_violins),
      hl_vocals: Boolean(raw.hl_vocals),
      hl_choreo: Boolean(raw.hl_choreo),
      bonus_sheets: type === 'original' ? false : Boolean(raw.bonus_sheets),
      bonus_sequel: type === 'original' ? false : Boolean(raw.bonus_sequel),
      bonus_gap: type === 'original' ? false : Boolean(raw.bonus_gap),
      bottleneck: String(raw.bottleneck || ''),
      youtube_url: sanitizeExternalUrl(raw.youtube_url),
      notes: String(raw.notes || ''),
      comments: normalizeComments(raw.comments),
    };
    if (type === 'original') {
      base.original = normalizeOriginalMeta(raw.original);
    }
    return base;
  }

  function scoreCandidate(song) {
    const fitId = Number(song.fit_identity) || 0;
    const hype = Number(song.hype) || 0;
    const feas = Number(song.feasibility) || 0;
    const ratedCoreCount = [fitId, hype, feas].filter((v) => v > 0).length;

    if (isOriginalSong(song)) {
      const excludeIds = getCreditedAuthorIds(song);
      const pStats = computePassionStats(song.passion, excludeIds);
      const w = ORIGINAL_SCORING_MODE.w;
      let weightedSum = 0;
      let activeWeight = 0;
      if (pStats.count > 0) { weightedSum += pStats.ratio * w.passion; activeWeight += w.passion; }
      if (fitId > 0) { weightedSum += clamp(0, 1, fitId / 5) * w.fit_identity; activeWeight += w.fit_identity; }
      if (hype > 0) { weightedSum += clamp(0, 1, hype / 5) * w.hype; activeWeight += w.hype; }
      const isUnrated = activeWeight === 0 && feas === 0;
      const desirability = activeWeight > 0 ? round1((weightedSum / activeWeight) * 100) : null;
      const feasMult = computeFeasibilityMultiplier(feas, ORIGINAL_SCORING_MODE);
      const total100 =
        desirability === null
          ? null
          : round1(clamp(0, 100, desirability * feasMult.mult));

      let tierKey = 'orig_polish';
      if (isUnrated || desirability === null) {
        tierKey = 'tbd';
      } else if (fitId > 0 && fitId <= 1) {
        tierKey = 'warn';
      } else if (total100 >= 70 && (feas === 0 || feas >= 3)) {
        tierKey = 'orig_priority';
      } else if (desirability >= 68 && feas > 0 && feas < 3) {
        tierKey = 'orig_big';
      }

      return {
        isOriginal: true,
        os: 0,
        cn: 0,
        cnHalf: 0,
        rawMarket75: 0,
        normMarket5: 0,
        displayMarket: 0,
        displayMarketMax: 0,
        marketRatio: 0,
        passion: pStats,
        desirability,
        feasMult,
        bonusPts: 0,
        isUnrated: isUnrated || desirability === null,
        ratedCoreCount,
        total100,
        tierKey,
        tier: TIER_META[tierKey],
        quadX: desirability !== null ? desirability : 50,
        quadY: feasMult.effFeas,
      };
    }

    const mode = GIG_MODES[state.gigMode] || GIG_MODES.passion;
    const os = clamp(0, 5, song.market_os);
    const cn = clamp(0, 5, song.market_cn);
    const cnHalf = round1(cn * 0.5);
    const rawMarket75 = round1(os + cn * 0.5); // 0 - 7.5
    const normMarket5 = round1(rawMarket75 / 1.5); // 0 - 5.0

    const effMarket = os * mode.osFactor + cn * mode.cnFactor;
    const marketRatio = clamp(0, 1, effMarket / mode.marketDenom);

    const pStats = computePassionStats(song.passion);
    const isUnrated = ratedCoreCount === 0 && pStats.count === 0;

    // Stage 1: Desirability Score (0 - 100) across 4 orthogonal pillars
    const w = mode.w;
    let desirability = null;
    if (!isUnrated) {
      let weightedSum = marketRatio * w.market;
      let activeWeight = w.market;
      if (pStats.count > 0) { weightedSum += pStats.ratio * w.passion; activeWeight += w.passion; }
      if (fitId > 0) { weightedSum += clamp(0, 1, fitId / 5) * w.fit_identity; activeWeight += w.fit_identity; }
      if (hype > 0) { weightedSum += clamp(0, 1, hype / 5) * w.hype; activeWeight += w.hype; }
      desirability = round1((weightedSum / Math.max(activeWeight, 1)) * 100);
    }

    // Stage 2: Convex Feasibility Discount Multiplier + Objective Priority Bonuses (+2 each, max +6)
    const feasMult = computeFeasibilityMultiplier(feas, mode);
    const bonusPts =
      (song.bonus_sheets ? 2 : 0) +
      (song.bonus_sequel ? 2 : 0) +
      (song.bonus_gap ? 2 : 0);

    const total100 =
      desirability === null
        ? null
        : round1(clamp(0, 100, desirability * feasMult.mult + bonusPts));

    const displayMarket = state.marketScale === 'norm5' ? normMarket5 : rawMarket75;
    const displayMarketMax = state.marketScale === 'norm5' ? 5.0 : 7.5;

    // Action Tiers recalibrated for Desirability x Feasibility Discount model
    let tierKey = 'park';
    if (isUnrated) {
      tierKey = 'tbd';
    } else if ((fitId > 0 && fitId <= 1) || (feas > 0 && feas <= 1)) {
      tierKey = 'warn';
    } else if (total100 >= 70 && (feas === 0 || feas >= 3)) {
      tierKey = 'lock';
    } else if (desirability >= 68 && feas > 0 && feas < 3) {
      tierKey = 'challenge';
    } else if (total100 >= 58 && feas >= 4) {
      tierKey = 'quick';
    } else if (total100 >= 58) {
      tierKey = 'contend';
    }

    // 2D Quadrant axes:
    // X = Desirability (0 - 100), Y = Feasibility (1 - 5; neutral 3.0 if TBD)
    const quadX = desirability !== null ? desirability : round1(marketRatio * 100);
    const quadY = feasMult.effFeas;

    return {
      isOriginal: false,
      os,
      cn,
      cnHalf,
      rawMarket75,
      normMarket5,
      displayMarket,
      displayMarketMax,
      marketRatio,
      passion: pStats,
      desirability,
      feasMult,
      bonusPts,
      isUnrated,
      ratedCoreCount,
      total100,
      tierKey,
      tier: TIER_META[tierKey],
      quadX,
      quadY,
    };
  }

  function getPoolCandidates(poolType = state.poolType) {
    const target = poolType === 'original' ? 'original' : 'cover';
    return state.candidates.filter((c) => (isOriginalSong(c) ? 'original' : 'cover') === target);
  }

  // --- Shared IP / Franchise Color Tagging & Grouping ---
  const IP_SERIES_DEFS = [
    {
      id: 'kalafina',
      emoji: '🌙',
      label: 'Kalafina / 梶浦',
      fullLabel: 'Kalafina / Yuki Kajiura (招牌线)',
      color: '#a855f7',
      bg: 'rgba(168, 85, 247, 0.15)',
      text: '#d8b4fe',
      alwaysShow: true,
      re: /kalafina|fictionjunction|yuki kajiura|梶浦/i,
    },
    {
      id: 'aot',
      emoji: '⚔️',
      label: 'AoT / 巨人',
      fullLabel: 'Attack on Titan / 进击的巨人',
      color: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.14)',
      text: '#fca5a5',
      re: /attack on titan|進撃の巨人|进击的巨人|youseebiggirl|vogel im|akuma no ko|美しき残酷な世界/i,
    },
    {
      id: 'oshi_no_ko',
      emoji: '⭐',
      label: 'Oshi no Ko / 推子',
      fullLabel: 'Oshi no Ko / 我推的孩子',
      color: '#ec4899',
      bg: 'rgba(236, 72, 153, 0.15)',
      text: '#f9a8d4',
      re: /oshi no ko|推しの子|我推|サインはb|b小町/i,
    },
    {
      id: 'ave_mujica',
      emoji: '🎭',
      label: 'Ave Mujica',
      fullLabel: 'Ave Mujica / BanG Dream!',
      color: '#e11d48',
      bg: 'rgba(225, 29, 72, 0.15)',
      text: '#fda4af',
      re: /ave mujica|mygo|bang dream|roselia/i,
    },
    {
      id: 'kon',
      emoji: '🎸',
      label: 'K-ON!',
      fullLabel: 'K-ON! / 轻音少女',
      color: '#f97316',
      bg: 'rgba(249, 115, 22, 0.15)',
      text: '#fdba74',
      re: /k-on|ho-kago tea time|放課後ティータイム|放课后茶会|けいおん/i,
    },
    {
      id: 'shugo_chara',
      emoji: '🥚',
      label: 'Shugo Chara / Buono!',
      fullLabel: 'Shugo Chara! / Buono! (守护甜心)',
      color: '#f472b6',
      bg: 'rgba(244, 114, 182, 0.15)',
      text: '#fbcfe8',
      re: /shugo chara|しゅごキャラ|守护甜心|buono!/i,
    },
    {
      id: 'mili',
      emoji: '🕯️',
      label: 'Mili',
      fullLabel: 'Mili',
      color: '#14b8a6',
      bg: 'rgba(20, 184, 166, 0.15)',
      text: '#5eead4',
      re: /\bmili\b/i,
    },
    {
      id: 'supercell',
      emoji: '🌌',
      label: 'supercell',
      fullLabel: 'supercell / ryo',
      color: '#38bdf8',
      bg: 'rgba(56, 189, 248, 0.15)',
      text: '#7dd3fc',
      re: /\bsupercell\b/i,
    },
    {
      id: 'honeyworks',
      emoji: '🎀',
      label: 'HoneyWorks',
      fullLabel: 'HoneyWorks 系',
      color: '#fb7185',
      bg: 'rgba(251, 113, 133, 0.15)',
      text: '#fecdd3',
      re: /honeyworks|takane no nadeshiko|高嶺のなでしこ/i,
    },
    {
      id: 'steins_gate',
      emoji: '⏳',
      label: 'Steins;Gate',
      fullLabel: 'Steins;Gate / 命运石之门',
      color: '#22c55e',
      bg: 'rgba(34, 197, 94, 0.15)',
      text: '#86efac',
      re: /steins;?\s*gate|gate of steiner|hacking to the gate/i,
    },
  ];
  const IP_SERIES_BY_ID = Object.fromEntries(IP_SERIES_DEFS.map((d) => [d.id, d]));

  function detectSongSeries(song) {
    if (!song || isOriginalSong(song)) return null;
    const hay = `${song.title || ''} ${song.artist || ''} ${song.tie_in || ''}`;
    for (const def of IP_SERIES_DEFS) {
      if (def.re.test(hay)) return def;
    }
    return null;
  }

  function getActiveSeriesStats(coverPool) {
    const counts = {};
    let standaloneCount = 0;
    coverPool.forEach((c) => {
      const s = detectSongSeries(c);
      if (s) counts[s.id] = (counts[s.id] || 0) + 1;
      else standaloneCount += 1;
    });
    const activeDefs = IP_SERIES_DEFS.filter((d) => (counts[d.id] || 0) >= 2 || (d.alwaysShow && (counts[d.id] || 0) >= 1));
    const activeIdSet = new Set(activeDefs.map((d) => d.id));
    // Re-count singletons that matched a non-active series as standalone
    coverPool.forEach((c) => {
      const s = detectSongSeries(c);
      if (s && !activeIdSet.has(s.id)) standaloneCount += 1;
    });
    return { activeDefs, activeIdSet, counts, standaloneCount };
  }

  function hasMemberRatedPassion(song, memberId) {
    if (!song || !memberId || !song.passion || typeof song.passion !== 'object') return false;
    return Object.prototype.hasOwnProperty.call(song.passion, memberId) && Number.isFinite(Number(song.passion[memberId]));
  }

  function getSortedCandidates(applyFilter = true, poolType = state.poolType) {
    const target = poolType === 'original' ? 'original' : 'cover';
    const fullPool = getPoolCandidates(target);
    let list = fullPool;
    if (applyFilter) {
      if (target === 'cover' && state.originFilter !== 'all') {
        list = list.filter((c) => Array.isArray(c.origins) && c.origins.includes(state.originFilter));
      } else if (target === 'original' && state.stageFilter !== 'all') {
        list = list.filter((c) => c.original && c.original.stage === state.stageFilter);
      }
      if (target === 'cover' && state.seriesFilter !== 'all') {
        const { activeIdSet } = getActiveSeriesStats(fullPool);
        if (state.seriesFilter === 'standalone') {
          list = list.filter((c) => {
            const s = detectSongSeries(c);
            return !s || !activeIdSet.has(s.id);
          });
        } else {
          list = list.filter((c) => {
            const s = detectSongSeries(c);
            return s && s.id === state.seriesFilter;
          });
        }
      }
      if (state.onlyMyUnrated && state.authorId) {
        list = list.filter((c) => !hasMemberRatedPassion(c, state.authorId));
      }
    }
    return list
      .map((c) => ({ song: c, metrics: scoreCandidate(c) }))
      .sort((a, b) => {
        if (a.metrics.isUnrated !== b.metrics.isUnrated) return a.metrics.isUnrated ? 1 : -1;
        if (a.metrics.total100 !== null && b.metrics.total100 !== null && b.metrics.total100 !== a.metrics.total100) {
          return b.metrics.total100 - a.metrics.total100;
        }
        const pa = a.metrics.passion.blended ?? -1;
        const pb = b.metrics.passion.blended ?? -1;
        if (pb !== pa) return pb - pa;
        if (target === 'original') {
          const sa = getOriginalStageMeta(a.song.original && a.song.original.stage).index;
          const sb = getOriginalStageMeta(b.song.original && b.song.original.stage).index;
          if (sb !== sa) return sb - sa;
        } else if (b.metrics.marketRatio !== a.metrics.marketRatio) {
          return b.metrics.marketRatio - a.metrics.marketRatio;
        }
        return a.song.title.localeCompare(b.song.title);
      });
  }

  function getSelectedSong() {
    const pool = getPoolCandidates(state.poolType);
    if (!pool.length) {
      state.selectedId = null;
      return null;
    }
    const found = pool.find((c) => c.id === state.selectedId);
    if (found) {
      state.lastSelectedByPool[state.poolType] = found.id;
      return found;
    }
    const rememberedId = state.lastSelectedByPool[state.poolType];
    const remembered = rememberedId ? pool.find((c) => c.id === rememberedId) : null;
    if (remembered) {
      state.selectedId = remembered.id;
      return remembered;
    }
    const sorted = getSortedCandidates(false, state.poolType);
    state.selectedId = sorted[0] ? sorted[0].song.id : null;
    state.lastSelectedByPool[state.poolType] = state.selectedId;
    return sorted[0] ? sorted[0].song : null;
  }

  function switchPoolType(newType) {
    const next = newType === 'original' ? 'original' : 'cover';
    if (state.poolType === next) return;
    if (state.selectedId) {
      state.lastSelectedByPool[state.poolType] = state.selectedId;
    }
    state.poolType = next;
    state.selectedId = state.lastSelectedByPool[next] || null;
    renderAll();
  }

  // --- Real !NVOLUTION Band Candidate List (8 Songs) ---
  function buildStarterCandidates() {
    const entities = (state.snapshot && state.snapshot.entities) || [];
    const byId = new Map(entities.map((e) => [e.entity_id, e]));

    const specs = [
      {
        id: 'band-rhapsody-of-blue-sky',
        entityId: '',
        fallback: {
          title: 'Rhapsody of Blue Sky (青空のラプソディ)',
          artist: 'fhána',
          tie_in: "Miss Kobayashi's Dragon Maid (OP1)",
          os: 4.0,
          cn: 4.2,
          src: 'Initial Estimate / 点击 ↺ Auto 实时测算',
          breakdown: 'New Rynaldo pitch — click ↺ Auto to live-score via AniList & Apple iTunes AU/JP',
        },
        origins: ['member'],
        suitability: 0,
        identity: 0,
        hype: 0,
        feasibility: 0,
        votes: [],
        bottleneck: '',
        notes: 'Rynaldo pick — brand-new candidate awaiting band votes & evaluation.',
        comments: [
          {
            id: 'cmt-rhapsody-1',
            author: 'rynaldo',
            text: 'Rynaldo pick — new song, not yet voted or evaluated by the band.',
            date: '2026',
          },
        ],
      },
      {
        id: 'band-being-low-as-dirt',
        entityId: '',
        fallback: {
          title: "Being low as dirt, taking what's important from me",
          artist: 'TUYU (ツユ)',
          tie_in: 'J-Rock / TUYU',
          os: 3.8,
          cn: 4.1,
          src: '2024 Sheet Pop 4/5 · 点 ↺ Auto 实时测算',
          breakdown: 'Legacy 2024 Popularity: 4/5 · Click ↺ Auto to live-score via iTunes AU/JP',
        },
        origins: ['member'],
        suitability: 3.5,
        identity: 0,
        hype: 2,
        feasibility: 1.5,
        votes: ['eunice', 'justin', 'rynaldo', 'chloe'],
        bonus_sheets: true,
        bottleneck: 'Keyboard',
        notes: 'Justin has the piano part transcribed already.',
        comments: [
          {
            id: 'cmt-tuyu-1',
            author: 'justin',
            text: 'We can hold the monopoly for this song, no other band has attempted it because its hard, no sheets exist for piano. (Justin has piano part transcribed already.)',
            date: '2024',
          },
        ],
      },
      {
        id: 'band-pretender',
        entityId: 'song-pretender',
        fallback: {
          title: 'Pretender',
          artist: 'Official HIGE DANdism',
          tie_in: 'J-Pop Classic / Confidence Man JP',
          os: 4.3,
          cn: 4.6,
          src: '2024 Sheet Pop 5/5',
          breakdown: 'Hydrates live from Trend Radar Snapshot (song-pretender)',
        },
        origins: ['popular', 'member'],
        suitability: 4,
        identity: 0,
        hype: 3,
        feasibility: 4,
        votes: ['justin', 'rynaldo', 'donggua', 'chloe'],
        bottleneck: '',
        notes: '2024 Sheet scores: Feasibility 4, Lineup Fit 4, Crowd Hype 3, Legacy Pop 5.',
        comments: [],
      },
      {
        id: 'band-gate-of-steiner',
        entityId: '',
        fallback: {
          title: 'Gate of Steiner (S;G Zero)',
          artist: 'Takeshi Abo / Eri Sasaki',
          tie_in: 'Steins;Gate 0',
          os: 2.4,
          cn: 2.8,
          src: '2024 Sheet Pop 2/5 · 点 ↺ Auto 实时测算',
          breakdown: 'Legacy 2024 Popularity: 2/5 · Click ↺ Auto to live-score via AniList & iTunes AU/JP',
        },
        origins: ['member'],
        suitability: 3.5,
        identity: 0,
        hype: 2,
        feasibility: 4.5,
        votes: ['eunice', 'justin'],
        bottleneck: '',
        notes: '2024 Sheet scores: Feasibility 4.5, Lineup Fit 3.5, Crowd Hype 2, Legacy Pop 2.',
        comments: [
          {
            id: 'cmt-steiner-1',
            author: 'justin',
            text: "It's the other good song from Steins;Gate that hasn't been tainted by other bands yet.",
            date: '2024',
          },
        ],
      },
      {
        id: 'band-kawaikute-gomen',
        entityId: '',
        fallback: {
          title: '可愛くてごめん (Kawaikute Gomen)',
          artist: 'HoneyWorks feat. Capi',
          tie_in: 'Confession Executive Committee / Viral Hit',
          os: 4.3,
          cn: 4.7,
          src: '2024 Sheet Pop 5/5 · 点 ↺ Auto 实时测算',
          breakdown: 'Legacy 2024 Popularity: 5/5 · Click ↺ Auto to live-score via iTunes AU/JP',
        },
        origins: ['popular', 'member'],
        suitability: 4,
        identity: 0,
        hype: 4,
        feasibility: 4,
        votes: ['eunice', 'rynaldo', 'chloe', 'justin'],
        bottleneck: '',
        notes: '2024 Sheet scores: Feasibility 4, Lineup Fit 4, Crowd Hype 4, Legacy Pop 5.',
        comments: [],
      },
      {
        id: 'band-stone-cold',
        entityId: '',
        fallback: {
          title: '「stone cold」',
          artist: 'FictionJunction',
          tie_in: 'Sacred Seven (OP)',
          os: 3.2,
          cn: 3.8,
          src: '2024 Sheet Pop 4/5 · 点 ↺ Auto 实时测算',
          breakdown: 'Legacy 2024 Popularity: 4/5 · Click ↺ Auto to live-score via AniList & iTunes AU/JP',
        },
        origins: ['member'],
        suitability: 3,
        identity: 0,
        hype: 3,
        feasibility: 3,
        votes: ['eunice', 'gloria', 'chloe', 'rynaldo'],
        bottleneck: '',
        notes: '2024 Sheet scores: Feasibility 3, Lineup Fit 3, Crowd Hype 3, Legacy Pop 4.',
        comments: [],
      },
      {
        id: 'band-idol-yoasobi',
        entityId: 'song-idol',
        fallback: {
          title: 'Idol (アイドル)',
          artist: 'YOASOBI',
          tie_in: 'Oshi no Ko (OP1)',
          os: 4.8,
          cn: 4.8,
          src: 'Radar Auto / 雷达多维测算',
          breakdown: 'Hydrates live from Trend Radar Snapshot (song-idol)',
        },
        origins: ['popular', 'member'],
        suitability: 0,
        identity: 0,
        hype: 0,
        feasibility: 0,
        votes: [],
        bottleneck: '',
        notes: 'Chloe pick — awaiting band votes & evaluation.',
        comments: [
          {
            id: 'cmt-idol-1',
            author: 'chloe',
            text: 'Chloe pick — new candidate awaiting band votes & evaluation.',
            date: '2026',
          },
        ],
      },
      {
        id: 'band-moonfesta',
        entityId: '',
        fallback: {
          title: 'moonfesta (ムーンフェスタ)',
          artist: 'Kalafina',
          tie_in: 'Kalafina / Yuki Kajiura',
          os: 2.6,
          cn: 3.2,
          src: 'Initial Estimate / 点击 ↺ Auto 实时测算',
          breakdown: 'Kalafina 3-female-vocal track — click ↺ Auto to live-score via iTunes AU/JP',
        },
        origins: ['member'],
        suitability: 0,
        identity: 0,
        hype: 0,
        feasibility: 0,
        votes: [],
        bottleneck: '',
        notes: 'Kalafina candidate — awaiting band votes & evaluation.',
        comments: [],
      },
    ];

    const coverList = specs.map((sp) => {
      const ent = sp.entityId ? byId.get(sp.entityId) : null;
      const market = ent
        ? computeMarketFromRadarEntity(ent)
        : {
            market_os: sp.fallback.os,
            market_cn: sp.fallback.cn,
            auto_os: sp.fallback.os,
            auto_cn: sp.fallback.cn,
            market_source: sp.fallback.src,
            market_breakdown: sp.fallback.breakdown,
            has_sequel: Boolean(sp.bonus_sequel),
          };
      return normalizeCandidate({
        id: sp.id,
        radar_entity_id: ent ? ent.entity_id : sp.entityId,
        title: ent ? ent.canonical_title : sp.fallback.title,
        artist: ent ? ent.artist : sp.fallback.artist,
        tie_in: ent ? (ent.tie_in_title || ent.sub_category || sp.fallback.tie_in) : sp.fallback.tie_in,
        origins: sp.origins,
        fan_requests: sp.fan_requests || 0,
        ...market,
        suitability: sp.suitability,
        identity: sp.identity,
        hype: sp.hype,
        feasibility: sp.feasibility,
        votes: sp.votes,
        hl_violins: Boolean(sp.hl_violins),
        hl_vocals: Boolean(sp.hl_vocals),
        hl_choreo: Boolean(sp.hl_choreo),
        bonus_sheets: Boolean(sp.bonus_sheets),
        bonus_sequel: Boolean(sp.bonus_sequel || market.has_sequel),
        bonus_gap: Boolean(sp.bonus_gap),
        bottleneck: sp.bottleneck,
        notes: sp.notes,
        comments: sp.comments || [],
      });
    });
    return [...coverList, buildStarterOriginal()];
  }

  function buildStarterOriginal() {
    return normalizeCandidate({
      id: 'orig-three-angels',
      type: 'original',
      title: 'Three Angels',
      artist: '!NVOLUTION Original',
      tie_in: '',
      origins: [],
      fit_identity: 0,
      hype: 0,
      feasibility: 0,
      passion: {},
      original: {
        stage: 'demo',
        lead: 'rynaldo',
        bpm: '?',
        next_step: 'Local writing phase',
        next_due: '',
        stage_updated_at: '2026-12-14',
        drive_url: '',
        credits: { composer: [], lyricist: [], arranger: [] },
        debut_logs: [],
      },
    });
  }

  // --- Persistence, GitHub Cloud Sync (data/band-planner.json) & URL Hash Sharing ---
  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function base64ToUtf8(b64) {
    const clean = String(b64 || '').replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function serializeState() {
    return {
      v: 2,
      updated_at: new Date().toISOString(),
      updated_by: state.authorId || 'band',
      gigMode: state.gigMode,
      marketScale: state.marketScale,
      originals_initialized: Boolean(state.originalsInitialized || state.candidates.some(isOriginalSong)),
      candidates: state.candidates,
      setlist: state.setlist,
    };
  }

  function updateSaveStatusUI() {
    const pill = document.getElementById('save-status-pill');
    const topBtn = document.getElementById('btn-cloud-save');
    const drawerBtn = document.getElementById('btn-drawer-save');
    const metaEl = document.getElementById('cloud-meta-info');

    if (state.saving) {
      if (pill) {
        pill.textContent = '⏳ Saving...';
        pill.className = 'p-pill warn';
      }
      if (topBtn) topBtn.disabled = true;
      if (drawerBtn) drawerBtn.disabled = true;
      return;
    }

    if (topBtn) {
      topBtn.disabled = false;
      topBtn.innerHTML = state.dirty
        ? '💾 <span class="desktop-only">Save* / 保存*</span>'
        : '💾 <span class="desktop-only">Save / 保存</span>';
    }
    if (drawerBtn) drawerBtn.disabled = false;

    if (pill) {
      if (state.dirty) {
        pill.textContent = '● Unsaved / 未点保存';
        pill.className = 'p-pill warn';
      } else if (state.cloudSha) {
        pill.textContent = '✓ Cloud Synced / 已同步';
        pill.className = 'p-pill ok';
      } else {
        pill.textContent = 'Local / 本地模式';
        pill.className = 'p-pill';
      }
    }

    if (metaEl && state.cloudUpdatedAt) {
      const ts = state.cloudUpdatedAt.replace('T', ' ').slice(0, 16) + ' UTC';
      const who = state.cloudUpdatedBy ? formatAuthorLabel(state.cloudUpdatedBy) : '';
      metaEl.textContent = `Last GitHub save / 上次云端保存: ${ts}${who ? ` (${who})` : ''}`;
    }
  }

  function saveLocalState(markDirty = true) {
    if (markDirty) {
      state.dirty = true;
    } else {
      state.dirty = false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializeState()));
      localStorage.setItem(STORAGE_DIRTY_KEY, state.dirty ? '1' : '0');
    } catch (err) {
      console.warn('localStorage save failed:', err);
    }
    updateSaveStatusUI();
  }

  function encodeStateToHash(obj) {
    return utf8ToBase64(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeStateFromHash(b64url) {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    return JSON.parse(base64ToUtf8(b64 + pad));
  }

  function hydrateFromPayload(payload) {
    if (!payload || typeof payload !== 'object') return false;
    if (Array.isArray(payload.candidates)) {
      state.candidates = payload.candidates.map(normalizeCandidate);
    }
    const hasAnyOriginal = state.candidates.some(isOriginalSong);
    state.originalsInitialized = Boolean(payload.originals_initialized || hasAnyOriginal);
    if (!state.originalsInitialized) {
      state.candidates.push(buildStarterOriginal());
    }
    if (Array.isArray(payload.setlist)) {
      const candById = new Map(state.candidates.map((c) => [c.id, c]));
      state.setlist = payload.setlist.map((item) => {
        const linked = item.source !== 'repertoire' && item.songId ? candById.get(item.songId) : null;
        const isOrig = linked ? isOriginalSong(linked) : Boolean(item.isOriginal);
        const origMeta = linked && linked.original ? linked.original : null;
        return {
          uid: item.uid || makeId('slot'),
          songId: item.songId || '',
          title: linked ? linked.title : String(item.title || 'Untitled'),
          artist: linked ? linked.artist : String(item.artist || ''),
          source: item.source === 'repertoire' ? 'repertoire' : 'candidate',
          role: SETLIST_ROLES.some((r) => r.id === item.role) ? item.role : 'hype',
          os: linked ? linked.market_os : Number(item.os || 3.5),
          cn: linked ? linked.market_cn : Number(item.cn || 3.2),
          identity: linked ? linked.fit_identity : Number(item.identity || 3),
          feasibility: linked ? linked.feasibility : Number(item.feasibility || 4),
          hl_violins: linked ? linked.hl_violins : Boolean(item.hl_violins),
          hl_vocals: linked ? linked.hl_vocals : Boolean(item.hl_vocals),
          origins: isOrig ? [] : normalizeOrigins(linked ? linked.origins : item.origins, item.origin),
          youtube_url: sanitizeExternalUrl(linked ? linked.youtube_url : item.youtube_url),
          isOriginal: isOrig,
          stage: isOrig ? (origMeta ? origMeta.stage : (ORIGINAL_STAGE_MAP[item.stage] ? item.stage : 'demo')) : '',
          lead: isOrig ? (origMeta ? origMeta.lead : String(item.lead || '')) : '',
          bpm: isOrig ? (origMeta ? origMeta.bpm : String(item.bpm || '?')) : '',
          drive_url: isOrig ? sanitizeExternalUrl(origMeta ? origMeta.drive_url : item.drive_url) : '',
        };
      });
    }
    if (GIG_MODES[payload.gigMode]) state.gigMode = payload.gigMode;
    if (payload.marketScale === 'norm5' || payload.marketScale === 'raw75') {
      state.marketScale = payload.marketScale;
    }
    if (payload.updated_at) state.cloudUpdatedAt = String(payload.updated_at);
    if (payload.updated_by) state.cloudUpdatedBy = String(payload.updated_by);
    const sorted = getSortedCandidates(false, state.poolType);
    state.selectedId = sorted[0] ? sorted[0].song.id : null;
    state.lastSelectedByPool[state.poolType] = state.selectedId;
    return true;
  }

  function applyUrlWorkerParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      const w = (params.get('worker') || '').trim();
      if (w && /^https?:\/\//i.test(w)) {
        state.workerUrl = w.replace(/\/+$/, '');
        state.cloudMode = 'worker';
        localStorage.setItem(STORAGE_WORKER_URL, state.workerUrl);
        localStorage.setItem(STORAGE_CLOUD_MODE, 'worker');
      }
    } catch (_e) {}
  }

  function loadInitialState() {
    applyUrlWorkerParam();
    // 1. Shared URL hash takes priority if present
    const hash = window.location.hash || '';
    if (hash.startsWith('#state=')) {
      try {
        const parsed = decodeStateFromHash(hash.slice('#state='.length));
        if (hydrateFromPayload(parsed)) {
          saveLocalState(true);
          setSyncFeedback(
            `Loaded ${state.candidates.length} songs from shared link — click 💾 Save to push to GitHub! / 已从分享链接导入 ${state.candidates.length} 首歌，点 💾 保存即可同步到云端！`
          );
          return 'hash';
        }
      } catch (err) {
        console.warn('Invalid #state hash:', err);
      }
    }

    // 2. Saved localStorage state (kept if unsaved local draft exists, or as instant boot cache)
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (hydrateFromPayload(parsed) && state.candidates.length > 0) {
          return state.dirty ? 'dirty_local' : 'clean_local';
        }
      }
    } catch (err) {
      console.warn('localStorage load failed:', err);
    }
    return 'empty';
  }

  async function fetchCloudPlannerJson() {
    const workerUrl = state.workerUrl.trim().replace(/\/+$/, '');
    // 1. Cloudflare Worker GET (instant, no rate limit, returns sha + state)
    if (state.cloudMode === 'worker' && workerUrl) {
      try {
        const resp = await fetch(workerUrl, { cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.ok && data.state) {
            return { sha: data.sha || '', state: data.state, source: 'worker' };
          }
        }
      } catch (err) {
        console.warn('Worker GET fallback to GitHub API:', err);
      }
    }

    // 2. GitHub Contents API directly (zero CDN lag vs GitHub Pages; works unauthenticated on public repo)
    try {
      const headers = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      };
      if (state.ghToken.trim()) {
        headers.Authorization = `Bearer ${state.ghToken.trim()}`;
      }
      const apiUrl = `https://api.github.com/repos/${GITHUB_REPO}/contents/${GITHUB_FILE_PATH}?ref=${GITHUB_BRANCH}&t=${Date.now()}`;
      const resp = await fetch(apiUrl, { headers, cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        const parsed = JSON.parse(base64ToUtf8(data.content || ''));
        return { sha: data.sha || '', state: parsed, source: 'github_api' };
      }
    } catch (err) {
      console.warn('GitHub Contents API GET fallback to static file:', err);
    }

    // 3. Static relative file fallback (data/band-planner.json)
    try {
      const resp = await fetch(`${GITHUB_FILE_PATH}?t=${Date.now()}`, { cache: 'no-store' });
      if (resp.ok) {
        const parsed = await resp.json();
        return { sha: '', state: parsed, source: 'static' };
      }
    } catch (err) {
      console.warn('Static data/band-planner.json fetch failed:', err);
    }
    return null;
  }

  async function loadCloudPlannerState(forceReplace = false) {
    const cloud = await fetchCloudPlannerJson();
    if (!cloud || !cloud.state) {
      if (!state.candidates.length) {
        state.candidates = buildStarterCandidates();
        const sorted = getSortedCandidates(false);
        state.selectedId = sorted[0] ? sorted[0].song.id : null;
        saveLocalState(false);
      }
      updateSaveStatusUI();
      renderAll();
      return false;
    }

    state.cloudSha = cloud.sha || state.cloudSha;

    // Keep user's unsaved local draft on initial load unless they explicitly clicked Reload Cloud
    if (!forceReplace && state.dirty && state.candidates.length > 0) {
      updateSaveStatusUI();
      setSyncFeedback(
        'Kept your unsaved local edits. Click 💾 Save to push to GitHub, or ↻ Reload Cloud to pull latest. / 保留了你本地未上传的修改：点 💾 保存到云端，或点 ↻ 拉取云端最新。'
      );
      return true;
    }

    hydrateFromPayload(cloud.state);
    saveLocalState(false);
    renderAll();
    if (forceReplace) {
      setSyncFeedback(
        `Reloaded ${state.candidates.length} songs from GitHub (data/band-planner.json)! / 已从 GitHub 拉取最新 ${state.candidates.length} 首候选曲！`
      );
    }
    return true;
  }

  async function saveToCloud(forceOverwrite = false) {
    // Sync inputs from drawer before saving
    syncCloudInputsToState();

    const mode = state.cloudMode;
    const workerUrl = state.workerUrl.trim().replace(/\/+$/, '');
    const pin = state.bandPin.trim();
    const ghToken = state.ghToken.trim();

    if (mode === 'worker' && !workerUrl) {
      document.getElementById('sync-drawer')?.classList.add('open');
      setSyncFeedback(
        'Enter the Cloudflare Worker URL to save to GitHub! / 请先填写 Cloudflare Worker 地址！',
        true
      );
      document.getElementById('cloud-worker-url')?.focus();
      return;
    }
    if (mode === 'github' && !ghToken) {
      document.getElementById('sync-drawer')?.classList.add('open');
      setSyncFeedback(
        'Paste a GitHub Fine-Grained Token (scoped ONLY to band_involution Contents R/W) to save! / 请先粘贴仅限本仓库读写权限的 GitHub Token！',
        true
      );
      document.getElementById('cloud-gh-token')?.focus();
      return;
    }

    state.saving = true;
    updateSaveStatusUI();
    setSyncFeedback('Saving to GitHub data/band-planner.json... / 正在保存到 GitHub 云端...');

    const payloadState = serializeState();
    const authorMember = MEMBERS.find((m) => m.id === state.authorId);
    const authorName = authorMember ? authorMember.name : 'band';

    try {
      if (mode === 'worker') {
        const resp = await fetch(workerUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pin,
            sha: state.cloudSha || undefined,
            force: Boolean(forceOverwrite),
            author: authorName,
            state: payloadState,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.status === 409 && data.conflict) {
          state.saving = false;
          updateSaveStatusUI();
          const reload = window.confirm(
            'Another bandmate saved newer changes to GitHub while your page was open!\n\nClick OK to reload their latest version (recommended), or Cancel to keep your edits.\n\n有队友刚保存了更新版本！点「确定」先拉取队友最新数据（推荐），点「取消」保留你当前页面内容。'
          );
          if (reload) {
            if (data.latest_state) {
              state.cloudSha = data.latest_sha || '';
              hydrateFromPayload(data.latest_state);
              saveLocalState(false);
              renderAll();
            } else {
              await loadCloudPlannerState(true);
            }
            setSyncFeedback('Reloaded bandmate’s latest version! Please re-apply your edits & Save. / 已拉取队友最新版，请补上你的修改后再点保存。');
          } else {
            const force = window.confirm(
              'Force overwrite GitHub with your version? / 确定要用你的版本强行覆盖云端吗？'
            );
            if (force) await saveToCloud(true);
          }
          return;
        }
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || `Worker HTTP ${resp.status}`);
        }
        state.cloudSha = data.sha || state.cloudSha;
        state.cloudUpdatedAt = payloadState.updated_at;
        state.cloudUpdatedBy = state.authorId;
        state.saving = false;
        saveLocalState(false);
        setSyncFeedback(
          `Saved ${state.candidates.length} songs to GitHub (data/band-planner.json)! Everyone sees this immediately. / 已保存 ${state.candidates.length} 首歌到 GitHub 云端，全队打开即同步！`
        );
        return;
      }

      // Direct GitHub Contents API mode (Fine-Grained PAT scoped only to band_involution Contents R/W)
      const apiUrl = `https://api.github.com/repos/${GITHUB_REPO}/contents/${GITHUB_FILE_PATH}`;
      const ghHeaders = {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${ghToken}`,
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      };

      // Check latest remote SHA first for safe conflict detection
      let remoteSha = state.cloudSha;
      const headResp = await fetch(`${apiUrl}?ref=${GITHUB_BRANCH}&t=${Date.now()}`, {
        headers: ghHeaders,
        cache: 'no-store',
      });
      if (headResp.ok) {
        const headData = await headResp.json();
        if (state.cloudSha && headData.sha && headData.sha !== state.cloudSha && !forceOverwrite) {
          state.saving = false;
          updateSaveStatusUI();
          const reload = window.confirm(
            'Another bandmate saved newer changes to GitHub!\n\nClick OK to reload latest (recommended), or Cancel to overwrite.\n\n有队友刚保存了新版！点「确定」先拉取最新（推荐），点「取消」决定是否覆盖。'
          );
          if (reload) {
            await loadCloudPlannerState(true);
            return;
          }
          if (!window.confirm('Force overwrite GitHub with your version? / 确定强行覆盖云端吗？')) {
            return;
          }
        }
        remoteSha = headData.sha || remoteSha;
      }

      const prettyJson = `${JSON.stringify(payloadState, null, 2)}\n`;
      const putBody = {
        message: `chore(planner): update ratings & comments by ${authorName}`,
        content: utf8ToBase64(prettyJson),
        branch: GITHUB_BRANCH,
      };
      if (remoteSha) putBody.sha = remoteSha;

      const putResp = await fetch(apiUrl, {
        method: 'PUT',
        headers: ghHeaders,
        body: JSON.stringify(putBody),
      });
      const putData = await putResp.json().catch(() => ({}));
      if (!putResp.ok) {
        throw new Error(putData.message || `GitHub PUT HTTP ${putResp.status}`);
      }

      state.cloudSha = (putData.content && putData.content.sha) || remoteSha;
      state.cloudUpdatedAt = payloadState.updated_at;
      state.cloudUpdatedBy = state.authorId;
      state.saving = false;
      saveLocalState(false);
      setSyncFeedback(
        `Committed ${state.candidates.length} songs to GitHub (data/band-planner.json)! / 已提交保存 ${state.candidates.length} 首歌到 GitHub 云端！`
      );
    } catch (err) {
      state.saving = false;
      updateSaveStatusUI();
      setSyncFeedback(`Save failed: ${err.message} / 保存失败，请检查链接、口令或 Token 权限`, true);
      document.getElementById('sync-drawer')?.classList.add('open');
    }
  }

  function syncCloudInputsToState() {
    const modeSel = document.getElementById('cloud-mode-select');
    const wInput = document.getElementById('cloud-worker-url');
    const pInput = document.getElementById('cloud-band-pin');
    const tInput = document.getElementById('cloud-gh-token');
    const aSel = document.getElementById('cloud-author-select');
    if (modeSel) {
      state.cloudMode = modeSel.value === 'github' ? 'github' : 'worker';
      localStorage.setItem(STORAGE_CLOUD_MODE, state.cloudMode);
    }
    if (wInput) {
      state.workerUrl = wInput.value.trim() || DEFAULT_WORKER_URL;
      localStorage.setItem(STORAGE_WORKER_URL, state.workerUrl);
    }
    if (pInput) {
      state.bandPin = pInput.value.trim();
      localStorage.setItem(STORAGE_BAND_PIN, state.bandPin);
    }
    if (tInput) {
      state.ghToken = tInput.value.trim();
      localStorage.setItem(STORAGE_GH_TOKEN, state.ghToken);
    }
    if (aSel && aSel.value) {
      state.authorId = aSel.value;
      localStorage.setItem(STORAGE_AUTHOR, state.authorId);
    }
  }

  function setActiveMember(memberId, shouldRender = true) {
    const valid = MEMBERS.some((m) => m.id === memberId) ? memberId : 'eunice';
    state.authorId = valid;
    localStorage.setItem(STORAGE_AUTHOR, valid);
    const poolSel = document.getElementById('pool-active-member');
    if (poolSel && poolSel.value !== valid) poolSel.value = valid;
    const cloudSel = document.getElementById('cloud-author-select');
    if (cloudSel && cloudSel.value !== valid) cloudSel.value = valid;
    const cmtAuthor = document.getElementById('ed-comment-author');
    if (cmtAuthor && cmtAuthor.value !== valid) cmtAuthor.value = valid;
    if (shouldRender) renderCandidateList();
  }

  function initCloudConfigUI() {
    const authorSel = document.getElementById('cloud-author-select');
    if (authorSel && authorSel.options.length === 0) {
      authorSel.innerHTML = MEMBERS.map(
        (m) => `<option value="${m.id}">${m.emoji} Save as ${escapeHtml(m.name)}</option>`
      ).join('');
      authorSel.value = MEMBERS.some((m) => m.id === state.authorId) ? state.authorId : 'eunice';
      state.authorId = authorSel.value;
    }
    const poolMemberSel = document.getElementById('pool-active-member');
    if (poolMemberSel && poolMemberSel.options.length === 0) {
      poolMemberSel.innerHTML = MEMBERS.map(
        (m) => `<option value="${m.id}">${m.emoji} ${escapeHtml(m.name)}</option>`
      ).join('');
      poolMemberSel.value = state.authorId;
    }
    const modeSel = document.getElementById('cloud-mode-select');
    const wRow = document.getElementById('cloud-worker-row');
    const gRow = document.getElementById('cloud-github-row');
    const wInput = document.getElementById('cloud-worker-url');
    const pInput = document.getElementById('cloud-band-pin');
    const tInput = document.getElementById('cloud-gh-token');

    if (modeSel) modeSel.value = state.cloudMode;
    if (wInput) wInput.value = state.workerUrl;
    if (pInput) pInput.value = state.bandPin;
    if (tInput) tInput.value = state.ghToken;

    const toggleRows = () => {
      const isGh = (modeSel ? modeSel.value : state.cloudMode) === 'github';
      if (wRow) wRow.style.display = isGh ? 'none' : 'flex';
      if (gRow) gRow.style.display = isGh ? 'flex' : 'none';
    };
    toggleRows();
    modeSel?.addEventListener('change', () => {
      syncCloudInputsToState();
      toggleRows();
    });
  }

  // --- Load Radar Snapshot (174-song DB + songs.html repertoire) ---
  async function loadRadarSnapshot() {
    const pill = document.getElementById('radar-sync-pill');
    try {
      const resp = await fetch('data/radar-snapshot.json', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.snapshot = await resp.json();
      const entities = state.snapshot.entities || [];
      const songCount = entities.filter((e) => e.item_type === 'song').length;
      if (pill) {
        pill.textContent = `Radar Ready (${songCount} songs)`;
        pill.className = 'p-pill ok';
      }

      // Refresh auto market scores for radar-linked candidates that haven't been manually overridden
      const byId = new Map(entities.map((e) => [e.entity_id, e]));
      let refreshed = false;
      state.candidates.forEach((c) => {
        if (c.radar_entity_id && byId.has(c.radar_entity_id)) {
          const m = computeMarketFromRadarEntity(byId.get(c.radar_entity_id));
          c.auto_os = m.auto_os;
          c.auto_cn = m.auto_cn;
          c.market_breakdown = m.market_breakdown;
          if (!c.market_manual) {
            c.market_os = m.market_os;
            c.market_cn = m.market_cn;
            c.market_source = m.market_source;
          }
          refreshed = true;
        }
      });

      if (!state.candidates.length) {
        state.candidates = buildStarterCandidates();
        const sorted = getSortedCandidates(false);
        state.selectedId = sorted[0] ? sorted[0].song.id : null;
        saveLocalState(false);
      } else if (refreshed) {
        saveLocalState(state.dirty);
      }

      populateRepertoireDropdown();
      renderAll();
    } catch (err) {
      console.warn('Radar snapshot load failed, using offline fallback:', err);
      if (pill) {
        pill.textContent = 'Offline Mode / 离线模式';
        pill.className = 'p-pill warn';
      }
      if (!state.candidates.length) {
        state.candidates = buildStarterCandidates();
        const sorted = getSortedCandidates(false);
        state.selectedId = sorted[0] ? sorted[0].song.id : null;
        saveLocalState();
      }
      renderAll();
    }
  }

  function populateRepertoireDropdown() {
    const sel = document.getElementById('sel-add-repertoire');
    if (!sel) return;
    const tracks = (state.snapshot && state.snapshot.repertoire_tracks) || [];
    const opts = ['<option value="">＋ Add from songs.html / 导入已会曲目...</option>'];
    tracks.forEach((tr, idx) => {
      const label = `${tr.title}${tr.jp_or_alt ? ` (${tr.jp_or_alt})` : ''} — ${tr.artist || tr.origin || ''}`;
      opts.push(`<option value="${idx}">${escapeHtml(label)}</option>`);
    });
    sel.innerHTML = opts.join('');
  }

  // --- Live External Search & Auto Market Scorer (AniList + Jikan + Apple iTunes AU & JP JSONP) ---
  function fetchItunesJsonp(term, country = 'au', limit = 8, timeoutMs = 5500) {
    return new Promise((resolve) => {
      const cbName = `__plannerItunes_${country}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
      const script = document.createElement('script');
      let done = false;
      const cleanup = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { delete window[cbName]; } catch (_e) { window[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      };
      const timer = setTimeout(() => { cleanup(); resolve([]); }, timeoutMs);
      window[cbName] = (data) => {
        cleanup();
        resolve((data && Array.isArray(data.results)) ? data.results : []);
      };
      script.onerror = () => { cleanup(); resolve([]); };
      script.src =
        `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song` +
        `&country=${encodeURIComponent(country)}&limit=${limit}&callback=${cbName}`;
      document.head.appendChild(script);
    });
  }

  async function fetchAniListMatch(query) {
    const gql = `
      query ($search: String) {
        Page(page: 1, perPage: 4) {
          media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
            id
            idMal
            popularity
            averageScore
            trending
            status
            title { romaji english native }
            relations {
              edges {
                relationType
                node {
                  status
                  title { romaji english }
                }
              }
            }
          }
        }
      }
    `;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5500);
      const resp = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query: gql, variables: { search: query } }),
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) return [];
      const json = await resp.json();
      return (json && json.data && json.data.Page && json.data.Page.media) || [];
    } catch (_e) {
      return [];
    }
  }

  async function fetchJikanThemes(malId) {
    if (!malId) return [];
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const resp = await fetch(`https://api.jikan.moe/v4/anime/${malId}/themes`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!resp.ok) return [];
      const json = await resp.json();
      const data = json && json.data;
      if (!data) return [];
      const out = [];
      (data.openings || []).slice(0, 3).forEach((s) => out.push({ raw: s, kind: 'OP' }));
      (data.endings || []).slice(0, 2).forEach((s) => out.push({ raw: s, kind: 'ED' }));
      return out;
    } catch (_e) {
      return [];
    }
  }

  function parseJikanThemeLine(raw) {
    // Examples: '1: "Gurenge (紅蓮華)" by LiSA (eps 1-26)'
    const cleaned = String(raw || '').replace(/^\d+:\s*/, '').replace(/\s*\(eps?[^)]*\)\s*$/i, '').trim();
    const m = cleaned.match(/^"([^"]+)"\s+by\s+(.+)$/i);
    if (m) return { title: m[1].trim(), artist: m[2].trim() };
    const byIdx = cleaned.toLowerCase().indexOf(' by ');
    if (byIdx > 0) {
      return {
        title: cleaned.slice(0, byIdx).replace(/^"|"$/g, '').trim(),
        artist: cleaned.slice(byIdx + 4).trim(),
      };
    }
    return { title: cleaned, artist: 'Anime Theme' };
  }

  function scoreExternalSong({ title, artist, tieIn, auRank, jpRank, genre, aniMedia, query }) {
    const sim = Math.max(fuzzyScore(query, title), fuzzyScore(query, `${title} ${artist}`));
    const isAcg = /anime|j-pop|j-rock|soundtrack|vocaloid|game/i.test(String(genre || '')) || Boolean(aniMedia);

    // Overseas 0-5.0 from AU iTunes rank + JP iTunes rank + AniList popularity/trending
    let osPts = 2.0;
    if (auRank >= 0) osPts += Math.max(0.8, 1.85 - auRank * 0.14);
    if (jpRank >= 0) osPts += Math.max(0.35, 0.75 - jpRank * 0.06);
    if (aniMedia) {
      const pop = Number(aniMedia.popularity || 0);
      const trend = Number(aniMedia.trending || 0);
      if (pop >= 450000) osPts += 1.35;
      else if (pop >= 200000) osPts += 1.05;
      else if (pop >= 80000) osPts += 0.75;
      else if (pop >= 20000) osPts += 0.45;
      if (trend >= 60) osPts += 0.45;
      else if (trend >= 20) osPts += 0.25;
    } else if (auRank === 0 && sim >= 0.85) {
      osPts += 0.45;
    }

    // China Circle 0-5.0 (then x50% in formula) from JP/ACG presence + AniList + genre affinity
    let cnPts = isAcg ? 2.2 : 1.7;
    if (jpRank >= 0) cnPts += Math.max(0.7, 1.55 - jpRank * 0.12);
    if (auRank >= 0) cnPts += Math.max(0.3, 0.65 - auRank * 0.06);
    if (aniMedia) {
      const pop = Number(aniMedia.popularity || 0);
      const avg = Number(aniMedia.averageScore || 0);
      if (pop >= 300000) cnPts += 0.95;
      else if (pop >= 100000) cnPts += 0.65;
      else if (pop >= 30000) cnPts += 0.35;
      if (avg >= 82) cnPts += 0.35;
    }
    if (/mandopop|cantopop|c-pop|chinese/i.test(String(genre || ''))) {
      cnPts += 1.25;
    }

    const marketOs = round1(clamp(1.0, 4.9, osPts));
    const marketCn = round1(clamp(1.0, 4.9, cnPts));

    const parts = [];
    if (auRank >= 0) parts.push(`iTunes AU #${auRank + 1}`);
    if (jpRank >= 0) parts.push(`iTunes JP #${jpRank + 1}`);
    if (aniMedia) {
      const popK = Math.round(Number(aniMedia.popularity || 0) / 1000);
      parts.push(`AniList ${popK}k pop${aniMedia.trending ? ` · trend ${aniMedia.trending}` : ''}`);
    }
    if (genre) parts.push(genre);

    const hasSequel = Boolean(
      aniMedia &&
      aniMedia.relations &&
      Array.isArray(aniMedia.relations.edges) &&
      aniMedia.relations.edges.some(
        (ed) => ed && ed.node && ed.node.status === 'NOT_YET_RELEASED'
      )
    );

    return {
      title,
      artist,
      tie_in: tieIn || (aniMedia ? (aniMedia.title.english || aniMedia.title.romaji || '') : (genre || '')),
      radar_entity_id: '',
      market_os: marketOs,
      market_cn: marketCn,
      auto_os: marketOs,
      auto_cn: marketCn,
      market_source: 'Live Auto / 实时多维测算',
      market_breakdown: parts.join(' · ') || 'Live Search Estimate / 实时检索估值',
      has_sequel: hasSequel,
      origin: 'popular',
    };
  }

  function searchLocalSnapshot(query) {
    const entities = (state.snapshot && state.snapshot.entities) || [];
    const songs = entities.filter((e) => e.item_type === 'song');
    const scored = [];
    songs.forEach((e) => {
      const fields = [
        e.canonical_title,
        e.title_cn,
        e.title_jp,
        e.tie_in_title,
        e.tie_in_title_cn,
        e.artist,
        ...(e.aliases || []),
      ];
      const best = Math.max(...fields.map((f) => fuzzyScore(query, f)));
      if (best >= 0.45) {
        const market = computeMarketFromRadarEntity(e);
        scored.push({
          sim: best,
          item: {
            radar_entity_id: e.entity_id,
            title: e.canonical_title,
            artist: e.artist || 'Unknown Artist',
            tie_in: e.tie_in_title || e.sub_category || '',
            ...market,
            origin: 'popular',
          },
        });
      }
    });
    return scored.sort((a, b) => b.sim - a.sim).slice(0, 8).map((x) => x.item);
  }

  async function lookupBestAutoScoreForQuery(query) {
    // Used by both live search and IG Story batch fan-pick import
    const localHits = searchLocalSnapshot(query);
    if (localHits.length > 0 && fuzzyScore(query, `${localHits[0].title} ${localHits[0].artist} ${localHits[0].tie_in}`) >= 0.72) {
      return localHits[0];
    }
    const [auRes, jpRes] = await Promise.all([
      fetchItunesJsonp(query, 'au', 4, 4200),
      fetchItunesJsonp(query, 'jp', 4, 4200),
    ]);
    const top = auRes[0] || jpRes[0];
    if (top) {
      const auIdx = auRes.findIndex((r) => normKey(r.trackName) === normKey(top.trackName));
      const jpIdx = jpRes.findIndex((r) => normKey(r.trackName) === normKey(top.trackName));
      return scoreExternalSong({
        title: top.trackName || query,
        artist: top.artistName || 'Unknown Artist',
        tieIn: top.collectionName || '',
        auRank: auIdx >= 0 ? auIdx : (auRes.length ? 0 : -1),
        jpRank: jpIdx >= 0 ? jpIdx : (jpRes.length ? 0 : -1),
        genre: top.primaryGenreName || '',
        aniMedia: null,
        query,
      });
    }
    if (localHits.length > 0) return localHits[0];
    return null;
  }

  async function runLiveSongSearch(rawQuery) {
    const q = String(rawQuery || '').trim();
    const tray = document.getElementById('search-results-tray');
    if (!q) {
      setSearchStatus('Type any song, anime, game, or artist to auto-score! / 请输入歌名、番剧、游戏或歌手名！');
      if (tray) tray.classList.remove('open');
      return;
    }

    const seq = ++state.searchSeq;
    const btn = document.getElementById('btn-planner-search');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Scoring... / 测算中...';
    }

    // Step 1: Instant local Radar Snapshot matches
    const localItems = searchLocalSnapshot(q);
    state.searchResults = localItems;
    renderSearchResults(q);
    setSearchStatus(
      `Found ${localItems.length} in Radar · querying AniList + Jikan + Apple iTunes AU/JP... / 曲库命中 ${localItems.length} 首，正在实时测算海外与华语多维分...`
    );

    try {
      const [aniList, auRes, jpRes] = await Promise.all([
        fetchAniListMatch(q),
        fetchItunesJsonp(q, 'au', 8),
        fetchItunesJsonp(q, 'jp', 8),
      ]);
      if (seq !== state.searchSeq) return;

      const topAni = aniList[0] || null;
      let jikanThemes = [];
      if (topAni && topAni.idMal && fuzzyScore(q, topAni.title.romaji || topAni.title.english || '') >= 0.55) {
        jikanThemes = await fetchJikanThemes(topAni.idMal);
      }
      if (seq !== state.searchSeq) return;

      const merged = [...localItems];
      const seenKeys = new Set(merged.map((x) => normKey(`${x.title}|${x.artist}`)));
      const seenTitles = new Set(merged.map((x) => normKey(x.title)));

      const jpRankByKey = new Map();
      jpRes.forEach((r, idx) => {
        const k = normKey(r.trackName);
        if (k && !jpRankByKey.has(k)) jpRankByKey.set(k, idx);
      });
      const auRankByKey = new Map();
      auRes.forEach((r, idx) => {
        const k = normKey(r.trackName);
        if (k && !auRankByKey.has(k)) auRankByKey.set(k, idx);
      });

      // Add Jikan anime theme songs when user searched an anime franchise
      jikanThemes.forEach((th) => {
        const parsed = parseJikanThemeLine(th.raw);
        const tk = normKey(parsed.title);
        if (!tk || seenTitles.has(tk)) return;
        seenTitles.add(tk);
        merged.push(
          scoreExternalSong({
            title: parsed.title,
            artist: parsed.artist,
            tieIn: `${topAni.title.english || topAni.title.romaji} (${th.kind})`,
            auRank: auRankByKey.has(tk) ? auRankByKey.get(tk) : -1,
            jpRank: jpRankByKey.has(tk) ? jpRankByKey.get(tk) : -1,
            genre: 'Anime',
            aniMedia: topAni,
            query: q,
          })
        );
      });

      // Combine iTunes AU + JP results
      const combinedItunes = [...auRes, ...jpRes];
      combinedItunes.forEach((r) => {
        if (!r || !r.trackName) return;
        const k = normKey(`${r.trackName}|${r.artistName}`);
        const tk = normKey(r.trackName);
        if (seenKeys.has(k) || seenTitles.has(tk)) return;
        seenKeys.add(k);
        seenTitles.add(tk);
        const matchAni =
          topAni &&
          (fuzzyScore(q, topAni.title.romaji || '') >= 0.55 ||
            fuzzyScore(q, topAni.title.english || '') >= 0.55)
            ? topAni
            : null;
        merged.push(
          scoreExternalSong({
            title: r.trackName,
            artist: r.artistName || 'Unknown Artist',
            tieIn: matchAni ? (matchAni.title.english || matchAni.title.romaji) : (r.primaryGenreName || ''),
            auRank: auRankByKey.has(tk) ? auRankByKey.get(tk) : -1,
            jpRank: jpRankByKey.has(tk) ? jpRankByKey.get(tk) : -1,
            genre: r.primaryGenreName || '',
            aniMedia: matchAni,
            query: q,
          })
        );
      });

      state.searchResults = merged.slice(0, 12);
      renderSearchResults(q);
      setSearchStatus(
        state.searchResults.length
          ? `Scored ${state.searchResults.length} matches for "${q}" — pick an origin tag & add to pool! / 已为「${q}」自动测算 ${state.searchResults.length} 首候选！`
          : `No live matches for "${q}" — click "+ Manual Add" to add it anyway! / 未搜到外部条目，可直接点「＋手动添加」！`
      );
    } catch (err) {
      console.warn('Live search error:', err);
      setSearchStatus(`Live API partially unavailable; showing ${localItems.length} Radar matches. / 实时接口部分超时，已展示雷达命中。`);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🔍 Search & Score / 搜索并测算';
      }
    }
  }

  function renderSearchResults(query) {
    const tray = document.getElementById('search-results-tray');
    if (!tray) return;
    if (!state.searchResults.length) {
      tray.innerHTML = '';
      tray.classList.remove('open');
      return;
    }
    tray.classList.add('open');
    tray.innerHTML = state.searchResults
      .map((item, idx) => {
        const cnHalf = round1(item.market_cn * 0.5);
        const mTotal = round1(item.market_os + cnHalf);
        const alreadyIn = state.candidates.some(
          (c) => !isOriginalSong(c) && normKey(c.title) === normKey(item.title) && normKey(c.artist) === normKey(item.artist)
        );
        return `
          <div class="search-res-row">
            <div style="min-width: 0;">
              <div style="font-weight: 800; font-size: 0.9rem; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                ${escapeHtml(item.title)}
                <a class="yt-chip" href="${escapeHtml(getSongYoutubeHref(item))}" target="_blank" rel="noopener noreferrer" title="Preview on YouTube / 新窗口试听">▶ YT</a>
                ${item.has_sequel ? '<span class="p-pill accent" style="font-size: 0.62rem; margin-left: 0.3rem;">⏳ Sequel</span>' : ''}
              </div>
              <div class="p-meta" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                ${escapeHtml(item.artist)}${item.tie_in ? ` · ${escapeHtml(item.tie_in)}` : ''} · ${escapeHtml(item.market_source)}
              </div>
              <div class="slider-hint" style="margin-top: 0.1rem;">${escapeHtml(item.market_breakdown)}</div>
            </div>
            <div class="market-mini-badge" title="Overseas + China Circle x 50%">
              OS ${item.market_os.toFixed(1)} + CN×50% (+${cnHalf.toFixed(1)}) = ${mTotal.toFixed(1)}/7.5
            </div>
            <div style="display: flex; gap: 0.3rem; flex-wrap: wrap; justify-content: flex-end;">
              ${
                alreadyIn
                  ? '<span class="p-pill ok">✓ In Pool / 已在池中</span>'
                  : `
                    <button class="p-btn primary" type="button" data-add-res="${idx}" data-add-origin="popular" style="padding: 0.32rem 0.55rem; font-size: 0.72rem;">＋ Popular</button>
                    <button class="p-btn" type="button" data-add-res="${idx}" data-add-origin="member" style="padding: 0.32rem 0.5rem; font-size: 0.72rem;" title="Add as Member Pick / 作为成员选曲加入">🎸 Member</button>
                    <button class="p-btn" type="button" data-add-res="${idx}" data-add-origin="fan" style="padding: 0.32rem 0.5rem; font-size: 0.72rem;" title="Add as Fan's Pick / 作为粉丝点歌加入">💌 Fan</button>
                  `
              }
            </div>
          </div>
        `;
      })
      .join('');

    tray.querySelectorAll('[data-add-res]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-add-res'));
        const origin = btn.getAttribute('data-add-origin') || 'popular';
        const item = state.searchResults[idx];
        if (!item) return;
        addCandidateFromSearch(item, origin);
        renderSearchResults(query);
      });
    });
  }

  function addCandidateFromSearch(item, origin = 'popular') {
    const existing = state.candidates.find(
      (c) => !isOriginalSong(c) && normKey(c.title) === normKey(item.title) && normKey(c.artist) === normKey(item.artist)
    );
    if (existing) {
      existing.origins = addOriginTag(existing.origins, origin);
      if (origin === 'fan') {
        existing.fan_requests = (existing.fan_requests || 0) + 1;
      }
      state.poolType = 'cover';
      state.selectedId = existing.id;
      saveLocalState();
      renderAll();
      if (isMobileViewport()) openMobileSheet();
      return existing;
    }

    const cand = normalizeCandidate({
      id: makeId('cand'),
      type: 'cover',
      radar_entity_id: item.radar_entity_id || '',
      title: item.title,
      artist: item.artist,
      tie_in: item.tie_in,
      origins: [origin],
      fan_requests: origin === 'fan' ? 1 : 0,
      market_os: item.market_os,
      market_cn: item.market_cn,
      auto_os: item.auto_os,
      auto_cn: item.auto_cn,
      market_manual: false,
      market_source: item.market_source,
      market_breakdown: item.market_breakdown,
      fit_identity: 0,
      hype: 0,
      feasibility: 0,
      passion: {},
      bonus_sequel: Boolean(item.has_sequel),
    });
    state.candidates.unshift(cand);
    state.poolType = 'cover';
    state.selectedId = cand.id;
    state.originFilter = 'all';
    saveLocalState();
    renderAll();
    if (isMobileViewport()) openMobileSheet();
    return cand;
  }

  function handleManualAdd() {
    const inputEl = document.getElementById('planner-search-input');
    const raw = (inputEl ? inputEl.value : '').trim();
    let title = raw;
    let artist = '';
    if (!title) {
      const entered = window.prompt(
        'Enter song title (optional "Song - Artist") / 输入自定义歌曲名（可用「歌名 - 歌手」）：',
        ''
      );
      if (!entered || !entered.trim()) return;
      title = entered.trim();
    }
    if (title.includes(' - ')) {
      const parts = title.split(' - ');
      title = parts[0].trim();
      artist = parts.slice(1).join(' - ').trim();
    }
    const cand = normalizeCandidate({
      id: makeId('custom'),
      type: 'cover',
      title,
      artist: artist || 'Custom / 待填歌手',
      tie_in: 'Custom Entry / 手动添加',
      origins: ['member'],
      market_os: 3.0,
      market_cn: 3.0,
      auto_os: 3.0,
      auto_cn: 3.0,
      market_manual: true,
      market_source: 'Manual / 手动评分',
      market_breakdown: 'Click ↺ Auto to live-score or drag sliders / 可点 ↺ Auto 实时测算或手动拖动滑块',
      fit_identity: 0,
      hype: 0,
      feasibility: 0,
      passion: {},
    });
    state.candidates.unshift(cand);
    state.poolType = 'cover';
    state.selectedId = cand.id;
    state.originFilter = 'all';
    if (inputEl) inputEl.value = '';
    saveLocalState();
    renderAll();
    if (isMobileViewport()) openMobileSheet();
  }

  function handleAddOriginal() {
    const titleEl = document.getElementById('orig-new-title');
    const leadEl = document.getElementById('orig-new-lead');
    const bpmEl = document.getElementById('orig-new-bpm');
    const driveEl = document.getElementById('orig-new-drive');
    let title = (titleEl ? titleEl.value : '').trim();
    if (!title) {
      const entered = window.prompt(
        'Enter working title for the original track / 请输入原创歌曲暂定名：',
        ''
      );
      if (!entered || !entered.trim()) {
        if (titleEl) titleEl.focus();
        return;
      }
      title = entered.trim();
    }
    const lead = leadEl ? leadEl.value : '';
    const bpm = (bpmEl ? bpmEl.value : '').trim() || '?';
    const driveUrl = sanitizeExternalUrl(driveEl ? driveEl.value : '');
    const today = new Date().toISOString().slice(0, 10);

    const cand = normalizeCandidate({
      id: makeId('orig'),
      type: 'original',
      title,
      artist: '!NVOLUTION Original',
      tie_in: '',
      origins: [],
      fit_identity: 0,
      hype: 0,
      feasibility: 0,
      passion: {},
      original: {
        stage: 'demo',
        lead,
        bpm,
        next_step: '',
        next_due: '',
        stage_updated_at: today,
        drive_url: driveUrl,
        credits: { composer: [], lyricist: [], arranger: [] },
        debut_logs: [],
      },
    });
    state.originalsInitialized = true;
    state.candidates.unshift(cand);
    state.poolType = 'original';
    state.stageFilter = 'all';
    state.selectedId = cand.id;
    state.lastSelectedByPool.original = cand.id;
    if (titleEl) titleEl.value = '';
    if (bpmEl) bpmEl.value = '?';
    if (driveEl) driveEl.value = '';
    saveLocalState();
    renderAll();
    if (isMobileViewport()) openMobileSheet();
  }

  // --- IG Story Fan Picks Batch Importer ---
  async function runFanPickBatchImport() {
    const ta = document.getElementById('fan-import-textarea');
    const btn = document.getElementById('btn-run-fan-import');
    if (!ta) return;
    const rawLines = ta.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (!rawLines.length) {
      setSearchStatus('Paste at least 1 fan song request first! / 请先粘贴至少 1 首粉丝点歌！');
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Importing & Scoring... / 正在导入并算分...';
    }

    let added = 0;
    let bumped = 0;
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      let titleGuess = line;
      let artistGuess = '';
      if (line.includes(' - ')) {
        const parts = line.split(' - ');
        titleGuess = parts[0].trim();
        artistGuess = parts.slice(1).join(' - ').trim();
      }

      // Check existing cover candidates first to avoid duplicates (append 'fan' tag without overwriting existing tags)
      const existing = state.candidates.find(
        (c) => !isOriginalSong(c) && (fuzzyScore(titleGuess, c.title) >= 0.85 || fuzzyScore(line, `${c.title} ${c.artist}`) >= 0.85)
      );
      if (existing) {
        existing.fan_requests = (existing.fan_requests || 0) + 1;
        existing.origins = addOriginTag(existing.origins, 'fan');
        bumped++;
        continue;
      }

      setSearchStatus(
        `Scoring Fan Pick ${i + 1}/${rawLines.length}: "${titleGuess}"... / 正在测算第 ${i + 1}/${rawLines.length} 首粉丝点歌...`
      );
      const scored = await lookupBestAutoScoreForQuery(line);
      if (scored) {
        // Check again against matched canonical title (covers only)
        const dup = state.candidates.find((c) => !isOriginalSong(c) && normKey(c.title) === normKey(scored.title));
        if (dup) {
          dup.fan_requests = (dup.fan_requests || 0) + 1;
          dup.origins = addOriginTag(dup.origins, 'fan');
          bumped++;
        } else {
          const cand = normalizeCandidate({
            ...scored,
            id: makeId('fan'),
            type: 'cover',
            origins: scored.radar_entity_id ? ['popular', 'fan'] : ['fan'],
            fan_requests: 1,
            fit_identity: 0,
            hype: 0,
            feasibility: 0,
            passion: {},
            bonus_sequel: Boolean(scored.has_sequel),
          });
          state.candidates.unshift(cand);
          state.selectedId = cand.id;
          added++;
        }
      } else {
        const cand = normalizeCandidate({
          id: makeId('fan'),
          type: 'cover',
          title: titleGuess,
          artist: artistGuess || 'IG Fan Request / 粉丝点歌',
          tie_in: 'IG Story Request',
          origins: ['fan'],
          fan_requests: 1,
          market_os: 3.0,
          market_cn: 3.0,
          auto_os: 3.0,
          auto_cn: 3.0,
          market_manual: true,
          market_source: 'Fan Pick / 待手动细评',
          market_breakdown: 'Imported from IG Story · adjust sliders as needed / 来自 IG 粉丝点歌',
        });
        state.candidates.unshift(cand);
        state.selectedId = cand.id;
        added++;
      }
    }

    ta.value = '';
    const box = document.getElementById('fan-import-box');
    if (box) box.classList.remove('open');
    state.poolType = 'cover';
    state.originFilter = 'all';
    saveLocalState();
    renderAll();
    setSearchStatus(
      `Imported ${added} new Fan's Picks & incremented ${bumped} existing songs! / 已导入 ${added} 首新粉丝点歌，并累加 ${bumped} 首重复点歌次数！`
    );
    if (btn) {
      btn.disabled = false;
      btn.textContent = "💌 Import as Fan's Pick & Auto-Score / 导入并自动算分";
    }
  }

  // --- Render Candidate Pool List ---
  function renderOriginBadgesHtml(origins, fanRequests = 0) {
    const tags = Array.isArray(origins) ? origins : normalizeOrigins(null, origins);
    return tags
      .map((code) => {
        const meta = ORIGIN_META[code];
        if (!meta) return '';
        const fanSuffix = code === 'fan' && fanRequests > 1 ? ` ×${fanRequests}` : '';
        return `<span class="origin-tag ${meta.cls}">${meta.label}${fanSuffix}</span>`;
      })
      .join(' ');
  }

  function renderStageDotsHtml(stageId) {
    const curIdx = getOriginalStageMeta(stageId).index;
    const parts = ['<span class="stage-dots">'];
    ORIGINAL_STAGES.forEach((st, idx) => {
      const dotCls = idx < curIdx ? 'done' : idx === curIdx ? 'current' : '';
      parts.push(`<span class="stage-dot ${dotCls}" title="${escapeHtml(st.bilingual)}"></span>`);
      if (idx < ORIGINAL_STAGES.length - 1) {
        parts.push(`<span class="stage-line ${idx < curIdx ? 'done' : ''}"></span>`);
      }
    });
    parts.push('</span>');
    return parts.join('');
  }

  function renderCreditsMiniHtml(credits) {
    if (!credits || typeof credits !== 'object') return '';
    const roles = [
      { key: 'composer', icon: '🎹', title: 'Composer / 作曲' },
      { key: 'lyricist', icon: '📓', title: 'Lyricist / 作词' },
      { key: 'arranger', icon: '🎼', title: 'Arranger / 编曲' },
    ];
    const segs = [];
    roles.forEach((r) => {
      const ids = Array.isArray(credits[r.key]) ? credits[r.key] : [];
      if (!ids.length) return;
      const emojis = ids.map((id) => {
        const m = getMemberById(id);
        return m ? m.emoji : '';
      }).filter(Boolean).join('');
      const names = ids.map((id) => {
        const m = getMemberById(id);
        return m ? m.name : '';
      }).filter(Boolean).join(', ');
      if (emojis) {
        segs.push(`<span title="${escapeHtml(r.title)}: ${escapeHtml(names)}">${r.icon}${emojis}</span>`);
      }
    });
    return segs.join(' · ');
  }

  function syncPoolModeChrome() {
    const isOrig = state.poolType === 'original';
    const coverCount = getPoolCandidates('cover').length;
    const origCount = getPoolCandidates('original').length;

    document.querySelectorAll('#pool-type-tabs [data-pool-type]').forEach((btn) => {
      const t = btn.getAttribute('data-pool-type');
      btn.classList.toggle('active', t === state.poolType);
      btn.textContent =
        t === 'original'
          ? `💎 Originals / 原创 (${origCount})`
          : `🎧 Covers / 翻唱 (${coverCount})`;
    });

    const coverHero = document.getElementById('covers-search-hero');
    const origHero = document.getElementById('originals-add-hero');
    if (coverHero) coverHero.style.display = isOrig ? 'none' : '';
    if (origHero) origHero.style.display = isOrig ? '' : 'none';

    const wrapGig = document.getElementById('wrap-gig-mode');
    const wrapScale = document.getElementById('wrap-market-scale');
    const origPill = document.getElementById('originals-formula-pill');
    if (wrapGig) wrapGig.style.display = isOrig ? 'none' : 'inline-flex';
    if (wrapScale) wrapScale.style.display = isOrig ? 'none' : 'inline-flex';
    if (origPill) origPill.style.display = isOrig ? 'inline-flex' : 'none';

    const originTabs = document.getElementById('origin-filter-tabs');
    const seriesTabs = document.getElementById('series-filter-tabs');
    const groupBtn = document.getElementById('btn-group-by-series');
    const stageTabs = document.getElementById('stage-filter-tabs');
    if (originTabs) originTabs.style.display = isOrig ? 'none' : 'flex';
    if (seriesTabs) seriesTabs.style.display = isOrig ? 'none' : 'flex';
    if (groupBtn) groupBtn.style.display = isOrig ? 'none' : 'inline-flex';
    if (stageTabs) stageTabs.style.display = isOrig ? 'flex' : 'none';

    const titleEl = document.getElementById('pool-panel-title');
    const hintEl = document.getElementById('pool-panel-hint');
    if (titleEl) {
      titleEl.textContent = isOrig ? 'Band Originals / 乐队原创曲目' : 'Songs To Do Next / 候选曲排名';
    }
    if (hintEl) {
      hintEl.textContent = isOrig
        ? 'Tap any original to update stage, Lead & ratings / 点原创曲更新进度与打分'
        : 'Tap any song to rate & passion-score / 点任意曲目打分评估';
    }

    const radarBtn = document.getElementById('btn-chart-radar');
    if (radarBtn) {
      radarBtn.textContent = isOrig ? '4D Radar / 4维雷达' : '5D Radar / 5维雷达';
    }
  }

  function renderCandidateList() {
    syncPoolModeChrome();
    const container = document.getElementById('cand-list');
    const metaEl = document.getElementById('pool-count-meta');
    if (!container) return;

    const isOrigPool = state.poolType === 'original';
    const poolAll = getPoolCandidates(state.poolType);
    const seriesStats = isOrigPool ? { activeDefs: [], activeIdSet: new Set(), counts: {}, standaloneCount: 0 } : getActiveSeriesStats(poolAll);
    if (!isOrigPool && state.seriesFilter !== 'all' && state.seriesFilter !== 'standalone' && !seriesStats.activeIdSet.has(state.seriesFilter)) {
      state.seriesFilter = 'all';
    }
    const sorted = getSortedCandidates(true, state.poolType);
    const totalCount = poolAll.length;
    const myUnratedCount = poolAll.filter((c) => !hasMemberRatedPassion(c, state.authorId)).length;
    const activeMemberObj = MEMBERS.find((m) => m.id === state.authorId) || MEMBERS[0];

    const unratedBtn = document.getElementById('btn-only-my-unrated');
    if (unratedBtn) {
      unratedBtn.classList.toggle('active', state.onlyMyUnrated);
      unratedBtn.textContent =
        myUnratedCount === 0
          ? `✅ ${activeMemberObj.name} All Rated (0)`
          : `🎯 Unrated / 未打分 (${myUnratedCount})`;
    }
    const groupBtn = document.getElementById('btn-group-by-series');
    if (groupBtn) {
      groupBtn.classList.toggle('active', state.groupBySeries);
    }

    const hasActiveFilter = isOrigPool
      ? state.stageFilter !== 'all' || state.onlyMyUnrated
      : state.originFilter !== 'all' || state.seriesFilter !== 'all' || state.onlyMyUnrated;

    if (metaEl) {
      if (isOrigPool) {
        metaEl.textContent = !hasActiveFilter
          ? `${totalCount} original${totalCount === 1 ? '' : 's'} / 共 ${totalCount} 首原创`
          : `Showing ${sorted.length} / ${totalCount} originals · 筛选 ${sorted.length}/${totalCount} 首`;
      } else {
        metaEl.textContent = !hasActiveFilter
          ? `${totalCount} covers / 共 ${totalCount} 首翻唱候选`
          : `Showing ${sorted.length} / ${totalCount} covers · 筛选 ${sorted.length}/${totalCount} 首`;
      }
    }

    if (isOrigPool) {
      // Update stage filter counts
      const stageCounts = { all: poolAll.length };
      ORIGINAL_STAGES.forEach((st) => {
        stageCounts[st.id] = poolAll.filter((c) => c.original && c.original.stage === st.id).length;
      });
      document.querySelectorAll('#stage-filter-tabs [data-stage-filter]').forEach((btn) => {
        const f = btn.getAttribute('data-stage-filter');
        btn.classList.toggle('active', f === state.stageFilter);
        if (f === 'all') {
          btn.textContent = `All / 全部 (${stageCounts.all || 0})`;
        } else {
          const st = ORIGINAL_STAGE_MAP[f];
          if (st) btn.textContent = `${st.icon} ${st.short} (${stageCounts[f] || 0})`;
        }
      });
    } else {
      // Update origin filter button active state + counts (multi-select membership)
      const counts = {
        all: poolAll.length,
        popular: poolAll.filter((c) => c.origins.includes('popular')).length,
        member: poolAll.filter((c) => c.origins.includes('member')).length,
        fan: poolAll.filter((c) => c.origins.includes('fan')).length,
      };
      document.querySelectorAll('#origin-filter-tabs [data-origin-filter]').forEach((btn) => {
        const f = btn.getAttribute('data-origin-filter');
        btn.classList.toggle('active', f === state.originFilter);
        const base =
          f === 'all'
            ? 'All / 全部'
            : f === 'popular'
            ? '🔥 Popular / 热门'
            : f === 'member'
            ? '🎸 Member / 成员选'
            : "💌 Fan's Pick / 粉丝";
        btn.textContent = `${base} (${counts[f] || 0})`;
      });

      // Render multi-song IP / franchise filter pills
      const seriesTabsEl = document.getElementById('series-filter-tabs');
      if (seriesTabsEl) {
        if (!seriesStats.activeDefs.length) {
          seriesTabsEl.style.display = 'none';
        } else {
          seriesTabsEl.style.display = 'flex';
          const pillsHtml = [
            `<button class="series-pill ${state.seriesFilter === 'all' ? 'active' : ''}" data-series-filter="all" type="button">🏷️ All IPs (${poolAll.length})</button>`,
            ...seriesStats.activeDefs.map(
              (d) =>
                `<button class="series-pill ${state.seriesFilter === d.id ? 'active' : ''}" data-series-filter="${d.id}" type="button" style="--series-color: ${d.color}; --series-bg: ${d.bg};" title="${escapeHtml(d.fullLabel)}"><span class="series-dot"></span>${d.emoji} ${escapeHtml(d.label)} (${seriesStats.counts[d.id] || 0})</button>`
            ),
            seriesStats.standaloneCount > 0
              ? `<button class="series-pill ${state.seriesFilter === 'standalone' ? 'active' : ''}" data-series-filter="standalone" type="button" title="Songs without another track from the same IP / 其余独立单曲">🎵 Other / 独立 (${seriesStats.standaloneCount})</button>`
              : '',
          ].join('');
          seriesTabsEl.innerHTML = pillsHtml;
          seriesTabsEl.querySelectorAll('[data-series-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const next = btn.getAttribute('data-series-filter') || 'all';
              state.seriesFilter = state.seriesFilter === next && next !== 'all' ? 'all' : next;
              renderCandidateList();
            });
          });
        }
      }
    }

    if (!sorted.length) {
      if (state.onlyMyUnrated && myUnratedCount === 0) {
        container.innerHTML = `<div class="p-meta" style="padding: 1rem 0.35rem; color: #10b981;">🎉 ${escapeHtml(activeMemberObj.emoji + ' ' + activeMemberObj.name)} has rated every song in this pool! Turn off "Unrated" above to view the full ranking. / 当前列表里的歌你都打完热爱度分啦！点上方关闭“未打分”即可看总榜。</div>`;
      } else {
        container.innerHTML = isOrigPool
          ? '<div class="p-meta" style="padding: 1rem 0.25rem;">No originals match this filter — add one above or reset filters. / 当前筛选下暂无原创曲，请在上方添加或重置筛选。</div>'
          : '<div class="p-meta" style="padding: 1rem 0.25rem;">No songs match this filter — search above or reset filters. / 当前筛选下暂无歌曲，请上方搜索添加或重置筛选。</div>';
      }
      return;
    }

    const setlistSongIds = new Set(state.setlist.filter((s) => s.source === 'candidate').map((s) => s.songId));

    const renderCardHtml = ({ song, metrics }, idx) => {
        const isSel = song.id === state.selectedId;
        const inSet = setlistSongIds.has(song.id);
        const pStats = metrics.passion;
        const authorIds = isOrigPool ? getCreditedAuthorIds(song) : null;
        const passionChipsHtml = pStats.entries
          .map(({ member, score }) => {
            const isAuth = authorIds && authorIds.has(member.id);
            const titleTxt = isAuth
              ? `${member.name}: ${score}/10 (Credited author: counts in Avg, excl. from Top-3)`
              : `${member.name}: ${score}/10`;
            return `<span class="emoji-mini" title="${escapeHtml(titleTxt)}">${member.emoji}${score}${isAuth ? '✍️' : ''}</span>`;
          })
          .join('');
        const passionBadgeHtml =
          pStats.blended !== null
            ? `<span style="color: var(--accent-cyan); font-weight: 700;" title="60% Avg (${pStats.avg.toFixed(1)}) + 40% Top-3 (${pStats.topAvg.toFixed(1)})">❤️ ${pStats.blended.toFixed(1)}/10 (${pStats.count}/${MEMBERS.length})</span>`
            : `<span style="opacity: 0.7;">❤️ TBD (0/${MEMBERS.length})</span>`;
        const pendingFlagHtml = pStats.isPendingQuorum
          ? `<span class="p-flag-pending" title="${pStats.count}/${MEMBERS.length} members rated — waiting for more ratings / 待更多成员打分">⏳ ${pStats.count}/${MEMBERS.length} Pending / 待打分</span>`
          : '';
        const polarFlagHtml = pStats.isPolarizing
          ? `<span class="p-flag-polar" title="${pStats.lowCount} members rated <= ${PASSION_LOW_CUTOFF} / 有 ${pStats.lowCount} 位成员打 ≤${PASSION_LOW_CUTOFF} 分">⚡ Polarizing</span>`
          : '';
        const hlIcons = [
          song.hl_violins ? '🎻' : '',
          song.hl_vocals ? '🎤' : '',
          song.hl_choreo ? '💃' : '',
        ].filter(Boolean).join('');

        const cmtCount = Array.isArray(song.comments) ? song.comments.length : 0;
        const scoreDisp = metrics.total100 === null ? 'TBD' : metrics.total100.toFixed(1);
        const multText = `×${metrics.feasMult.mult.toFixed(2)}${metrics.feasMult.isEst ? ' est' : ''}`;
        const desSubHtml =
          metrics.desirability !== null
            ? `<span class="p-meta" style="font-size: 0.64rem;">Want ${metrics.desirability.toFixed(0)} ${multText}</span>`
            : '';

        if (isOrigPool) {
          const orig = song.original || normalizeOriginalMeta({});
          const stMeta = getOriginalStageMeta(orig.stage);
          const stale = getOriginalStaleInfo(song);
          const leadShort = formatMemberShort(orig.lead);
          const bpmDisp = orig.bpm ? (orig.bpm === '?' ? 'BPM ?' : `BPM ${orig.bpm}`) : 'BPM ?';
          const driveChipHtml = orig.drive_url
            ? `<a class="drive-chip" href="${escapeHtml(orig.drive_url)}" target="_blank" rel="noopener noreferrer" title="Open Band Google Drive Folder / 打开 Google Drive 文件夹">📁 Drive</a>`
            : '';
          const staleHtml = stale.isStale
            ? `<span class="stale-chip" title="No stage/next-step update for ${stale.days} days (since ${escapeHtml(orig.stage_updated_at)}) / 已 ${stale.days} 天未更新">⏰ ${stale.weeks}w stale · ${escapeHtml(leadShort)}</span>`
            : '';
          const creditsHtml = renderCreditsMiniHtml(orig.credits);
          const debutCount = Array.isArray(orig.debut_logs) ? orig.debut_logs.length : 0;
          const nextLineHtml = orig.next_step
            ? `<div class="orig-next-line"><span>👉 <strong>Next:</strong> ${escapeHtml(orig.next_step)}${orig.next_due ? ` <span class="p-meta">· due ${escapeHtml(orig.next_due)}</span>` : ''}</span>${staleHtml}</div>`
            : staleHtml
            ? `<div class="orig-next-line">${staleHtml}</div>`
            : '';

          return `
            <div class="cand-card ${isSel ? 'selected' : ''}" data-cand-id="${escapeHtml(song.id)}">
              <div class="cand-top">
                <div class="cand-rank ${!metrics.isUnrated && idx < 3 ? 'top3' : ''}">${metrics.isUnrated ? 'NEW' : `#${idx + 1}`}</div>
                <div style="min-width: 0;">
                  <div class="cand-title">
                    💎 ${escapeHtml(song.title)}
                    ${driveChipHtml}
                    ${pendingFlagHtml}
                    ${polarFlagHtml}
                    ${inSet ? '<span class="p-pill ok" style="font-size: 0.6rem; padding: 0.06rem 0.36rem; margin-left: 0.2rem;">🎤 Setlist</span>' : ''}
                  </div>
                  <div class="cand-sub">
                    🚩 Lead ${escapeHtml(leadShort)} · ♩ ${escapeHtml(bpmDisp)}${creditsHtml ? ` · ${creditsHtml}` : ''}
                  </div>
                </div>
                <div class="cand-score-col">
                  <div class="cand-total">${scoreDisp}</div>
                  ${desSubHtml}
                  <span class="tier-chip ${metrics.tier.cls}">${metrics.tier.label}</span>
                </div>
              </div>
              <div class="orig-mini-progress">
                ${renderStageDotsHtml(orig.stage)}
                <span class="stage-chip ${isOriginalStageReady(orig.stage) ? 'ready' : ''}">${escapeHtml(stMeta.bilingual)}</span>
              </div>
              ${nextLineHtml}
              <div class="cand-bottom-row">
                <div class="p-meta" style="font-size: 0.69rem;">
                  ${passionBadgeHtml}
                  · ✨${fmtHalf(song.fit_identity)} 🎣${fmtHalf(song.hype)} ⏱${fmtHalf(song.feasibility)}
                  ${hlIcons ? ` · ${hlIcons}` : ''}
                  ${debutCount ? ` · 🎪${debutCount}` : ''}
                  ${cmtCount ? ` · 💬${cmtCount}` : ''}
                </div>
                <div class="emoji-mini-strip">
                  ${passionChipsHtml || '<span class="p-meta" style="font-size: 0.68rem;">No passion ratings / 暂无热爱度打分</span>'}
                </div>
              </div>
            </div>
          `;
        }

        const detectedSeries = detectSongSeries(song);
        const seriesMeta = detectedSeries && seriesStats.activeIdSet.has(detectedSeries.id) ? detectedSeries : null;
        const seriesStyleAttr = seriesMeta
          ? ` style="--series-color: ${seriesMeta.color}; --series-bg: ${seriesMeta.bg}; --series-text: ${seriesMeta.text};"`
          : '';
        const seriesChipHtml = seriesMeta
          ? `<span class="series-chip" data-series-chip="${seriesMeta.id}" title="${escapeHtml(seriesMeta.fullLabel)} — click to filter same IP / 点此筛选同系列对比">${seriesMeta.emoji} ${escapeHtml(seriesMeta.label)}</span>`
          : '';

        return `
          <div class="cand-card ${isSel ? 'selected' : ''} ${seriesMeta ? 'has-series' : ''}" data-cand-id="${escapeHtml(song.id)}"${seriesStyleAttr}>
            <div class="cand-top">
              <div class="cand-rank ${!metrics.isUnrated && idx < 3 ? 'top3' : ''}">${metrics.isUnrated ? 'NEW' : `#${idx + 1}`}</div>
              <div style="min-width: 0;">
                <div class="cand-title">
                  ${escapeHtml(song.title)}
                  <a class="yt-chip" href="${escapeHtml(getSongYoutubeHref(song))}" target="_blank" rel="noopener noreferrer" title="${song.youtube_url ? 'Open saved YouTube link / 打开指定油管视频' : 'Search song on YouTube / 新窗口在油管试听'}">▶ YT</a>
                  ${seriesChipHtml}
                  ${renderOriginBadgesHtml(song.origins, song.fan_requests)}
                  ${pendingFlagHtml}
                  ${polarFlagHtml}
                  ${inSet ? '<span class="p-pill ok" style="font-size: 0.6rem; padding: 0.06rem 0.36rem; margin-left: 0.2rem;">🎤 Setlist</span>' : ''}
                </div>
                <div class="cand-sub">
                  ${escapeHtml(song.artist)}${song.tie_in ? ` · ${escapeHtml(song.tie_in)}` : ''}
                </div>
              </div>
              <div class="cand-score-col">
                <div class="cand-total">${scoreDisp}</div>
                ${desSubHtml}
                <span class="tier-chip ${metrics.tier.cls}">${metrics.tier.label}</span>
              </div>
            </div>
            <div class="cand-bottom-row">
              <div class="p-meta" style="font-size: 0.69rem;">
                ${passionBadgeHtml}
                · 🌐 ${metrics.displayMarket.toFixed(1)}/${metrics.displayMarketMax}
                · ✨${fmtHalf(song.fit_identity)} 🔥${fmtHalf(song.hype)} ⏱${fmtHalf(song.feasibility)}
                ${hlIcons ? ` · ${hlIcons}` : ''}
                ${metrics.bonusPts ? ` · +${metrics.bonusPts}` : ''}
                ${cmtCount ? ` · 💬${cmtCount}` : ''}
              </div>
              <div class="emoji-mini-strip">
                ${passionChipsHtml || '<span class="p-meta" style="font-size: 0.68rem;">No passion ratings / 暂无热爱度打分</span>'}
              </div>
            </div>
          </div>
        `;
      };

    if (!isOrigPool && state.groupBySeries) {
      const grouped = new Map();
      seriesStats.activeDefs.forEach((d) => grouped.set(d.id, []));
      grouped.set('standalone', []);
      sorted.forEach((entry, idx) => {
        const s = detectSongSeries(entry.song);
        const key = s && seriesStats.activeIdSet.has(s.id) ? s.id : 'standalone';
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push({ entry, idx });
      });

      const sectionsHtml = [];
      grouped.forEach((items, key) => {
        if (!items.length) return;
        const meta = IP_SERIES_BY_ID[key];
        const isCollapsed = Boolean(state.collapsedSeries[key]);
        const title = meta ? `${meta.emoji} ${meta.fullLabel}` : '🎵 Standalone / 独立单曲';
        const styleAttr = meta
          ? ` style="--series-color: ${meta.color}; --series-bg: ${meta.bg};"`
          : ` style="--series-color: var(--text-muted); --series-bg: rgba(255, 255, 255, 0.025);"`;
        sectionsHtml.push(`
          <div class="series-group ${isCollapsed ? 'collapsed' : ''}" data-series-group="${key}">
            <div class="series-group-header" data-series-toggle="${key}"${styleAttr}>
              <span>${escapeHtml(title)}</span>
              <span class="p-meta" style="font-size: 0.71rem;">${items.length} 首 ${isCollapsed ? '▸' : '▾'}</span>
            </div>
            <div class="series-group-body">
              ${items.map(({ entry, idx }) => renderCardHtml(entry, idx)).join('')}
            </div>
          </div>
        `);
      });
      container.innerHTML = sectionsHtml.join('');
    } else {
      container.innerHTML = sorted.map((entry, idx) => renderCardHtml(entry, idx)).join('');
    }

    container.querySelectorAll('.yt-chip, .drive-chip').forEach((a) => {
      a.addEventListener('click', (ev) => ev.stopPropagation());
    });

    container.querySelectorAll('[data-series-chip]').forEach((chip) => {
      chip.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const sid = chip.getAttribute('data-series-chip');
        state.seriesFilter = state.seriesFilter === sid ? 'all' : sid;
        renderCandidateList();
      });
    });

    container.querySelectorAll('[data-series-toggle]').forEach((hdr) => {
      hdr.addEventListener('click', () => {
        const sid = hdr.getAttribute('data-series-toggle');
        state.collapsedSeries[sid] = !state.collapsedSeries[sid];
        renderCandidateList();
      });
    });

    container.querySelectorAll('[data-cand-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-cand-id');
        if (!id) return;
        state.selectedId = id;
        state.lastSelectedByPool[state.poolType] = id;
        renderCandidateList();
        renderEditor();
        renderMatrixSvg();
        if (isMobileViewport()) openMobileSheet();
      });
    });
  }

  function populateOriginalLeadSelects() {
    const buildOpts = (includePlaceholder) => {
      const opts = includePlaceholder
        ? ['<option value="">🚩 Lead / 牵头人 (TBD)</option>']
        : ['<option value="">Unassigned / 待定</option>'];
      MEMBERS.forEach((m) => {
        opts.push(`<option value="${m.id}">${m.emoji} ${escapeHtml(m.name)}</option>`);
      });
      return opts.join('');
    };
    const newLead = document.getElementById('orig-new-lead');
    if (newLead && newLead.options.length === 0) {
      newLead.innerHTML = buildOpts(true);
    }
    const edLead = document.getElementById('ed-orig-lead');
    if (edLead && edLead.options.length === 0) {
      edLead.innerHTML = buildOpts(false);
    }
  }

  function renderOriginalWorkshop(song) {
    populateOriginalLeadSelects();
    const orig = song.original || (song.original = normalizeOriginalMeta({}));
    const stale = getOriginalStaleInfo(song);

    const titleInput = document.getElementById('ed-orig-title');
    if (titleInput && document.activeElement !== titleInput) {
      titleInput.value = song.title || '';
    }
    const leadSel = document.getElementById('ed-orig-lead');
    if (leadSel && leadSel.value !== (orig.lead || '')) {
      leadSel.value = orig.lead || '';
    }
    const bpmInput = document.getElementById('ed-orig-bpm');
    if (bpmInput && document.activeElement !== bpmInput) {
      bpmInput.value = orig.bpm || '?';
    }
    const nextInput = document.getElementById('ed-orig-next-step');
    if (nextInput && document.activeElement !== nextInput) {
      nextInput.value = orig.next_step || '';
    }
    const dueInput = document.getElementById('ed-orig-next-due');
    if (dueInput && document.activeElement !== dueInput) {
      dueInput.value = orig.next_due || '';
    }
    const driveInput = document.getElementById('ed-orig-drive');
    if (driveInput && document.activeElement !== driveInput) {
      driveInput.value = orig.drive_url || '';
    }

    const updatedEl = document.getElementById('ed-orig-updated');
    if (updatedEl) {
      updatedEl.textContent = orig.stage_updated_at
        ? `Updated ${orig.stage_updated_at}`
        : '';
    }
    const staleEl = document.getElementById('ed-orig-stale-badge');
    if (staleEl) {
      staleEl.innerHTML = stale.isStale
        ? `<span class="stale-chip">⏰ ${stale.weeks}w without update / ${stale.weeks}周未推进 · ${escapeHtml(formatMemberShort(orig.lead))}</span>`
        : '';
    }

    // 6-step clickable stage stepper
    const stepperEl = document.getElementById('orig-stage-stepper');
    if (stepperEl) {
      const curIdx = getOriginalStageMeta(orig.stage).index;
      stepperEl.innerHTML = ORIGINAL_STAGES.map((st, idx) => {
        const cls = idx === curIdx ? 'active' : idx < curIdx ? 'passed' : '';
        return `
          <button type="button" class="stage-step-btn ${cls}" data-orig-stage="${st.id}" title="${escapeHtml(st.bilingual)}">
            <span class="stage-step-icon">${st.icon}</span>
            <span>${escapeHtml(st.short)}</span>
          </button>
        `;
      }).join('');
      stepperEl.querySelectorAll('[data-orig-stage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const stId = btn.getAttribute('data-orig-stage');
          if (!stId || !ORIGINAL_STAGE_MAP[stId]) return;
          orig.stage = stId;
          touchOriginalProgress(song);
          onSongMutated();
        });
      });
    }

    // Credits multi-select member chips
    ['composer', 'lyricist', 'arranger'].forEach((role) => {
      const box = document.getElementById(`orig-credits-${role}`);
      if (!box) return;
      const activeIds = new Set((orig.credits && orig.credits[role]) || []);
      box.innerHTML = MEMBERS.map((m) => `
        <button type="button" class="credit-chip ${activeIds.has(m.id) ? 'active' : ''}" data-credit-role="${role}" data-credit-member="${m.id}">
          ${m.emoji} ${escapeHtml(m.name)}
        </button>
      `).join('');
      box.querySelectorAll('[data-credit-member]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const mid = btn.getAttribute('data-credit-member');
          if (!mid) return;
          if (!orig.credits || typeof orig.credits !== 'object') {
            orig.credits = { composer: [], lyricist: [], arranger: [] };
          }
          const set = new Set(orig.credits[role] || []);
          if (set.has(mid)) set.delete(mid);
          else set.add(mid);
          orig.credits[role] = MEMBERS.map((m) => m.id).filter((id) => set.has(id));
          state.originalsInitialized = true;
          onSongMutated();
        });
      });
    });

    renderDebutLogsSection(song);
  }

  function renderDebutLogsSection(song) {
    const listEl = document.getElementById('ed-debut-list');
    const countEl = document.getElementById('ed-debut-count');
    if (!listEl) return;
    const logs = (song.original && Array.isArray(song.original.debut_logs)) ? song.original.debut_logs : [];
    if (countEl) {
      countEl.textContent = `${logs.length} gig${logs.length === 1 ? '' : 's'} / ${logs.length} 场`;
    }
    if (!logs.length) {
      listEl.innerHTML =
        '<div class="slider-hint">No live performances logged yet — after debuting on stage, record venue &amp; crowd reaction here (also handy for APRA AMCOS live reporting). / 暂未首演，上台后可在此记录场地、观众反响与复盘（也便于 APRA AMCOS 现场申报）。</div>';
      return;
    }
    listEl.innerHTML = logs
      .map((g, idx) => {
        const stars = '★'.repeat(g.reaction) + '☆'.repeat(Math.max(0, 5 - g.reaction));
        return `
          <div class="debut-item">
            <div style="min-width: 0; flex: 1;">
              <div style="font-weight: 800; color: var(--text-primary);">
                ${g.date ? `${escapeHtml(g.date)} · ` : ''}${escapeHtml(g.venue || 'Live Gig')}
                <span style="color: var(--accent-cyan); margin-left: 0.3rem;">${stars} (${g.reaction}/5)</span>
              </div>
              ${g.notes ? `<div class="p-meta" style="margin-top: 0.14rem; color: var(--text-secondary);">${escapeHtml(g.notes)}</div>` : ''}
            </div>
            <button type="button" class="p-btn danger" data-del-debut="${idx}" style="padding: 0.14rem 0.4rem; font-size: 0.66rem;" title="Delete log / 删除记录">✕</button>
          </div>
        `;
      })
      .join('');
    listEl.querySelectorAll('[data-del-debut]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-del-debut'));
        if (song.original && Array.isArray(song.original.debut_logs) && idx >= 0 && idx < song.original.debut_logs.length) {
          song.original.debut_logs.splice(idx, 1);
          onSongMutated();
        }
      });
    });
  }

  function handleAddDebutLog() {
    const song = getSelectedSong();
    if (!song || !isOriginalSong(song)) return;
    const dateEl = document.getElementById('ed-debut-date');
    const venueEl = document.getElementById('ed-debut-venue');
    const reactEl = document.getElementById('ed-debut-reaction');
    const notesEl = document.getElementById('ed-debut-notes');
    const venue = (venueEl ? venueEl.value : '').trim();
    const notes = (notesEl ? notesEl.value : '').trim();
    const date = (dateEl ? dateEl.value : '').trim() || new Date().toISOString().slice(0, 10);
    if (!venue && !notes) {
      if (venueEl) venueEl.focus();
      return;
    }
    const orig = song.original || (song.original = normalizeOriginalMeta({}));
    if (!Array.isArray(orig.debut_logs)) orig.debut_logs = [];
    orig.debut_logs.unshift({
      id: makeId('gig'),
      date,
      venue: venue || 'Live Performance',
      reaction: Math.round(clamp(1, 5, Number(reactEl ? reactEl.value : 4))),
      notes,
    });
    if (venueEl) venueEl.value = '';
    if (notesEl) notesEl.value = '';
    state.originalsInitialized = true;
    onSongMutated();
  }

  // --- Render Interactive Song Editor ---
  function renderEditor() {
    const song = getSelectedSong();
    const editorEl = document.getElementById('song-editor');
    if (!editorEl) return;

    const isOrigPool = state.poolType === 'original';
    const origCard = document.getElementById('original-workshop-card');
    const debutSec = document.getElementById('orig-debut-section');
    const coverOriginsRow = document.getElementById('cover-origins-row');
    const coverMarketCard = document.getElementById('cover-market-card');
    const coverYtRow = document.getElementById('cover-youtube-row');
    const ytBtn = document.getElementById('ed-yt-link');
    const driveBtn = document.getElementById('ed-drive-link');
    const setBtn = document.getElementById('btn-toggle-setlist');
    const delBtn = document.getElementById('btn-delete-song');

    if (!song) {
      document.getElementById('ed-title').textContent = isOrigPool
        ? 'Add an original track above / 请在上方添加原创曲'
        : 'Add a song to begin / 请先添加一首歌';
      document.getElementById('ed-sub').textContent = '';
      const tierEl = document.getElementById('ed-tier');
      if (tierEl) {
        tierEl.className = 'tier-chip tier-tbd';
        tierEl.textContent = '--';
      }
      const originBadgesEl = document.getElementById('ed-origin-badges');
      if (originBadgesEl) originBadgesEl.innerHTML = '';
      if (origCard) origCard.style.display = 'none';
      if (debutSec) debutSec.style.display = 'none';
      if (coverOriginsRow) coverOriginsRow.style.display = 'none';
      if (coverMarketCard) coverMarketCard.style.display = 'none';
      if (coverYtRow) coverYtRow.style.display = 'none';
      if (ytBtn) ytBtn.style.display = 'none';
      if (driveBtn) driveBtn.style.display = 'none';
      if (setBtn) setBtn.style.display = 'none';
      if (delBtn) delBtn.style.display = 'none';
      const voteGrid = document.getElementById('emoji-vote-grid');
      if (voteGrid) voteGrid.innerHTML = '';
      const cmtList = document.getElementById('ed-comments-list');
      if (cmtList) cmtList.innerHTML = '';
      const pSum = document.getElementById('ed-emoji-pts');
      if (pSum) pSum.textContent = `TBD (0/${MEMBERS.length} rated)`;
      const pFlags = document.getElementById('ed-passion-flags');
      if (pFlags) pFlags.innerHTML = '';
      return;
    }

    if (setBtn) setBtn.style.display = 'inline-flex';
    if (delBtn) delBtn.style.display = 'inline-flex';

    const isOrig = isOriginalSong(song);
    const metrics = scoreCandidate(song);
    const scoreStr = metrics.total100 === null ? 'TBD' : `${metrics.total100.toFixed(1)}/100`;

    // Toggle Cover-only vs Original-only sections
    if (origCard) origCard.style.display = isOrig ? 'flex' : 'none';
    if (debutSec) debutSec.style.display = isOrig ? 'flex' : 'none';
    if (coverOriginsRow) coverOriginsRow.style.display = isOrig ? 'none' : 'flex';
    if (coverMarketCard) coverMarketCard.style.display = isOrig ? 'none' : 'flex';
    if (coverYtRow) coverYtRow.style.display = isOrig ? 'none' : 'flex';
    document.querySelectorAll('#bonus-strip .cover-only-flag').forEach((btn) => {
      btn.style.display = isOrig ? 'none' : 'inline-flex';
    });

    // Dynamic labels for Cover vs Original
    const lblFit = document.getElementById('lbl-fit_identity');
    const hintFit = document.getElementById('hint-fit_identity');
    const lblHype = document.getElementById('lbl-hype');
    const hintHype = document.getElementById('hint-hype');
    const hintFeas = document.getElementById('hint-feasibility');
    const bonusLbl = document.getElementById('bonus-section-label');
    const notesLbl = document.getElementById('lbl-notes');
    const notesEl = document.getElementById('ed-notes');
    const cmtInput = document.getElementById('ed-comment-input');

    if (lblFit) lblFit.textContent = '✨ Band Fit & Identity / 编制与舞台辨识';
    if (hintFit) {
      hintFit.textContent = isOrig
        ? 'Tailored for 1D·1K·1G·1B·2V·3Vo? 5=Signature dual-violin + 3-vocal original / 是否充分发挥双提琴+三女声编制特色'
        : '1=Mismatch · 3=Clean full-band fit · 5=Signature 2V+3Vo showstopper / 编制顺滑与招牌辨识度';
    }
    if (lblHype) {
      lblHype.textContent = isOrig
        ? '🎣 First-Listen Hook / 首听抓耳度'
        : '🔥 Crowd Hype / 现场互动燃度';
    }
    if (hintHype) {
      hintHype.textContent = isOrig
        ? 'Can first-time listeners get hooked & vibe by the 2nd chorus? / 没听过的观众到第二遍副歌时能否跟着嗨、跟着喊'
        : 'Live BPM groove, chants & sing-along (kept separate from Market) / 现场带动感与大合唱';
    }
    if (hintFeas) {
      hintFeas.textContent = isOrig
        ? 'Discounts Desirability by current arrangement difficulty (5=×1.00, 3=×0.90, 1.5=×0.73, 1=×0.65) / 按当前编曲最难声部折算可行性'
        : 'Discounts Desirability by rehearsal + arrangement effort (rate by hardest part: 5=×1.00, 3=×0.90, 1.5=×0.73, 1=×0.65; steeper in Tight Deadline) / 按最难声部折算排练难度';
    }
    if (bonusLbl) {
      bonusLbl.textContent = isOrig
        ? 'Stage Highlights / 舞台亮点 (drives Setlist 2V+3Vo Showcase check):'
        : 'Stage Highlights & Priority Bonuses / 舞台亮点与战略加分 (+2 each):';
    }
    if (notesLbl) {
      notesLbl.textContent = isOrig
        ? 'Arrangement & Rehearsal Notes / 编曲与排练备注 (BPM shifts, harmonies, Drive notes...):'
        : 'Arrangement Notes / 编排与排练备注 (Key, BPM, Sheets...):';
    }
    if (notesEl) {
      notesEl.placeholder = isOrig
        ? 'e.g. Tempo shifts 128→145 in bridge, dual violin harmony in chorus 2 (keep unreleased lyrics in Drive)...'
        : 'e.g. +2 key for female vocals, Justin has piano sheets ready...';
    }
    if (cmtInput) {
      cmtInput.placeholder = isOrig
        ? 'Add band feedback (do not paste unreleased lyrics here)... / 写下编曲或排练建议（未发布歌词请放 Drive）...'
        : 'Add a comment or pitch note... / 写下推荐理由、谱子或排练看法...';
    }

    document.getElementById('ed-title').textContent = isOrig ? `💎 ${song.title}` : song.title;
    const previewTitle = document.getElementById('sheet-preview-title');
    if (previewTitle) previewTitle.textContent = `${isOrig ? '💎 ' : ''}${song.title} · ${scoreStr}`;

    const originBadgesEl = document.getElementById('ed-origin-badges');
    if (originBadgesEl) {
      if (isOrig) {
        const stMeta = getOriginalStageMeta(song.original && song.original.stage);
        const readyCls = isOriginalStageReady(stMeta.id) ? 'ready' : '';
        originBadgesEl.innerHTML = `<span class="orig-badge">💎 Original</span> <span class="stage-chip ${readyCls}">${escapeHtml(stMeta.bilingual)}</span>`;
      } else {
        originBadgesEl.innerHTML = renderOriginBadgesHtml(song.origins, song.fan_requests);
      }
    }

    const tierEl = document.getElementById('ed-tier');
    if (tierEl) {
      tierEl.className = `tier-chip ${metrics.tier.cls}`;
      tierEl.textContent = `${metrics.tier.label} · ${scoreStr}`;
    }

    const subEl = document.getElementById('ed-sub');
    if (subEl) {
      const formulaLine =
        metrics.desirability !== null
          ? `Desirability ${metrics.desirability.toFixed(1)} × ${metrics.feasMult.mult.toFixed(2)}${metrics.feasMult.isEst ? ' (est.)' : ''}${metrics.bonusPts ? ` + ${metrics.bonusPts}` : ''} = ${metrics.total100.toFixed(1)}`
          : 'Unrated / 待评估';
      if (isOrig) {
        const orig = song.original || normalizeOriginalMeta({});
        const bpmStr = orig.bpm === '?' ? 'BPM ?' : `BPM ${orig.bpm}`;
        subEl.textContent = `🚩 Lead ${formatMemberShort(orig.lead)} · ♩ ${bpmStr} · ${formulaLine}`;
      } else {
        subEl.textContent = `${song.artist}${song.tie_in ? ` · ${song.tie_in}` : ''} · ${formulaLine}`;
      }
    }

    // Header Action Buttons (YouTube for Covers, Google Drive for Originals)
    if (ytBtn) {
      ytBtn.style.display = isOrig ? 'none' : 'inline-flex';
      if (!isOrig) {
        ytBtn.href = getSongYoutubeHref(song);
        ytBtn.textContent = song.youtube_url ? '▶ YouTube MV' : '▶ YouTube';
      }
    }
    if (driveBtn) {
      if (isOrig) {
        const dUrl = song.original && song.original.drive_url;
        driveBtn.style.display = 'inline-flex';
        driveBtn.href = dUrl || '#ed-orig-drive';
        driveBtn.target = dUrl ? '_blank' : '_self';
        driveBtn.textContent = dUrl ? '📁 Drive ↗' : '📁 Link Drive';
      } else {
        driveBtn.style.display = 'none';
      }
    }

    const inSetlist = state.setlist.some((s) => s.source === 'candidate' && s.songId === song.id);
    if (setBtn) {
      setBtn.textContent = inSetlist ? '✓ In Setlist / 已在歌单 (移除)' : '＋ Add to Setlist / 加入歌单';
      setBtn.classList.toggle('primary', !inSetlist);
    }

    if (isOrig) {
      renderOriginalWorkshop(song);
    } else {
      // Origin Tag Pills (Multi-Select) + Fan Count
      document.querySelectorAll('#origin-tag-pills [data-origin]').forEach((btn) => {
        btn.classList.toggle('active', song.origins.includes(btn.getAttribute('data-origin')));
      });
      const fanCountEl = document.getElementById('ed-fan-count');
      if (fanCountEl && Number(fanCountEl.value) !== song.fan_requests) {
        fanCountEl.value = String(song.fan_requests || 0);
      }

      // Market Score Card (OS 0-5 + CN 0-5 x 50%)
      const mTotalEl = document.getElementById('ed-market-total');
      if (mTotalEl) {
        mTotalEl.textContent = `${metrics.displayMarket.toFixed(1)} / ${metrics.displayMarketMax}`;
      }
      const mSrcEl = document.getElementById('ed-market-src');
      if (mSrcEl) {
        mSrcEl.textContent = song.market_manual ? 'Manual / 手动微调' : song.market_source;
        mSrcEl.className = `p-pill ${song.market_manual ? 'warn' : 'ok'}`;
      }
      document.getElementById('ed-os-val').textContent = song.market_os.toFixed(1);
      document.getElementById('rng-os').value = String(song.market_os);
      document.getElementById('ed-cn-val').textContent = `${song.market_cn.toFixed(1)} (+${metrics.cnHalf.toFixed(1)})`;
      document.getElementById('rng-cn').value = String(song.market_cn);
      document.getElementById('ed-market-breakdown').textContent =
        song.market_breakdown || 'Auto-scored from multi-dimensional charts / 多维度榜单自动测算';
    }

    // 9-Member 1-10 Passion Rating Grid (60% Avg + 40% Top-3; Unrated = —)
    const pStats = metrics.passion;
    const authorIds = isOrig ? getCreditedAuthorIds(song) : new Set();
    const passionSummaryEl = document.getElementById('ed-emoji-pts');
    if (passionSummaryEl) {
      if (pStats.blended !== null) {
        const authNote =
          isOrig && pStats.excludedTopCount > 0
            ? pStats.authorOnlyTop
              ? ' · ✍️ author-only so far'
              : ' · ✍️ excl. from Top3'
            : '';
        passionSummaryEl.textContent = `${pStats.blended.toFixed(1)} / 10 (Avg ${pStats.avg.toFixed(1)} · Top3 ${pStats.topAvg.toFixed(1)} · ${pStats.count}/${MEMBERS.length}${authNote})`;
      } else {
        passionSummaryEl.textContent = `TBD (0/${MEMBERS.length} rated)`;
      }
    }
    const flagsEl = document.getElementById('ed-passion-flags');
    if (flagsEl) {
      const fHtml = [];
      if (pStats.isPendingQuorum) {
        fHtml.push(
          `<span class="p-flag-pending">⏳ ${pStats.count}/${MEMBERS.length} rated · 待更多成员打分</span>`
        );
      }
      if (pStats.isPolarizing) {
        fHtml.push(
          `<span class="p-flag-polar">⚡ Polarizing (${pStats.lowCount} rated ≤${PASSION_LOW_CUTOFF}) / 分歧较大</span>`
        );
      }
      flagsEl.innerHTML = fHtml.join(' ');
    }
    const voteGrid = document.getElementById('emoji-vote-grid');
    if (voteGrid) {
      const scoreOpts = (curVal) => {
        const opts = [`<option value="" ${curVal === null ? 'selected' : ''}>—</option>`];
        const minN = curVal === 0 ? 0 : 1;
        for (let n = 10; n >= minN; n--) {
          opts.push(`<option value="${n}" ${curVal === n ? 'selected' : ''}>${n}</option>`);
        }
        return opts.join('');
      };
      voteGrid.innerHTML = MEMBERS.map((m) => {
        const rawVal = song.passion && song.passion[m.id] !== undefined ? song.passion[m.id] : null;
        const val = rawVal !== null && rawVal !== '' ? Number(rawVal) : null;
        const tierCls = val === null ? '' : val >= 8 ? 'p-high' : val >= 4 ? 'p-mid' : 'p-low';
        const isAuthor = authorIds.has(m.id);
        const authorTag = isAuthor
          ? '<span class="author-mark" title="Credited author: counts in Avg, excluded from Top-3 boost / 署名作者：计入均分，不计入 Top-3 加权">✍️</span>'
          : '';
        return `
          <div class="passion-tile ${tierCls}">
            <span class="passion-name"><span>${m.emoji}</span><span>${escapeHtml(m.name)}</span>${authorTag}</span>
            <select class="passion-select" data-member-passion="${m.id}" aria-label="${escapeHtml(m.name)} Passion Score (1-10)">
              ${scoreOpts(val)}
            </select>
          </div>
        `;
      }).join('');
      voteGrid.querySelectorAll('[data-member-passion]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const mid = sel.getAttribute('data-member-passion');
          if (!mid) return;
          if (!song.passion || typeof song.passion !== 'object') song.passion = {};
          if (sel.value === '') {
            delete song.passion[mid];
          } else {
            song.passion[mid] = Math.round(clamp(0, 10, Number(sel.value)));
          }
          onSongMutated();
        });
      });
    }

    // Stage Ratings (Band Fit & Identity + Crowd Hype / First-Listen Hook) & Feasibility Discount Multiplier (0.5 steps)
    ['fit_identity', 'hype', 'feasibility'].forEach((field) => {
      const val = Number(song[field]) || 0;
      const lbl = document.getElementById(`val-${field}`);
      if (lbl) {
        if (field === 'feasibility') {
          const mTxt = `×${metrics.feasMult.mult.toFixed(2)}`;
          lbl.textContent = val > 0 ? `${fmtHalf(val)} / 5 (${mTxt})` : `TBD (est. ${mTxt})`;
        } else {
          lbl.textContent = val > 0 ? `${fmtHalf(val)} / 5` : 'TBD / 待评';
        }
      }
      const rng = document.querySelector(`.core-range[data-field-range="${field}"]`);
      if (rng) rng.value = String(val);
      const box = document.querySelector(`.score-pills[data-field="${field}"]`);
      if (box) {
        box.innerHTML = [0, 1, 2, 3, 4, 5]
          .map((n) => {
            const label = n === 0 ? 'TBD' : String(n);
            const active = n === val;
            return `<button type="button" class="score-num-btn ${active ? 'active' : ''}" data-val="${n}">${label}</button>`;
          })
          .join('');
        box.querySelectorAll('.score-num-btn').forEach((btn) => {
          btn.addEventListener('click', () => {
            song[field] = roundHalf(btn.getAttribute('data-val'));
            onSongMutated();
          });
        });
      }
    });

    // Highlights & Priority Bonuses
    document.querySelectorAll('#bonus-strip [data-flag]').forEach((btn) => {
      const flag = btn.getAttribute('data-flag');
      btn.classList.toggle('active', Boolean(song[flag]));
    });

    // YouTube URL, Bottleneck & Notes
    const ytInput = document.getElementById('ed-youtube-url');
    if (ytInput && document.activeElement !== ytInput) ytInput.value = song.youtube_url || '';
    const bnEl = document.getElementById('ed-bottleneck');
    if (bnEl && bnEl.value !== song.bottleneck) bnEl.value = song.bottleneck || '';
    if (notesEl && document.activeElement !== notesEl) notesEl.value = song.notes || '';

    // Per-Song Band Comments Thread
    renderCommentsSection(song);
  }

  function populateCommentAuthors() {
    const sel = document.getElementById('ed-comment-author');
    if (!sel || sel.options.length > 0) return;
    const opts = MEMBERS.map((m) => `<option value="${m.id}">${m.emoji} ${escapeHtml(m.name)}</option>`);
    opts.push('<option value="band">🎸 Band Note / 乐队备注</option>');
    sel.innerHTML = opts.join('');
  }

  function renderCommentsSection(song) {
    populateCommentAuthors();
    const listEl = document.getElementById('ed-comments-list');
    const countEl = document.getElementById('ed-comment-count');
    if (!listEl) return;
    const comments = Array.isArray(song.comments) ? song.comments : [];
    if (countEl) {
      countEl.textContent = `${comments.length} comment${comments.length === 1 ? '' : 's'} / ${comments.length} 条`;
    }
    if (!comments.length) {
      listEl.innerHTML =
        '<div class="slider-hint">No comments yet — add a pitch reason, sheet note, or arrangement idea below! / 暂无成员评论，可在下方记录推荐理由、谱子或排练想法。</div>';
      return;
    }
    listEl.innerHTML = comments
      .map(
        (c, idx) => `
          <div class="comment-item">
            <div style="min-width: 0; flex: 1;">
              <div class="comment-author">${escapeHtml(formatAuthorLabel(c.author))}${c.date ? ` <span class="p-meta" style="font-weight: 400;">· ${escapeHtml(c.date)}</span>` : ''}</div>
              <div class="comment-text">${escapeHtml(c.text)}</div>
            </div>
            <button type="button" class="p-btn danger" data-del-cmt="${idx}" style="padding: 0.16rem 0.42rem; font-size: 0.68rem;" title="Delete comment / 删除评论">✕</button>
          </div>
        `
      )
      .join('');
    listEl.querySelectorAll('[data-del-cmt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-del-cmt'));
        if (Array.isArray(song.comments) && idx >= 0 && idx < song.comments.length) {
          song.comments.splice(idx, 1);
          onSongMutated();
        }
      });
    });
  }

  function handleAddComment() {
    const song = getSelectedSong();
    const authorEl = document.getElementById('ed-comment-author');
    const inputEl = document.getElementById('ed-comment-input');
    if (!song || !inputEl) return;
    const text = inputEl.value.trim();
    if (!text) return;
    if (!Array.isArray(song.comments)) song.comments = [];
    song.comments.push({
      id: makeId('cmt'),
      author: authorEl ? authorEl.value : 'band',
      text,
      date: new Date().toISOString().slice(0, 10),
    });
    inputEl.value = '';
    onSongMutated();
  }

  function syncSetlistFromCandidate(song) {
    const isOrig = isOriginalSong(song);
    const orig = isOrig && song.original ? song.original : null;
    state.setlist.forEach((slot) => {
      if (slot.source === 'candidate' && slot.songId === song.id) {
        slot.title = song.title;
        slot.artist = song.artist;
        slot.os = song.market_os;
        slot.cn = song.market_cn;
        slot.identity = song.fit_identity;
        slot.feasibility = song.feasibility;
        slot.hl_violins = song.hl_violins;
        slot.hl_vocals = song.hl_vocals;
        slot.origins = isOrig ? [] : [...song.origins];
        slot.youtube_url = song.youtube_url || '';
        slot.isOriginal = isOrig;
        slot.stage = orig ? orig.stage : '';
        slot.lead = orig ? orig.lead : '';
        slot.bpm = orig ? orig.bpm : '';
        slot.drive_url = orig ? orig.drive_url : '';
      }
    });
  }

  function onSongMutated() {
    const song = getSelectedSong();
    if (song) syncSetlistFromCandidate(song);
    saveLocalState();
    renderCandidateList();
    renderEditor();
    renderMatrixSvg();
    renderSetlistStage();
  }

  // --- SVG Band Decision Matrix (2D Quadrant & 6D Radar) ---
  function getSvgThemeColors() {
    const cs = getComputedStyle(document.body);
    return {
      text: cs.getPropertyValue('--text-primary').trim() || '#f8fafc',
      muted: cs.getPropertyValue('--text-secondary').trim() || '#94a3b8',
      accent: cs.getPropertyValue('--accent-primary').trim() || '#e61900',
      cyan: cs.getPropertyValue('--accent-cyan').trim() || '#ffa600',
      grid: 'rgba(148, 163, 184, 0.22)',
    };
  }

  function renderMatrixSvg() {
    const svg = document.getElementById('planner-svg');
    if (!svg) return;
    if (state.chartMode === 'radar6') {
      drawSixAxisRadar(svg);
    } else {
      drawQuadrantMatrix(svg);
    }
  }

  function drawQuadrantMatrix(svg) {
    const compact = isCompactChart();
    const W = compact ? 380 : 520;
    const H = compact ? 290 : 300;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const padL = compact ? 38 : 48;
    const padR = 16;
    const padT = 20;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const colors = getSvgThemeColors();

    const xToPx = (x) => padL + (clamp(20, 100, x) - 20) / 80 * plotW;
    const yToPx = (y) => padT + plotH - ((clamp(0.8, 5.2, y) - 0.8) / 4.4) * plotH;

    // Quadrant split at X = Desirability 68, Y = Feasibility 3.0
    const midX = xToPx(68);
    const midY = yToPx(3.0);

    const isOrigPool = state.poolType === 'original';
    const items = getSortedCandidates(false, state.poolType);
    const parts = [];

    // Shaded Top-Right "Lock In / Priority Build" & Bottom-Right "Challenge / Big Project" zones
    parts.push(
      `<rect x="${midX}" y="${padT}" width="${padL + plotW - midX}" height="${midY - padT}" fill="rgba(16, 185, 129, 0.08)" rx="4"/>`
    );
    parts.push(
      `<rect x="${midX}" y="${midY}" width="${padL + plotW - midX}" height="${padT + plotH - midY}" fill="rgba(168, 85, 247, 0.07)" rx="4"/>`
    );
    parts.push(
      `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="${colors.grid}" stroke-width="1"/>`
    );
    // Dashed quadrant dividers
    parts.push(
      `<line x1="${midX}" y1="${padT}" x2="${midX}" y2="${padT + plotH}" stroke="${colors.grid}" stroke-dasharray="4 4" stroke-width="1.2"/>`
    );
    parts.push(
      `<line x1="${padL}" y1="${midY}" x2="${padL + plotW}" y2="${midY}" stroke="${colors.grid}" stroke-dasharray="4 4" stroke-width="1.2"/>`
    );

    // Quadrant Labels
    const qFont = compact ? 9 : 10;
    if (isOrigPool) {
      parts.push(
        `<text x="${padL + plotW - 6}" y="${padT + 13}" text-anchor="end" font-size="${qFont}" font-weight="700" fill="#10b981">🟢 PRIORITY BUILD / 优先推进</text>`
      );
      parts.push(
        `<text x="${padL + 6}" y="${padT + 13}" text-anchor="start" font-size="${qFont}" font-weight="700" fill="#38bdf8">🔵 KEEP POLISHING / 继续打磨</text>`
      );
      parts.push(
        `<text x="${padL + plotW - 6}" y="${padT + plotH - 6}" text-anchor="end" font-size="${qFont}" font-weight="700" fill="#c084fc">🟣 BIG PROJECT / 大工程</text>`
      );
      parts.push(
        `<text x="${padL + 6}" y="${padT + plotH - 6}" text-anchor="start" font-size="${qFont}" font-weight="700" fill="#38bdf8">🔵 POLISH &amp; SIMPLIFY / 打磨简化</text>`
      );
      parts.push(
        `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="${qFont}" fill="${colors.muted}">Desirability / 想演度 (Passion 50% + Fit&amp;Id 25% + Hook 25%) →</text>`
      );
    } else {
      parts.push(
        `<text x="${padL + plotW - 6}" y="${padT + 13}" text-anchor="end" font-size="${qFont}" font-weight="700" fill="#10b981">🟢 LOCK IN / 闭眼定曲</text>`
      );
      parts.push(
        `<text x="${padL + 6}" y="${padT + 13}" text-anchor="start" font-size="${qFont}" font-weight="700" fill="#f59e0b">🟡 QUICK WIN / 速成</text>`
      );
      parts.push(
        `<text x="${padL + plotW - 6}" y="${padT + plotH - 6}" text-anchor="end" font-size="${qFont}" font-weight="700" fill="#c084fc">🟣 CHALLENGE / 硬核挑战</text>`
      );
      parts.push(
        `<text x="${padL + 6}" y="${padT + plotH - 6}" text-anchor="start" font-size="${qFont}" font-weight="700" fill="#94a3b8">⚪ PARK / 暂缓</text>`
      );
      parts.push(
        `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="${qFont}" fill="${colors.muted}">Desirability / 想演度 (Passion + Fit&amp;Id + Market + Hype) →</text>`
      );
    }
    parts.push(
      `<text x="13" y="${padT + plotH / 2}" text-anchor="middle" font-size="${qFont}" fill="${colors.muted}" transform="rotate(-90 13 ${padT + plotH / 2})">Feasibility / 排练可行性 (1→5) →</text>`
    );

    // Plot selected song cleanly (and optionally subtle unlabeled dots for the rest of the pool)
    const selSong = getSelectedSong();
    const toPlot = state.quadShowAll
      ? [...items].sort((a, b) => (a.song.id === state.selectedId ? 1 : b.song.id === state.selectedId ? -1 : 0))
      : items.filter(({ song }) => selSong && song.id === selSong.id);

    toPlot.forEach(({ song, metrics }) => {
      const cx = xToPx(metrics.quadX);
      const cy = yToPx(metrics.quadY);
      const isSel = selSong && song.id === selSong.id;
      const fill = metrics.tier.color;

      if (!isSel) {
        // Subtle unlabeled background dot when "+All Dots" is toggled on (never overlaps text!)
        parts.push(`<g class="matrix-dot" data-dot-id="${escapeHtml(song.id)}" style="cursor: pointer;">`);
        parts.push(`<title>${escapeHtml(song.title)} · Want ${metrics.quadX.toFixed(0)} · Feas ${fmtHalf(song.feasibility)}</title>`);
        parts.push(`<circle cx="${cx}" cy="${cy}" r="4.5" fill="${fill}" fill-opacity="0.42" stroke="${fill}" stroke-width="1"/>`);
        parts.push(`<circle cx="${cx}" cy="${cy}" r="14" fill="transparent"/>`);
        parts.push('</g>');
        return;
      }

      const r = 8 + metrics.passion.ratio * 9;
      const baseName = song.title.length > 22 ? `${song.title.slice(0, 21)}…` : song.title;
      const shortName = metrics.isUnrated ? `${baseName} (TBD)` : baseName;
      const coordTag = `Want ${metrics.quadX.toFixed(0)} · Feas ${song.feasibility > 0 ? fmtHalf(song.feasibility) : 'TBD'}`;

      // Dashed guide lines to X and Y axes for instant readability
      parts.push(`<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${padT + plotH}" stroke="${colors.cyan}" stroke-opacity="0.4" stroke-dasharray="3 3" stroke-width="1"/>`);
      parts.push(`<line x1="${padL}" y1="${cy}" x2="${cx}" y2="${cy}" stroke="${colors.cyan}" stroke-opacity="0.4" stroke-dasharray="3 3" stroke-width="1"/>`);

      parts.push(`<g class="matrix-dot" data-dot-id="${escapeHtml(song.id)}" style="cursor: pointer;">`);
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="none" stroke="${colors.cyan}" stroke-width="2" stroke-dasharray="3 2"/>`);
      parts.push(
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" fill-opacity="${metrics.isUnrated ? 0.3 : 0.92}" stroke="#ffffff" stroke-width="2" ${metrics.isUnrated ? 'stroke-dasharray="3 2"' : ''}/>`
      );
      parts.push(`<circle cx="${cx}" cy="${cy}" r="22" fill="transparent"/>`);

      const labelAnchor = cx > padL + plotW * 0.62 ? 'end' : 'start';
      const labelDx = labelAnchor === 'end' ? -(r + 8) : r + 8;
      parts.push(
        `<text x="${cx + labelDx}" y="${cy - 2}" text-anchor="${labelAnchor}" font-size="11" font-weight="800" fill="${colors.text}">${escapeHtml(shortName)}</text>`
      );
      parts.push(
        `<text x="${cx + labelDx}" y="${cy + 12}" text-anchor="${labelAnchor}" font-size="9.5" font-weight="600" fill="${colors.cyan}">${escapeHtml(coordTag)}</text>`
      );
      parts.push('</g>');
    });

    svg.innerHTML = parts.join('');
    svg.querySelectorAll('[data-dot-id]').forEach((g) => {
      g.addEventListener('click', () => {
        const id = g.getAttribute('data-dot-id');
        if (!id) return;
        state.selectedId = id;
        renderCandidateList();
        renderEditor();
        renderMatrixSvg();
      });
    });
  }

  function drawSixAxisRadar(svg) {
    const compact = isCompactChart();
    const W = compact ? 380 : 520;
    const H = compact ? 295 : 300;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const song = getSelectedSong();
    const colors = getSvgThemeColors();
    if (!song) {
      svg.innerHTML = '';
      return;
    }

    const cx = W / 2;
    const cy = H / 2 + 4;
    const R = compact ? 92 : 106;
    const isOrig = isOriginalSong(song);
    const axes = isOrig
      ? [
          { label: 'Passion / 热爱度', key: 'passion' },
          { label: 'Fit & Identity / 编制辨识', key: 'fit_identity' },
          { label: 'First-Listen Hook / 抓耳度', key: 'hype' },
          { label: 'Feasibility / 可行性', key: 'feasibility' },
        ]
      : [
          { label: 'Passion / 热爱度', key: 'passion' },
          { label: 'Fit & Identity / 编制辨识', key: 'fit_identity' },
          { label: 'Market / 市场', key: 'market' },
          { label: 'Crowd Hype / 燃度', key: 'hype' },
          { label: 'Feasibility / 可行性', key: 'feasibility' },
        ];

    const pointFor = (idx, ratio) => {
      const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / axes.length;
      return [cx + Math.cos(ang) * R * clamp(0.08, 1, ratio), cy + Math.sin(ang) * R * clamp(0.08, 1, ratio)];
    };

    const getRatios = (s) => {
      const m = scoreCandidate(s);
      if (isOrig) {
        return [
          m.passion.ratio,
          (Number(s.fit_identity) || 0) / 5,
          (Number(s.hype) || 0) / 5,
          (Number(s.feasibility) || 0) / 5,
        ];
      }
      return [
        m.passion.ratio,
        (Number(s.fit_identity) || 0) / 5,
        m.marketRatio,
        (Number(s.hype) || 0) / 5,
        (Number(s.feasibility) || 0) / 5,
      ];
    };

    const parts = [];
    // Concentric rings
    [0.25, 0.5, 0.75, 1.0].forEach((lvl) => {
      const pts = axes.map((_, i) => pointFor(i, lvl).join(',')).join(' ');
      parts.push(`<polygon points="${pts}" fill="none" stroke="${colors.grid}" stroke-width="1"/>`);
    });

    // Axis spokes & labels
    axes.forEach((ax, i) => {
      const [px, py] = pointFor(i, 1.0);
      parts.push(`<line x1="${cx}" y1="${cy}" x2="${px}" y2="${py}" stroke="${colors.grid}" stroke-width="1"/>`);
      const [lx, ly] = pointFor(i, 1.2);
      const anchor = Math.abs(lx - cx) < 12 ? 'middle' : lx > cx ? 'start' : 'end';
      parts.push(
        `<text x="${lx}" y="${ly + 3}" text-anchor="${anchor}" font-size="${compact ? 9.5 : 10.5}" font-weight="700" fill="${colors.muted}">${ax.label}</text>`
      );
    });

    // Pool Average dashed overlay (same poolType only)
    const peerPool = getPoolCandidates(isOrig ? 'original' : 'cover');
    if (peerPool.length > 1) {
      const avg = axes.map(() => 0);
      peerPool.forEach((c) => {
        const r = getRatios(c);
        r.forEach((v, i) => { avg[i] += v / peerPool.length; });
      });
      const avgPts = avg.map((v, i) => pointFor(i, v).join(',')).join(' ');
      parts.push(
        `<polygon points="${avgPts}" fill="rgba(56, 189, 248, 0.10)" stroke="#38bdf8" stroke-width="1.4" stroke-dasharray="4 3"/>`
      );
    }

    // Selected Song polygon
    const selRatios = getRatios(song);
    const selPts = selRatios.map((v, i) => pointFor(i, v).join(',')).join(' ');
    parts.push(
      `<polygon points="${selPts}" fill="rgba(255, 166, 0, 0.24)" stroke="${colors.cyan}" stroke-width="2.4"/>`
    );
    selRatios.forEach((v, i) => {
      const [px, py] = pointFor(i, v);
      parts.push(`<circle cx="${px}" cy="${py}" r="4" fill="${colors.cyan}" stroke="#ffffff" stroke-width="1.2"/>`);
    });

    // Mini legend
    parts.push(
      `<text x="10" y="16" font-size="9.5" font-weight="700" fill="${colors.cyan}">● ${escapeHtml(song.title.slice(0, 24))}</text>`
    );
    parts.push(
      `<text x="${W - 10}" y="16" text-anchor="end" font-size="9.5" fill="#38bdf8">┄ Pool Avg / 候选均值</text>`
    );

    svg.innerHTML = parts.join('');
  }

  // --- Gig Setlist Builder & Health Check ---
  function toggleSelectedInSetlist() {
    const song = getSelectedSong();
    if (!song) return;
    const idx = state.setlist.findIndex((s) => s.source === 'candidate' && s.songId === song.id);
    if (idx >= 0) {
      state.setlist.splice(idx, 1);
    } else {
      const isOrig = isOriginalSong(song);
      const orig = isOrig && song.original ? song.original : null;
      const defaultRole = isOrig
        ? song.hl_violins && song.hl_vocals
          ? 'showcase'
          : song.hype > 0 && song.hype <= 2
          ? 'ballad'
          : 'showcase'
        : state.setlist.length === 0
        ? 'opener'
        : song.hl_violins && song.hl_vocals
        ? 'showcase'
        : song.hype > 0 && song.hype <= 2
        ? 'ballad'
        : 'hype';
      state.setlist.push({
        uid: makeId('slot'),
        songId: song.id,
        title: song.title,
        artist: song.artist,
        source: 'candidate',
        role: defaultRole,
        os: song.market_os,
        cn: song.market_cn,
        identity: song.fit_identity,
        feasibility: song.feasibility,
        hl_violins: song.hl_violins,
        hl_vocals: song.hl_vocals,
        origins: isOrig ? [] : [...song.origins],
        youtube_url: song.youtube_url || '',
        isOriginal: isOrig,
        stage: orig ? orig.stage : '',
        lead: orig ? orig.lead : '',
        bpm: orig ? orig.bpm : '',
        drive_url: orig ? orig.drive_url : '',
      });
    }
    saveLocalState();
    renderAll();
  }

  function addRepertoireTrackToSetlist(trackIdx) {
    const tracks = (state.snapshot && state.snapshot.repertoire_tracks) || [];
    const tr = tracks[trackIdx];
    if (!tr) return;

    // Look up matching Radar entity if available for accurate OS/CN crowd balance
    const entities = (state.snapshot && state.snapshot.entities) || [];
    const matched = entities.find(
      (e) => e.item_type === 'song' && fuzzyScore(tr.title, e.canonical_title) >= 0.85
    );
    const market = matched ? computeMarketFromRadarEntity(matched) : { market_os: 3.8, market_cn: 3.6 };

    state.setlist.push({
      uid: makeId('rep'),
      songId: `rep-${trackIdx}`,
      title: tr.title,
      artist: tr.artist || tr.origin || 'Repertoire',
      source: 'repertoire',
      role: state.setlist.length === 0 ? 'opener' : 'hype',
      os: market.market_os,
      cn: market.market_cn,
      identity: 4,
      feasibility: 5, // Already known from songs.html!
      hl_violins: true,
      hl_vocals: true,
      origins: ['popular'],
    });
    saveLocalState();
    renderSetlistStage();
  }

  function renderSetlistStage() {
    const badge = document.getElementById('setlist-count-badge');
    if (badge) badge.textContent = String(state.setlist.length);
    const mnavSet = document.getElementById('mnav-setlist');
    if (mnavSet) mnavSet.textContent = `🎤 Setlist (${state.setlist.length})`;

    const listEl = document.getElementById('setlist-items');
    const kpiEl = document.getElementById('health-kpis');
    const checksEl = document.getElementById('health-checks');
    if (!listEl || !kpiEl || !checksEl) return;

    if (!state.setlist.length) {
      listEl.innerHTML =
        '<div class="p-meta" style="padding: 1rem 0.2rem;">Your gig setlist is empty — add songs from the Candidate Pool or import already-known tracks from songs.html above! / 歌单为空，请从候选池点「加入歌单」或上方导入 songs.html 已会曲目。</div>';
    } else {
      listEl.innerHTML = state.setlist
        .map((slot, i) => {
          const roleOpts = SETLIST_ROLES.map(
            (r) => `<option value="${r.id}" ${r.id === slot.role ? 'selected' : ''}>${r.label}</option>`
          ).join('');
          const isOrig = Boolean(slot.isOriginal);
          let linkChip = '';
          let srcTag = '';
          let subLine = '';
          if (isOrig) {
            const stMeta = getOriginalStageMeta(slot.stage);
            const ready = isOriginalStageReady(stMeta.id);
            linkChip = slot.drive_url
              ? `<a class="drive-chip" href="${escapeHtml(slot.drive_url)}" target="_blank" rel="noopener noreferrer" title="Open Google Drive / 打开 Drive">📁 Drive</a>`
              : '';
            srcTag = `<span class="orig-badge">💎 Original</span> <span class="stage-chip ${ready ? 'ready' : 'unready'}">${escapeHtml(stMeta.label)}</span>`;
            const bpmTxt = slot.bpm && slot.bpm !== '?' ? `BPM ${slot.bpm}` : 'BPM ?';
            subLine = `🚩 Lead ${escapeHtml(formatMemberShort(slot.lead))} · ♩ ${escapeHtml(bpmTxt)}`;
          } else {
            linkChip = `<a class="yt-chip" href="${escapeHtml(getSongYoutubeHref(slot))}" target="_blank" rel="noopener noreferrer">▶ YT</a>`;
            srcTag =
              slot.source === 'repertoire'
                ? '<span class="p-pill ok" style="font-size: 0.6rem;">songs.html / 已会</span>'
                : renderOriginBadgesHtml(slot.origins || slot.origin);
            subLine = `${escapeHtml(slot.artist)} · OS ${Number(slot.os).toFixed(1)} · CN ${Number(slot.cn).toFixed(1)}`;
          }

          return `
            <div class="setlist-row">
              <span class="p-meta" style="font-weight: 800; text-align: center;">${i + 1}</span>
              <div style="min-width: 0;">
                <div style="font-weight: 800; font-size: 0.88rem; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                  ${isOrig ? '💎 ' : ''}${escapeHtml(slot.title)} ${linkChip} ${srcTag}
                </div>
                <div class="p-meta" style="font-size: 0.7rem;">
                  ${subLine}
                </div>
              </div>
              <select class="p-select setlist-role-sel" data-slot-role="${i}" style="padding: 0.28rem 0.45rem; font-size: 0.72rem;">
                ${roleOpts}
              </select>
              <div style="display: flex; gap: 0.22rem;">
                <button class="p-btn" type="button" data-slot-up="${i}" style="padding: 0.24rem 0.42rem;" ${i === 0 ? 'disabled' : ''}>↑</button>
                <button class="p-btn" type="button" data-slot-dn="${i}" style="padding: 0.24rem 0.42rem;" ${i === state.setlist.length - 1 ? 'disabled' : ''}>↓</button>
                <button class="p-btn danger" type="button" data-slot-del="${i}" style="padding: 0.24rem 0.42rem;">✕</button>
              </div>
            </div>
          `;
        })
        .join('');

      listEl.querySelectorAll('[data-slot-role]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const i = Number(sel.getAttribute('data-slot-role'));
          if (state.setlist[i]) {
            state.setlist[i].role = sel.value;
            saveLocalState();
            renderSetlistStage();
          }
        });
      });
      listEl.querySelectorAll('[data-slot-up]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-slot-up'));
          if (i > 0) {
            [state.setlist[i - 1], state.setlist[i]] = [state.setlist[i], state.setlist[i - 1]];
            saveLocalState();
            renderSetlistStage();
          }
        });
      });
      listEl.querySelectorAll('[data-slot-dn]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-slot-dn'));
          if (i < state.setlist.length - 1) {
            [state.setlist[i + 1], state.setlist[i]] = [state.setlist[i], state.setlist[i + 1]];
            saveLocalState();
            renderSetlistStage();
          }
        });
      });
      listEl.querySelectorAll('[data-slot-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-slot-del'));
          state.setlist.splice(i, 1);
          saveLocalState();
          renderAll();
        });
      });
    }

    // Health Check KPIs + Diagnostics
    const n = state.setlist.length;
    const estMins = Math.round(n * 3.9);
    const showcaseCount = state.setlist.filter(
      (s) => s.role === 'showcase' || (s.hl_violins && s.hl_vocals) || s.identity >= 4
    ).length;
    const origSlots = state.setlist.filter((s) => Boolean(s.isOriginal));
    const origCount = origSlots.length;

    kpiEl.innerHTML = `
      <div class="health-kpi">
        <div class="health-kpi-val">${n}</div>
        <div class="health-kpi-lbl">Tracks / 曲目数</div>
      </div>
      <div class="health-kpi">
        <div class="health-kpi-val">~${estMins}m</div>
        <div class="health-kpi-lbl">Est. Runtime / 预计时长</div>
      </div>
      <div class="health-kpi">
        <div class="health-kpi-val">${showcaseCount}/${n || 0}</div>
        <div class="health-kpi-lbl">🎻2V+3Vo / 招牌曲</div>
      </div>
      <div class="health-kpi">
        <div class="health-kpi-val" style="color: ${origCount > 0 ? '#c084fc' : 'var(--text-primary)'};">${origCount}/${n || 0}</div>
        <div class="health-kpi-lbl">💎 Originals / 原创</div>
      </div>
    `;

    if (!n) {
      checksEl.innerHTML =
        '<div class="health-item">Add at least 3–5 tracks to unlock full Sydney Dual-Crowd, Vocal Stamina, Originals Readiness, and Rehearsal Load diagnostics. / 加入 3–5 首歌后自动生成悉尼双受众平衡、女主唱续航、原创就绪与排练负载体检。</div>';
      return;
    }

    const diagnostics = [];
    const hasOpener = state.setlist[0].role === 'opener';
    const hasEncore = state.setlist[n - 1].role === 'encore';
    diagnostics.push({
      cls: hasOpener && hasEncore ? 'ok' : 'warn',
      text:
        hasOpener && hasEncore
          ? '✅ Opener & Encore anchored cleanly at start & finish. / 开场曲与安可压轴位置合理。'
          : '⚠️ Setlist structure: Assign Slot #1 as Opener and the last slot as Encore for strong gig pacing. / 建议将第 1 首设为开场炸场、最后一首设为安可压轴。',
    });

    // Originals Readiness & Placement Checks
    if (origCount > 0) {
      const unreadyOrigs = origSlots.filter((s) => !isOriginalStageReady(s.stage));
      if (unreadyOrigs.length > 0) {
        const names = unreadyOrigs
          .map((s) => `${escapeHtml(s.title)} (${escapeHtml(getOriginalStageMeta(s.stage).label)})`)
          .join(', ');
        diagnostics.push({
          cls: 'err',
          text: `🔴 Unready Original in Setlist: ${names} — not yet 🎤 Stage-Ready! Finish rehearsal before gig day or swap for a ready track. / 原创曲尚未到「🎤 可上台」阶段：${names}，上台前请确认排练进度。`,
        });
      }

      let origStreak = 0;
      let maxOrigStreak = 0;
      state.setlist.forEach((s) => {
        if (s.isOriginal) {
          origStreak++;
          maxOrigStreak = Math.max(maxOrigStreak, origStreak);
        } else {
          origStreak = 0;
        }
      });
      const startsWithOrig = Boolean(state.setlist[0].isOriginal);
      const placementNotes = [];
      if (startsWithOrig) {
        placementNotes.push('Slot #1 is an Original — unless it is your signature anthem, opening with a familiar cover hit warms up first-time crowds faster / 第 1 首放了原创，除非是招牌主打，否则建议先用热曲翻唱热场');
      }
      if (maxOrigStreak > 2) {
        placementNotes.push(`${maxOrigStreak} originals back-to-back — keep at most 2 in a row and follow a big cover hit / 连续排了 ${maxOrigStreak} 首原创，建议最多连排 2 首并紧跟一首大热翻唱`);
      }
      if (origCount > 2) {
        placementNotes.push(`${origCount} originals in this set — great for a solo headline show; for anime conventions, 1–2 originals usually land strongest / 本场含 ${origCount} 首原创（专场很适合，漫展场通常 1–2 首最稳）`);
      }
      if (placementNotes.length > 0) {
        diagnostics.push({
          cls: 'warn',
          text: `⚠️ 💎 Originals Placement (${origCount}/${n}): ${placementNotes.join(' · ')}.`,
        });
      } else {
        diagnostics.push({
          cls: 'ok',
          text: `✅ 💎 Originals Placement Healthy (${origCount}/${n}): Positioned cleanly after covers with ≤2 in a row. / 原创占比与排位健康（${origCount}/${n} 首，不放冷开场、连排 ≤2 首）。`,
        });
      }
    }

    // Vocal stamina check (consecutive high-energy tracks without rest/mid)
    let streak = 0;
    let maxStreak = 0;
    state.setlist.forEach((s) => {
      if (s.role === 'ballad') streak = 0;
      else if (s.role === 'opener' || s.role === 'hype' || s.role === 'encore') {
        streak++;
        maxStreak = Math.max(maxStreak, streak);
      }
    });
    if (maxStreak >= 4) {
      diagnostics.push({
        cls: 'err',
        text: `🔴 Vocal Stamina Alert: ${maxStreak} high-energy songs in a row! Insert a Ballad/Rest or Violin-led breather so our 3 female vocalists stay fresh. / 连续 ${maxStreak} 首高燃曲，建议穿插慢歌或小提琴高光间奏给女主唱喘气。`,
      });
    } else {
      diagnostics.push({
        cls: 'ok',
        text: `✅ Vocal Pacing Healthy: Max ${maxStreak} high-energy tracks back-to-back. / 主唱体能节奏健康（最长连燃 ${maxStreak} 首）。`,
      });
    }

    // 2 Violins + 3 Female Vocals Showcase Ratio
    const showcasePct = Math.round((showcaseCount / n) * 100);
    diagnostics.push({
      cls: showcasePct >= 35 ? 'ok' : 'warn',
      text:
        showcasePct >= 35
          ? `✅ Signature Band Identity (${showcasePct}%): Strong 2-Violin + 3-Female-Vocal showcase presence. / 乐队双提琴+三女主唱辨识度占比 ${showcasePct}%，招牌感拉满！`
          : `⚠️ Band Identity (${showcasePct}%): Only ${showcaseCount}/${n} tracks showcase 2 Violins + 3 Female Vocals — aim for ≥35% so the audience remembers !NVOLUTION. / 招牌曲占比偏低（${showcasePct}%），建议提升至 35% 以上。`,
    });

    // Sydney Dual-Crowd Market Balance (Covers & Repertoire only — Originals excluded since no chart data)
    const coverSlots = state.setlist.filter((s) => !s.isOriginal);
    if (coverSlots.length > 0) {
      const avgOs = coverSlots.reduce((acc, s) => acc + Number(s.os || 3), 0) / coverSlots.length;
      const avgCn = coverSlots.reduce((acc, s) => acc + Number(s.cn || 3), 0) / coverSlots.length;
      const gap = Math.abs(avgOs - avgCn);
      const origExclNote = origCount > 0 ? ` (${origCount} original${origCount === 1 ? '' : 's'} excluded)` : '';
      diagnostics.push({
        cls: gap <= 1.0 && avgOs >= 3.2 ? 'ok' : 'warn',
        text:
          gap <= 1.0 && avgOs >= 3.2
            ? `✅ Sydney Dual-Crowd Balanced${origExclNote}: Avg Overseas ${avgOs.toFixed(1)}/5 · China Circle ${avgCn.toFixed(1)}/5. / 悉尼本地与华语受众非常均衡（海外 ${avgOs.toFixed(1)} · 华语 ${avgCn.toFixed(1)}，原创不计入榜单均衡）。`
            : `⚠️ Audience Skew${origExclNote} (OS ${avgOs.toFixed(1)} vs CN ${avgCn.toFixed(1)}): Mix in a dual-market bridge hit if performing to a mixed Sydney crowd. / 翻唱受众略有偏移（海外 ${avgOs.toFixed(1)} vs 华语 ${avgCn.toFixed(1)}），混合场建议补一首双通热曲。`,
      });
    } else {
      diagnostics.push({
        cls: 'ok',
        text: `💎 All-Originals Setlist (${origCount}/${n}): Cover OS/CN chart balance skipped (originals have no chart data). / 全原创歌单，跳过翻唱榜单受众测算。`,
      });
    }

    // Rehearsal Load Check (new candidate songs with Feasibility <= 2)
    const hardNew = state.setlist.filter((s) => s.source === 'candidate' && s.feasibility > 0 && s.feasibility <= 2);
    const totalNew = state.setlist.filter((s) => s.source === 'candidate').length;
    diagnostics.push({
      cls: hardNew.length > 2 ? 'err' : hardNew.length > 0 ? 'warn' : 'ok',
      text:
        hardNew.length > 2
          ? `🔴 Rehearsal Overload: ${hardNew.length} hard new songs (Feasibility ≤2) in one set! Swap at least one for an already-known songs.html track or Quick Win. / 新曲里有 ${hardNew.length} 首高难曲（排练≤2分），建议换 1 首已会曲减轻排练压力。`
          : `✅ Rehearsal Load Manageable: ${totalNew} new song(s) (${hardNew.length} hard) + ${n - totalNew} songs.html staple(s). / 排练压力可控：${totalNew} 首新曲（含 ${hardNew.length} 首高难）+ ${n - totalNew} 首已会老歌。`,
    });

    checksEl.innerHTML = diagnostics
      .map((d) => `<div class="health-item ${d.cls}">${d.text}</div>`)
      .join('');
  }

  // --- Export & Share (TSV / Share URL / JSON) ---
  function buildTsvForGoogleSheets() {
    if (state.poolType === 'original') {
      const headers = [
        'Rank',
        'Original Title',
        'Stage',
        'Lead',
        'BPM',
        'Next Step',
        'Target Date',
        'Last Stage Update',
        'Credits',
        'Band Fit & Identity (1-5)',
        'First-Listen Hook (1-5)',
        'Member Passion (1-10)',
        'Passion Score (60%Avg+40%Top3 excl. Authors)',
        'Passion Flags',
        'Desirability (0-100)',
        'Feasibility (1-5)',
        'Feasibility Multiplier',
        'Final Score (0-100)',
        'Tier',
        'Bottleneck',
        'Notes',
        'Live Debut Logs',
        'Comments',
        'Google Drive Folder',
      ];
      const rows = [headers.join('\t')];
      getSortedCandidates(false, 'original').forEach(({ song, metrics }, idx) => {
        const orig = song.original || normalizeOriginalMeta({});
        const pStats = metrics.passion;
        const passionList = pStats.entries
          .map(({ member, score }) => `${member.emoji}${member.name}:${score}`)
          .join(' ');
        const passionFlags = [
          pStats.isPendingQuorum ? `Pending (${pStats.count}/${MEMBERS.length})` : '',
          pStats.isPolarizing ? `Polarizing (${pStats.lowCount} <= ${PASSION_LOW_CUTOFF})` : '',
        ].filter(Boolean).join(', ');
        const creditsStr = [
          orig.credits.composer.length ? `Composer: ${orig.credits.composer.map(formatMemberShort).join(', ')}` : '',
          orig.credits.lyricist.length ? `Lyricist: ${orig.credits.lyricist.map(formatMemberShort).join(', ')}` : '',
          orig.credits.arranger.length ? `Arranger: ${orig.credits.arranger.map(formatMemberShort).join(', ')}` : '',
        ].filter(Boolean).join(' | ');
        const debutStr = (orig.debut_logs || [])
          .map((g) => `${g.date} ${g.venue} (${g.reaction}/5)${g.notes ? `: ${g.notes}` : ''}`)
          .join(' | ');
        const commentsStr = (song.comments || [])
          .map((c) => `${formatAuthorLabel(c.author)}${c.date ? ` (${c.date})` : ''}: ${c.text}`)
          .join(' | ');
        const cols = [
          metrics.isUnrated ? 'NEW' : idx + 1,
          song.title,
          getOriginalStageMeta(orig.stage).label,
          formatMemberShort(orig.lead),
          orig.bpm || '?',
          orig.next_step,
          orig.next_due,
          orig.stage_updated_at,
          creditsStr,
          fmtHalf(song.fit_identity),
          fmtHalf(song.hype),
          passionList,
          pStats.blended !== null ? `${pStats.blended.toFixed(1)} (Avg ${pStats.avg.toFixed(1)} / Top3 ${pStats.topAvg.toFixed(1)} · ${pStats.count}/${MEMBERS.length})` : 'TBD',
          passionFlags,
          metrics.desirability === null ? 'TBD' : metrics.desirability.toFixed(1),
          fmtHalf(song.feasibility),
          `x${metrics.feasMult.mult.toFixed(2)}${metrics.feasMult.isEst ? ' est' : ''}`,
          metrics.total100 === null ? 'TBD' : metrics.total100.toFixed(1),
          metrics.tier.label,
          song.bottleneck,
          song.notes,
          debutStr,
          commentsStr,
          orig.drive_url,
        ].map((v) => String(v ?? '').replace(/[\t\r\n]+/g, ' '));
        rows.push(cols.join('\t'));
      });
      return rows.join('\n');
    }

    const headers = [
      'Rank',
      'Song Title',
      'Artist',
      'Tie-In',
      'Tags',
      'Fan Requests',
      'Overseas (0-5)',
      'China Circle (0-5)',
      'CN x 50%',
      'Market Score',
      'Band Fit & Identity (1-5)',
      'Crowd Hype (1-5)',
      'Member Passion (1-10)',
      'Passion Score (60%Avg+40%Top3)',
      'Passion Flags',
      'Desirability (0-100)',
      'Feasibility (1-5)',
      'Feasibility Multiplier',
      'Priority Bonuses (+2 each)',
      'Final Score (0-100)',
      'Action Tier',
      'Bottleneck',
      'Notes',
      'Comments',
      'YouTube',
    ];
    const rows = [headers.join('\t')];
    getSortedCandidates(false, 'cover').forEach(({ song, metrics }, idx) => {
      const pStats = metrics.passion;
      const passionList = pStats.entries
        .map(({ member, score }) => `${member.emoji}${member.name}:${score}`)
        .join(' ');
      const passionFlags = [
        pStats.isPendingQuorum ? `Pending (${pStats.count}/${MEMBERS.length})` : '',
        pStats.isPolarizing ? `Polarizing (${pStats.lowCount} <= ${PASSION_LOW_CUTOFF})` : '',
      ].filter(Boolean).join(', ');
      const bonuses = [
        song.bonus_sheets ? 'Sheets(+2)' : '',
        song.bonus_sequel ? 'Sequel(+2)' : '',
        song.bonus_gap ? 'SlotGap(+2)' : '',
      ].filter(Boolean).join(', ');
      const commentsStr = (song.comments || [])
        .map((c) => `${formatAuthorLabel(c.author)}${c.date ? ` (${c.date})` : ''}: ${c.text}`)
        .join(' | ');
      const cols = [
        metrics.isUnrated ? 'NEW' : idx + 1,
        song.title,
        song.artist,
        song.tie_in,
        (song.origins || []).map((k) => (ORIGIN_META[k] ? ORIGIN_META[k].label : '')).filter(Boolean).join(', '),
        song.fan_requests || 0,
        metrics.os.toFixed(1),
        metrics.cn.toFixed(1),
        metrics.cnHalf.toFixed(1),
        metrics.displayMarket.toFixed(1),
        fmtHalf(song.fit_identity),
        fmtHalf(song.hype),
        passionList,
        pStats.blended !== null ? `${pStats.blended.toFixed(1)} (Avg ${pStats.avg.toFixed(1)} / Top3 ${pStats.topAvg.toFixed(1)} · ${pStats.count}/${MEMBERS.length})` : 'TBD',
        passionFlags,
        metrics.desirability === null ? 'TBD' : metrics.desirability.toFixed(1),
        fmtHalf(song.feasibility),
        `x${metrics.feasMult.mult.toFixed(2)}${metrics.feasMult.isEst ? ' est' : ''}`,
        bonuses,
        metrics.total100 === null ? 'TBD' : metrics.total100.toFixed(1),
        metrics.tier.label,
        song.bottleneck,
        song.notes,
        commentsStr,
        getSongYoutubeHref(song),
      ].map((v) => String(v ?? '').replace(/[\t\r\n]+/g, ' '));
      rows.push(cols.join('\t'));
    });
    return rows.join('\n');
  }

  async function copyText(text, okMsg) {
    try {
      await navigator.clipboard.writeText(text);
      setSyncFeedback(okMsg);
    } catch (_e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setSyncFeedback(okMsg);
    }
  }

  function exportJsonFile() {
    const blob = new Blob([JSON.stringify(serializeState(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `involution-band-planner-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setSyncFeedback('Exported JSON backup! / 已导出 JSON 备份文件！');
  }

  function importJsonFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (hydrateFromPayload(parsed)) {
          saveLocalState();
          renderAll();
          setSyncFeedback(`Imported ${state.candidates.length} songs from JSON! / 已从 JSON 导入 ${state.candidates.length} 首歌！`);
        }
      } catch (err) {
        setSyncFeedback(`Import failed: ${err.message} / 导入失败`, true);
      }
    };
    reader.readAsText(file);
  }

  // --- Mobile Bottom Sheet & English Rubric Popup Modal ---
  function syncBodyScrollLock() {
    document.body.style.overflow = state.mobileSheetOpen || state.rubricOpen ? 'hidden' : '';
  }

  function openMobileSheet() {
    if (!isMobileViewport()) return;
    state.mobileSheetOpen = true;
    const panel = document.getElementById('editor-matrix-panel');
    const bd = document.getElementById('mobile-sheet-backdrop');
    if (panel) {
      panel.classList.add('mobile-sheet-open');
      panel.scrollTop = 0;
    }
    if (bd) bd.classList.add('open');
    syncBodyScrollLock();
    updateNavButtons();
  }

  function closeMobileSheet() {
    state.mobileSheetOpen = false;
    const panel = document.getElementById('editor-matrix-panel');
    const bd = document.getElementById('mobile-sheet-backdrop');
    if (panel) panel.classList.remove('mobile-sheet-open');
    if (bd) bd.classList.remove('open');
    syncBodyScrollLock();
    updateNavButtons();
  }

  function openRubricModal() {
    state.rubricOpen = true;
    const modal = document.getElementById('rubric-modal');
    if (modal) modal.classList.add('open');
    syncBodyScrollLock();
  }

  function closeRubricModal() {
    state.rubricOpen = false;
    const modal = document.getElementById('rubric-modal');
    if (modal) modal.classList.remove('open');
    syncBodyScrollLock();
  }

  function switchView(view) {
    state.desktopView = view === 'setlist' ? 'setlist' : 'pool';
    const poolStage = document.getElementById('pool-stage');
    const setStage = document.getElementById('setlist-stage');
    if (poolStage) poolStage.classList.toggle('hidden-view', state.desktopView === 'setlist');
    if (setStage) setStage.classList.toggle('active-view', state.desktopView === 'setlist');
    if (state.desktopView === 'setlist' && state.mobileSheetOpen) closeMobileSheet();
    updateNavButtons();
    if (state.desktopView === 'pool') renderMatrixSvg();
  }

  function updateNavButtons() {
    document.querySelectorAll('#desktop-view-tabs [data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === state.desktopView);
    });
    const mPool = document.getElementById('mnav-pool');
    const mMat = document.getElementById('mnav-matrix');
    const mSet = document.getElementById('mnav-setlist');
    if (mPool) mPool.classList.toggle('active', state.desktopView === 'pool' && !state.mobileSheetOpen);
    if (mMat) mMat.classList.toggle('active', state.desktopView === 'pool' && state.mobileSheetOpen);
    if (mSet) mSet.classList.toggle('active', state.desktopView === 'setlist');
  }

  function renderAll() {
    const modeSel = document.getElementById('sel-gig-mode');
    if (modeSel && modeSel.value !== state.gigMode) modeSel.value = state.gigMode;
    const scaleSel = document.getElementById('sel-market-scale');
    if (scaleSel && scaleSel.value !== state.marketScale) scaleSel.value = state.marketScale;
    renderCandidateList();
    renderEditor();
    renderMatrixSvg();
    renderSetlistStage();
    updateNavButtons();
  }

  // --- Wire All Events ---
  function bindEvents() {
    // Cloud Save & Export Drawer
    initCloudConfigUI();
    document.getElementById('btn-toggle-sync')?.addEventListener('click', () => {
      document.getElementById('sync-drawer')?.classList.toggle('open');
    });
    document.getElementById('btn-cloud-save')?.addEventListener('click', () => saveToCloud(false));
    document.getElementById('btn-drawer-save')?.addEventListener('click', () => saveToCloud(false));
    document.getElementById('btn-cloud-reload')?.addEventListener('click', async () => {
      if (state.dirty && !window.confirm('Discard your unsaved local edits and reload latest from GitHub? / 确定放弃本地未上传的修改，拉取 GitHub 云端最新版吗？')) {
        return;
      }
      await loadCloudPlannerState(true);
    });
    ['cloud-worker-url', 'cloud-band-pin', 'cloud-gh-token', 'cloud-author-select'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', syncCloudInputsToState);
    });
    document.getElementById('cloud-author-select')?.addEventListener('change', (ev) => {
      setActiveMember(ev.target.value, true);
    });
    document.getElementById('pool-active-member')?.addEventListener('change', (ev) => {
      setActiveMember(ev.target.value, true);
    });
    document.getElementById('btn-only-my-unrated')?.addEventListener('click', () => {
      state.onlyMyUnrated = !state.onlyMyUnrated;
      renderCandidateList();
    });
    document.getElementById('btn-group-by-series')?.addEventListener('click', () => {
      state.groupBySeries = !state.groupBySeries;
      renderCandidateList();
    });

    document.getElementById('btn-copy-tsv')?.addEventListener('click', () => {
      const label = state.poolType === 'original' ? 'Originals TSV / 原创表格' : 'Covers TSV / 翻唱表格';
      copyText(
        buildTsvForGoogleSheets(),
        `Copied ${label}! Open Google Sheets and press Cmd/Ctrl+V. / 已复制${label}，打开 Google Sheets 直接粘贴即可！`
      );
    });
    document.getElementById('btn-share-link')?.addEventListener('click', () => {
      const hash = encodeStateToHash(serializeState());
      const shareUrl = `${window.location.origin}${window.location.pathname}#state=${hash}`;
      copyText(
        shareUrl,
        'Copied shareable band link! Send it in band chat so everyone sees the exact ratings. / 已复制分享链接，发到乐队群打开即同步！'
      );
    });
    document.getElementById('btn-export-json')?.addEventListener('click', exportJsonFile);
    document.getElementById('file-import-json')?.addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (f) importJsonFile(f);
      ev.target.value = '';
    });
    document.getElementById('btn-reset-starter')?.addEventListener('click', () => {
      if (!window.confirm('Reset pool back to the initial !NVOLUTION covers + Three Angels placeholder? / 确定重置为乐队初始曲单（含 Three Angels 原创占位）吗？')) return;
      state.candidates = buildStarterCandidates();
      state.setlist = [];
      state.originFilter = 'all';
      state.stageFilter = 'all';
      state.originalsInitialized = false;
      const sorted = getSortedCandidates(false, state.poolType);
      state.selectedId = sorted[0] ? sorted[0].song.id : null;
      saveLocalState();
      renderAll();
      setSyncFeedback('Reset to initial band list (covers + Three Angels original). / 已重置为乐队初始曲单（含 Three Angels 原创）。');
    });

    // Originals Quick-Add & Pool Type Switcher
    populateOriginalLeadSelects();
    document.querySelectorAll('#pool-type-tabs [data-pool-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchPoolType(btn.getAttribute('data-pool-type'));
      });
    });
    document.querySelectorAll('#stage-filter-tabs [data-stage-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.stageFilter = btn.getAttribute('data-stage-filter') || 'all';
        renderCandidateList();
      });
    });
    document.getElementById('btn-add-original')?.addEventListener('click', handleAddOriginal);
    document.getElementById('orig-new-title')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        handleAddOriginal();
      }
    });

    // Originals Workshop Editor Controls
    document.getElementById('ed-drive-link')?.addEventListener('click', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song) || !(song.original && song.original.drive_url)) {
        ev.preventDefault();
        document.getElementById('ed-orig-drive')?.focus();
      }
    });
    document.getElementById('ed-orig-title')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song)) return;
      song.title = ev.target.value.trim() || 'Untitled Original';
      state.originalsInitialized = true;
      syncSetlistFromCandidate(song);
      saveLocalState();
      const titleEl = document.getElementById('ed-title');
      if (titleEl) titleEl.textContent = `💎 ${song.title}`;
      const previewTitle = document.getElementById('sheet-preview-title');
      if (previewTitle) {
        const m = scoreCandidate(song);
        const sStr = m.total100 === null ? 'TBD' : `${m.total100.toFixed(1)}/100`;
        previewTitle.textContent = `💎 ${song.title} · ${sStr}`;
      }
      renderCandidateList();
      renderMatrixSvg();
      renderSetlistStage();
    });
    document.getElementById('ed-orig-lead')?.addEventListener('change', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song)) return;
      const orig = song.original || (song.original = normalizeOriginalMeta({}));
      orig.lead = ev.target.value;
      state.originalsInitialized = true;
      onSongMutated();
    });
    document.getElementById('ed-orig-bpm')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song)) return;
      const orig = song.original || (song.original = normalizeOriginalMeta({}));
      orig.bpm = ev.target.value.trim().slice(0, 24) || '?';
      state.originalsInitialized = true;
      syncSetlistFromCandidate(song);
      saveLocalState();
      const subEl = document.getElementById('ed-sub');
      if (subEl) {
        const m = scoreCandidate(song);
        const formulaLine =
          m.desirability !== null
            ? `Desirability ${m.desirability.toFixed(1)} × ${m.feasMult.mult.toFixed(2)}${m.feasMult.isEst ? ' (est.)' : ''} = ${m.total100.toFixed(1)}`
            : 'Unrated / 待评估';
        const bpmStr = orig.bpm === '?' ? 'BPM ?' : `BPM ${orig.bpm}`;
        subEl.textContent = `🚩 Lead ${formatMemberShort(orig.lead)} · ♩ ${bpmStr} · ${formulaLine}`;
      }
      renderCandidateList();
      renderSetlistStage();
    });
    document.getElementById('ed-orig-next-step')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song)) return;
      const orig = song.original || (song.original = normalizeOriginalMeta({}));
      orig.next_step = ev.target.value;
      touchOriginalProgress(song);
      saveLocalState();
      const updatedEl = document.getElementById('ed-orig-updated');
      if (updatedEl) updatedEl.textContent = `Updated ${orig.stage_updated_at}`;
      const staleEl = document.getElementById('ed-orig-stale-badge');
      if (staleEl) staleEl.innerHTML = '';
      renderCandidateList();
    });
    document.getElementById('ed-orig-next-due')?.addEventListener('change', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song)) return;
      const orig = song.original || (song.original = normalizeOriginalMeta({}));
      orig.next_due = ev.target.value;
      touchOriginalProgress(song);
      onSongMutated();
    });
    document.getElementById('ed-orig-drive')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song || !isOriginalSong(song)) return;
      const orig = song.original || (song.original = normalizeOriginalMeta({}));
      orig.drive_url = sanitizeExternalUrl(ev.target.value);
      state.originalsInitialized = true;
      syncSetlistFromCandidate(song);
      const driveBtn = document.getElementById('ed-drive-link');
      if (driveBtn) {
        driveBtn.href = orig.drive_url || '#ed-orig-drive';
        driveBtn.target = orig.drive_url ? '_blank' : '_self';
        driveBtn.textContent = orig.drive_url ? '📁 Drive ↗' : '📁 Link Drive';
      }
      saveLocalState();
      renderCandidateList();
      renderSetlistStage();
    });
    document.getElementById('btn-add-debut')?.addEventListener('click', handleAddDebutLog);
    document.getElementById('ed-debut-notes')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        handleAddDebutLog();
      }
    });

    // Search & Manual Add & IG Fan Batch Import
    const searchInput = document.getElementById('planner-search-input');
    document.getElementById('btn-planner-search')?.addEventListener('click', () => {
      runLiveSongSearch(searchInput ? searchInput.value : '');
    });
    searchInput?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        runLiveSongSearch(searchInput.value);
      }
    });
    document.getElementById('btn-manual-add')?.addEventListener('click', handleManualAdd);

    document.getElementById('btn-toggle-fan-import')?.addEventListener('click', () => {
      document.getElementById('fan-import-box')?.classList.toggle('open');
    });
    document.getElementById('btn-close-fan-import')?.addEventListener('click', () => {
      document.getElementById('fan-import-box')?.classList.remove('open');
    });
    document.getElementById('btn-run-fan-import')?.addEventListener('click', runFanPickBatchImport);

    // View tabs & Mode / Scale selectors
    document.querySelectorAll('#desktop-view-tabs [data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
    });
    document.getElementById('sel-gig-mode')?.addEventListener('change', (ev) => {
      state.gigMode = ev.target.value;
      saveLocalState();
      renderAll();
    });
    document.getElementById('sel-market-scale')?.addEventListener('change', (ev) => {
      state.marketScale = ev.target.value;
      saveLocalState();
      renderAll();
    });

    // Origin filter tabs
    document.querySelectorAll('#origin-filter-tabs [data-origin-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.originFilter = btn.getAttribute('data-origin-filter') || 'all';
        renderCandidateList();
      });
    });

    // Chart mode tabs (2D Quadrant vs 5D Radar) + optional "+All Dots" toggle
    const showAllBtn = document.getElementById('btn-quad-show-all');
    const syncQuadToggleVis = () => {
      if (!showAllBtn) return;
      showAllBtn.style.display = state.chartMode === 'quadrant' ? 'inline-flex' : 'none';
      showAllBtn.classList.toggle('active', state.quadShowAll);
    };
    syncQuadToggleVis();
    showAllBtn?.addEventListener('click', () => {
      state.quadShowAll = !state.quadShowAll;
      syncQuadToggleVis();
      renderMatrixSvg();
    });
    document.querySelectorAll('#chart-mode-tabs [data-cmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.chartMode = btn.getAttribute('data-cmode') || 'quadrant';
        document.querySelectorAll('#chart-mode-tabs [data-cmode]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        syncQuadToggleVis();
        renderMatrixSvg();
      });
    });

    // Editor controls: Origin Tag pills (Multi-select toggle), Fan Count, Market sliders, Reset Auto, Flags, Bottleneck, Notes, Setlist & Delete
    document.querySelectorAll('#origin-tag-pills [data-origin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const song = getSelectedSong();
        if (!song) return;
        const code = btn.getAttribute('data-origin');
        if (!code || !ORIGIN_META[code]) return;
        const set = new Set(song.origins || []);
        if (set.has(code)) {
          set.delete(code);
        } else {
          set.add(code);
          if (code === 'fan' && !song.fan_requests) song.fan_requests = 1;
        }
        song.origins = ORIGIN_ORDER.filter((k) => set.has(k));
        onSongMutated();
      });
    });
    document.getElementById('ed-fan-count')?.addEventListener('change', (ev) => {
      const song = getSelectedSong();
      if (!song) return;
      song.fan_requests = Math.max(0, Math.round(Number(ev.target.value || 0)));
      if (song.fan_requests > 0) {
        song.origins = addOriginTag(song.origins, 'fan');
      }
      onSongMutated();
    });

    document.getElementById('rng-os')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song) return;
      song.market_os = round1(clamp(0, 5, ev.target.value));
      song.market_manual = true;
      onSongMutated();
    });
    document.getElementById('rng-cn')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song) return;
      song.market_cn = round1(clamp(0, 5, ev.target.value));
      song.market_manual = true;
      onSongMutated();
    });
    document.getElementById('btn-reset-market')?.addEventListener('click', async () => {
      const song = getSelectedSong();
      if (!song) return;
      const btn = document.getElementById('btn-reset-market');
      // If linked to Radar Snapshot, restore exact Radar scores; otherwise run live AniList + iTunes AU/JP auto-score!
      const entities = (state.snapshot && state.snapshot.entities) || [];
      const matched = song.radar_entity_id ? entities.find((e) => e.entity_id === song.radar_entity_id) : null;
      if (matched) {
        const m = computeMarketFromRadarEntity(matched);
        song.auto_os = m.auto_os;
        song.auto_cn = m.auto_cn;
        song.market_os = m.market_os;
        song.market_cn = m.market_cn;
        song.market_source = m.market_source;
        song.market_breakdown = m.market_breakdown;
        song.market_manual = false;
        onSongMutated();
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳';
      }
      try {
        const cleanQ = `${song.title.replace(/\([^)]*\)/g, '').trim()} ${song.artist.replace(/\([^)]*\)/g, '').trim()}`.trim();
        const live = await lookupBestAutoScoreForQuery(cleanQ);
        if (live) {
          song.auto_os = live.auto_os;
          song.auto_cn = live.auto_cn;
          song.market_os = live.market_os;
          song.market_cn = live.market_cn;
          song.market_source = live.market_source;
          song.market_breakdown = live.market_breakdown;
          song.market_manual = false;
        } else {
          song.market_os = song.auto_os;
          song.market_cn = song.auto_cn;
          song.market_manual = false;
        }
        onSongMutated();
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '↺ Auto';
        }
      }
    });

    // 0.5-Step Core Band Rating Sliders
    document.querySelectorAll('.core-range[data-field-range]').forEach((rng) => {
      rng.addEventListener('input', () => {
        const song = getSelectedSong();
        if (!song) return;
        const field = rng.getAttribute('data-field-range');
        if (!field) return;
        song[field] = roundHalf(rng.value);
        onSongMutated();
      });
    });

    // Per-Song Band Comments Composer
    document.getElementById('btn-add-comment')?.addEventListener('click', handleAddComment);
    document.getElementById('ed-comment-input')?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        handleAddComment();
      }
    });

    document.querySelectorAll('#bonus-strip [data-flag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const song = getSelectedSong();
        if (!song) return;
        const flag = btn.getAttribute('data-flag');
        song[flag] = !song[flag];
        onSongMutated();
      });
    });

    document.getElementById('ed-youtube-url')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song) return;
      song.youtube_url = sanitizeExternalUrl(ev.target.value);
      syncSetlistFromCandidate(song);
      const ytBtn = document.getElementById('ed-yt-link');
      if (ytBtn) {
        ytBtn.href = getSongYoutubeHref(song);
        ytBtn.textContent = song.youtube_url ? '▶ YouTube MV' : '▶ YouTube';
      }
      saveLocalState();
      renderCandidateList();
      renderSetlistStage();
    });

    document.getElementById('ed-bottleneck')?.addEventListener('change', (ev) => {
      const song = getSelectedSong();
      if (!song) return;
      song.bottleneck = ev.target.value;
      onSongMutated();
    });
    document.getElementById('ed-notes')?.addEventListener('input', (ev) => {
      const song = getSelectedSong();
      if (!song) return;
      song.notes = ev.target.value;
      saveLocalState();
    });

    document.getElementById('btn-toggle-setlist')?.addEventListener('click', toggleSelectedInSetlist);
    document.getElementById('btn-delete-song')?.addEventListener('click', () => {
      const song = getSelectedSong();
      if (!song) return;
      const isOrig = isOriginalSong(song);
      const confirmMsg = isOrig
        ? `Remove original "${song.title}"? / 确定移除原创曲「${song.title}」吗？`
        : `Remove "${song.title}" from Candidate Pool? / 确定从候选池移除「${song.title}」吗？`;
      if (!window.confirm(confirmMsg)) return;
      if (isOrig) state.originalsInitialized = true;
      state.candidates = state.candidates.filter((c) => c.id !== song.id);
      state.setlist = state.setlist.filter((s) => !(s.source === 'candidate' && s.songId === song.id));
      const sorted = getSortedCandidates(false, state.poolType);
      state.selectedId = sorted[0] ? sorted[0].song.id : null;
      state.lastSelectedByPool[state.poolType] = state.selectedId;
      saveLocalState();
      if (isMobileViewport() && !state.selectedId) closeMobileSheet();
      renderAll();
    });

    // Setlist controls
    document.getElementById('sel-add-repertoire')?.addEventListener('change', (ev) => {
      const val = ev.target.value;
      if (val !== '') {
        addRepertoireTrackToSetlist(Number(val));
        ev.target.value = '';
      }
    });
    document.getElementById('btn-clear-setlist')?.addEventListener('click', () => {
      if (!state.setlist.length) return;
      if (!window.confirm('Clear all songs from the Gig Setlist? / 确定清空演出歌单吗？')) return;
      state.setlist = [];
      saveLocalState();
      renderAll();
    });

    // English Scoring Rubric Popup Modal
    document.getElementById('btn-open-rubric')?.addEventListener('click', openRubricModal);
    document.getElementById('btn-open-rubric-inline')?.addEventListener('click', openRubricModal);
    document.getElementById('btn-close-rubric')?.addEventListener('click', closeRubricModal);
    document.getElementById('rubric-modal')?.addEventListener('click', (ev) => {
      if (ev.target && ev.target.id === 'rubric-modal') closeRubricModal();
    });

    // Mobile bottom sheet + swipe-down to dismiss + 3-tab mobile bottom nav
    document.getElementById('mobile-sheet-backdrop')?.addEventListener('click', closeMobileSheet);
    document.getElementById('btn-close-sheet')?.addEventListener('click', closeMobileSheet);

    const sheetHead = document.getElementById('mobile-sheet-header');
    let touchStartY = 0;
    sheetHead?.addEventListener('touchstart', (ev) => {
      touchStartY = ev.touches[0] ? ev.touches[0].clientY : 0;
    }, { passive: true });
    sheetHead?.addEventListener('touchend', (ev) => {
      const endY = ev.changedTouches[0] ? ev.changedTouches[0].clientY : 0;
      if (endY - touchStartY > 55) closeMobileSheet();
    }, { passive: true });

    document.getElementById('mnav-pool')?.addEventListener('click', () => {
      switchView('pool');
      closeMobileSheet();
    });
    document.getElementById('mnav-matrix')?.addEventListener('click', () => {
      switchView('pool');
      openMobileSheet();
    });
    document.getElementById('mnav-setlist')?.addEventListener('click', () => {
      switchView('setlist');
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        if (state.rubricOpen) closeRubricModal();
        else if (state.mobileSheetOpen) closeMobileSheet();
      }
    });

    window.addEventListener('resize', () => {
      if (!isMobileViewport() && state.mobileSheetOpen) closeMobileSheet();
      renderMatrixSvg();
    });

    window.addEventListener('beforeunload', (ev) => {
      if (state.dirty) {
        ev.preventDefault();
        ev.returnValue = '';
      }
    });
  }

  // --- Boot ---
  async function init() {
    initThemeSwitcher();
    bindEvents();
    const initMode = loadInitialState();
    renderAll();
    updateSaveStatusUI();
    // Always load canonical data/band-planner.json from GitHub unless user opened a #state= share URL
    if (initMode !== 'hash') {
      await loadCloudPlannerState(false);
    }
    await loadRadarSnapshot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
