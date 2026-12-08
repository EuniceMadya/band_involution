/**
 * !NVOLUTION Band Song Planner & Setlist Health Check (Unlisted)
 * Lineup: 1 Drummer · 1 Keyboard · 1 Guitar · 1 Bass · 2 Violins · 3 Female Vocalists
 *
 * Features:
 * - Auto Multi-Dimensional Market Scorer: Overseas (0-5.0) + China Circle (0-5.0 x 50% = 0-2.5)
 *   powered by Trend Radar snapshot + live AniList + Jikan + Apple iTunes AU/JP JSONP.
 * - 9-Member 0-10 Band Passion Scoring (Rated Avg + <4/9 Pending + Polarizing Alert):
 *   Rynaldo, Eunice, Gloria, Justin, Chloe, Icy, Donggua, Lina, Even.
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
    { id: 'even', emoji: '🍉', name: 'Even' },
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
  };

  const state = {
    snapshot: null,
    candidates: [],
    setlist: [], // [{ uid, songId, title, artist, source: 'candidate'|'repertoire', role, os, cn, identity, feasibility, hl_violins, hl_vocals, origin }]
    selectedId: null,
    gigMode: 'passion',
    marketScale: 'raw75', // 'raw75' | 'norm5'
    originFilter: 'all', // 'all' | 'popular' | 'member' | 'fan'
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

  function computePassionStats(passionMap) {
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
      };
    }
    const sum = entries.reduce((acc, e) => acc + e.score, 0);
    const rawAvg = sum / count;
    const sortedScores = entries.map((e) => e.score).sort((a, b) => b - a);
    const topK = sortedScores.slice(0, Math.min(3, count));
    const rawTopAvg = topK.reduce((acc, s) => acc + s, 0) / topK.length;
    // Champion-Weighted Passion: 60% Band Avg + 40% Top-3 Avg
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
    };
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
    const passion = normalizePassion(raw.passion);
    const os = round1(clamp(0, 5, raw.market_os ?? raw.auto_os ?? 3.0));
    const cn = round1(clamp(0, 5, raw.market_cn ?? raw.auto_cn ?? 2.8));
    const autoOs = round1(clamp(0, 5, raw.auto_os ?? os));
    const autoCn = round1(clamp(0, 5, raw.auto_cn ?? cn));
    const origins = normalizeOrigins(raw.origins, raw.origin);
    return {
      id: raw.id || makeId('cand'),
      radar_entity_id: raw.radar_entity_id || '',
      title: String(raw.title || 'Untitled Song').trim(),
      artist: String(raw.artist || 'Unknown Artist').trim(),
      tie_in: String(raw.tie_in || '').trim(),
      origins,
      fan_requests: Math.max(0, Math.round(Number(raw.fan_requests || (origins.includes('fan') ? 1 : 0)))),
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
      bonus_sheets: Boolean(raw.bonus_sheets),
      bonus_sequel: Boolean(raw.bonus_sequel),
      bonus_gap: Boolean(raw.bonus_gap),
      bottleneck: String(raw.bottleneck || ''),
      youtube_url: sanitizeExternalUrl(raw.youtube_url),
      notes: String(raw.notes || ''),
      comments: normalizeComments(raw.comments),
    };
  }

  function scoreCandidate(song) {
    const mode = GIG_MODES[state.gigMode] || GIG_MODES.passion;
    const os = clamp(0, 5, song.market_os);
    const cn = clamp(0, 5, song.market_cn);
    const cnHalf = round1(cn * 0.5);
    const rawMarket75 = round1(os + cn * 0.5); // 0 - 7.5
    const normMarket5 = round1(rawMarket75 / 1.5); // 0 - 5.0

    const effMarket = os * mode.osFactor + cn * mode.cnFactor;
    const marketRatio = clamp(0, 1, effMarket / mode.marketDenom);

    const fitId = Number(song.fit_identity) || 0;
    const hype = Number(song.hype) || 0;
    const feas = Number(song.feasibility) || 0;
    const ratedCoreCount = [fitId, hype, feas].filter((v) => v > 0).length;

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

  function getSortedCandidates(applyFilter = true) {
    const list = applyFilter && state.originFilter !== 'all'
      ? state.candidates.filter((c) => Array.isArray(c.origins) && c.origins.includes(state.originFilter))
      : [...state.candidates];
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
        if (b.metrics.marketRatio !== a.metrics.marketRatio) return b.metrics.marketRatio - a.metrics.marketRatio;
        return a.song.title.localeCompare(b.song.title);
      });
  }

  function getSelectedSong() {
    if (!state.candidates.length) return null;
    const found = state.candidates.find((c) => c.id === state.selectedId);
    if (found) return found;
    const sorted = getSortedCandidates(false);
    state.selectedId = sorted[0] ? sorted[0].song.id : null;
    return sorted[0] ? sorted[0].song : null;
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
        votes: ['eunice', 'justin', 'even', 'rynaldo', 'chloe'],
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
        votes: ['justin', 'rynaldo', 'donggua', 'even', 'chloe'],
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
        votes: ['eunice', 'justin', 'even'],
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

    return specs.map((sp) => {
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
    if (Array.isArray(payload.setlist)) {
      state.setlist = payload.setlist.map((item) => ({
        uid: item.uid || makeId('slot'),
        songId: item.songId || '',
        title: String(item.title || 'Untitled'),
        artist: String(item.artist || ''),
        source: item.source === 'repertoire' ? 'repertoire' : 'candidate',
        role: SETLIST_ROLES.some((r) => r.id === item.role) ? item.role : 'hype',
        os: Number(item.os || 3.5),
        cn: Number(item.cn || 3.2),
        identity: Number(item.identity || 3),
        feasibility: Number(item.feasibility || 4),
        hl_violins: Boolean(item.hl_violins),
        hl_vocals: Boolean(item.hl_vocals),
        origins: normalizeOrigins(item.origins, item.origin),
        youtube_url: sanitizeExternalUrl(item.youtube_url),
      }));
    }
    if (GIG_MODES[payload.gigMode]) state.gigMode = payload.gigMode;
    if (payload.marketScale === 'norm5' || payload.marketScale === 'raw75') {
      state.marketScale = payload.marketScale;
    }
    if (payload.updated_at) state.cloudUpdatedAt = String(payload.updated_at);
    if (payload.updated_by) state.cloudUpdatedBy = String(payload.updated_by);
    const sorted = getSortedCandidates(false);
    state.selectedId = sorted[0] ? sorted[0].song.id : null;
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

  function initCloudConfigUI() {
    const authorSel = document.getElementById('cloud-author-select');
    if (authorSel && authorSel.options.length === 0) {
      authorSel.innerHTML = MEMBERS.map(
        (m) => `<option value="${m.id}">${m.emoji} Save as ${escapeHtml(m.name)}</option>`
      ).join('');
      authorSel.value = MEMBERS.some((m) => m.id === state.authorId) ? state.authorId : 'eunice';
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
          (c) => normKey(c.title) === normKey(item.title) && normKey(c.artist) === normKey(item.artist)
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
      (c) => normKey(c.title) === normKey(item.title) && normKey(c.artist) === normKey(item.artist)
    );
    if (existing) {
      existing.origins = addOriginTag(existing.origins, origin);
      if (origin === 'fan') {
        existing.fan_requests = (existing.fan_requests || 0) + 1;
      }
      state.selectedId = existing.id;
      saveLocalState();
      renderAll();
      if (isMobileViewport()) openMobileSheet();
      return existing;
    }

    const cand = normalizeCandidate({
      id: makeId('cand'),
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
      suitability: 0,
      identity: 0,
      hype: 0,
      feasibility: 0,
      votes: [],
      bonus_sequel: Boolean(item.has_sequel),
    });
    state.candidates.unshift(cand);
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
      suitability: 0,
      identity: 0,
      hype: 0,
      feasibility: 0,
      votes: [],
    });
    state.candidates.unshift(cand);
    state.selectedId = cand.id;
    state.originFilter = 'all';
    if (inputEl) inputEl.value = '';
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

      // Check existing candidates first to avoid duplicates (append 'fan' tag without overwriting existing tags)
      const existing = state.candidates.find(
        (c) => fuzzyScore(titleGuess, c.title) >= 0.85 || fuzzyScore(line, `${c.title} ${c.artist}`) >= 0.85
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
        // Check again against matched canonical title
        const dup = state.candidates.find((c) => normKey(c.title) === normKey(scored.title));
        if (dup) {
          dup.fan_requests = (dup.fan_requests || 0) + 1;
          dup.origins = addOriginTag(dup.origins, 'fan');
          bumped++;
        } else {
          const cand = normalizeCandidate({
            ...scored,
            id: makeId('fan'),
            origins: scored.radar_entity_id ? ['popular', 'fan'] : ['fan'],
            fan_requests: 1,
            suitability: 0,
            identity: 0,
            hype: 0,
            feasibility: 0,
            bonus_sequel: Boolean(scored.has_sequel),
          });
          state.candidates.unshift(cand);
          state.selectedId = cand.id;
          added++;
        }
      } else {
        const cand = normalizeCandidate({
          id: makeId('fan'),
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

  function renderCandidateList() {
    const container = document.getElementById('cand-list');
    const metaEl = document.getElementById('pool-count-meta');
    if (!container) return;

    const sorted = getSortedCandidates(true);
    const totalCount = state.candidates.length;
    if (metaEl) {
      metaEl.textContent =
        state.originFilter === 'all'
          ? `${totalCount} songs / 共 ${totalCount} 首候选`
          : `Showing ${sorted.length} / ${totalCount} songs · 筛选 ${sorted.length}/${totalCount} 首`;
    }

    // Update origin filter button active state + counts (multi-select membership)
    const counts = {
      all: state.candidates.length,
      popular: state.candidates.filter((c) => c.origins.includes('popular')).length,
      member: state.candidates.filter((c) => c.origins.includes('member')).length,
      fan: state.candidates.filter((c) => c.origins.includes('fan')).length,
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

    if (!sorted.length) {
      container.innerHTML =
        '<div class="p-meta" style="padding: 1rem 0.25rem;">No songs match this filter — search above or switch filter to All. / 当前筛选下暂无歌曲，请上方搜索添加或切回全部。</div>';
      return;
    }

    const setlistSongIds = new Set(state.setlist.filter((s) => s.source === 'candidate').map((s) => s.songId));

    container.innerHTML = sorted
      .map(({ song, metrics }, idx) => {
        const isSel = song.id === state.selectedId;
        const inSet = setlistSongIds.has(song.id);
        const pStats = metrics.passion;
        const passionChipsHtml = pStats.entries
          .map(
            ({ member, score }) =>
              `<span class="emoji-mini" title="${escapeHtml(member.name)}: ${score}/10">${member.emoji}${score}</span>`
          )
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

        return `
          <div class="cand-card ${isSel ? 'selected' : ''}" data-cand-id="${escapeHtml(song.id)}">
            <div class="cand-top">
              <div class="cand-rank ${!metrics.isUnrated && idx < 3 ? 'top3' : ''}">${metrics.isUnrated ? 'NEW' : `#${idx + 1}`}</div>
              <div style="min-width: 0;">
                <div class="cand-title">
                  ${escapeHtml(song.title)}
                  <a class="yt-chip" href="${escapeHtml(getSongYoutubeHref(song))}" target="_blank" rel="noopener noreferrer" title="${song.youtube_url ? 'Open saved YouTube link / 打开指定油管视频' : 'Search song on YouTube / 新窗口在油管试听'}">▶ YT</a>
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
      })
      .join('');

    container.querySelectorAll('.yt-chip').forEach((a) => {
      a.addEventListener('click', (ev) => ev.stopPropagation());
    });

    container.querySelectorAll('[data-cand-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-cand-id');
        if (!id) return;
        state.selectedId = id;
        renderCandidateList();
        renderEditor();
        renderMatrixSvg();
        if (isMobileViewport()) openMobileSheet();
      });
    });
  }

  // --- Render Interactive Song Editor ---
  function renderEditor() {
    const song = getSelectedSong();
    const editorEl = document.getElementById('song-editor');
    if (!editorEl) return;

    if (!song) {
      document.getElementById('ed-title').textContent = 'Add a song to begin / 请先添加一首歌';
      document.getElementById('ed-sub').textContent = '';
      return;
    }

    const metrics = scoreCandidate(song);
    const scoreStr = metrics.total100 === null ? 'TBD' : `${metrics.total100.toFixed(1)}/100`;

    document.getElementById('ed-title').textContent = song.title;
    const previewTitle = document.getElementById('sheet-preview-title');
    if (previewTitle) previewTitle.textContent = `${song.title} · ${scoreStr}`;

    const originBadgesEl = document.getElementById('ed-origin-badges');
    if (originBadgesEl) {
      originBadgesEl.innerHTML = renderOriginBadgesHtml(song.origins, song.fan_requests);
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
      subEl.textContent = `${song.artist}${song.tie_in ? ` · ${song.tie_in}` : ''} · ${formulaLine}`;
    }

    // YouTube link button + Setlist toggle button
    const ytBtn = document.getElementById('ed-yt-link');
    if (ytBtn) {
      ytBtn.href = getSongYoutubeHref(song);
      ytBtn.textContent = song.youtube_url ? '▶ YouTube MV' : '▶ YouTube';
    }
    const inSetlist = state.setlist.some((s) => s.source === 'candidate' && s.songId === song.id);
    const setBtn = document.getElementById('btn-toggle-setlist');
    if (setBtn) {
      setBtn.textContent = inSetlist ? '✓ In Setlist / 已在歌单 (移除)' : '＋ Add to Setlist / 加入歌单';
      setBtn.classList.toggle('primary', !inSetlist);
    }

    // Origin Tag Pills (Multi-Select) + Fan Count
    document.querySelectorAll('#origin-tag-pills [data-origin]').forEach((btn) => {
      btn.classList.toggle('active', song.origins.includes(btn.getAttribute('data-origin')));
    });
    const fanCountEl = document.getElementById('ed-fan-count');
    if (fanCountEl && Number(fanCountEl.value) !== song.fan_requests) {
      fanCountEl.value = String(song.fan_requests || 0);
    }

    // 9-Member 1-10 Passion Rating Grid (60% Avg + 40% Top-3; Unrated = —)
    const pStats = metrics.passion;
    const passionSummaryEl = document.getElementById('ed-emoji-pts');
    if (passionSummaryEl) {
      passionSummaryEl.textContent =
        pStats.blended !== null
          ? `${pStats.blended.toFixed(1)} / 10 (Avg ${pStats.avg.toFixed(1)} · Top3 ${pStats.topAvg.toFixed(1)} · ${pStats.count}/${MEMBERS.length})`
          : `TBD (0/${MEMBERS.length} rated)`;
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
        return `
          <div class="passion-tile ${tierCls}">
            <span class="passion-name"><span>${m.emoji}</span><span>${escapeHtml(m.name)}</span></span>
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

    // Stage Ratings (Band Fit & Identity + Crowd Hype) & Feasibility Discount Multiplier (0.5 steps)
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
    const notesEl = document.getElementById('ed-notes');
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
        slot.origins = [...song.origins];
        slot.youtube_url = song.youtube_url || '';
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

    const items = getSortedCandidates(false);
    const parts = [];

    // Shaded Top-Right "Lock In" & Bottom-Right "Challenge" zones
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

    // Axis titles
    parts.push(
      `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="${qFont}" fill="${colors.muted}">Desirability / 想演度 (Passion + Fit&amp;Id + Market + Hype) →</text>`
    );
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
    const axes = [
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

    // Pool Average dashed overlay
    if (state.candidates.length > 1) {
      const avg = [0, 0, 0, 0, 0];
      state.candidates.forEach((c) => {
        const r = getRatios(c);
        r.forEach((v, i) => { avg[i] += v / state.candidates.length; });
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
      const defaultRole =
        state.setlist.length === 0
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
        origins: [...song.origins],
        youtube_url: song.youtube_url || '',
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
          const srcTag =
            slot.source === 'repertoire'
              ? '<span class="p-pill ok" style="font-size: 0.6rem;">songs.html / 已会</span>'
              : renderOriginBadgesHtml(slot.origins || slot.origin);

          return `
            <div class="setlist-row">
              <span class="p-meta" style="font-weight: 800; text-align: center;">${i + 1}</span>
              <div style="min-width: 0;">
                <div style="font-weight: 800; font-size: 0.88rem; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                  ${escapeHtml(slot.title)} <a class="yt-chip" href="${escapeHtml(getSongYoutubeHref(slot))}" target="_blank" rel="noopener noreferrer">▶ YT</a> ${srcTag}
                </div>
                <div class="p-meta" style="font-size: 0.7rem;">
                  ${escapeHtml(slot.artist)} · OS ${Number(slot.os).toFixed(1)} · CN ${Number(slot.cn).toFixed(1)}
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
        <div class="health-kpi-lbl">🎻2V+3Vo Highlights / 招牌曲</div>
      </div>
    `;

    if (!n) {
      checksEl.innerHTML =
        '<div class="health-item">Add at least 3–5 tracks to unlock full Sydney Dual-Crowd, Vocal Stamina, and Rehearsal Load diagnostics. / 加入 3–5 首歌后自动生成悉尼双受众平衡、女主唱续航与排练负载体检。</div>';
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

    // Sydney Dual-Crowd Market Balance
    const avgOs = state.setlist.reduce((acc, s) => acc + Number(s.os || 3), 0) / n;
    const avgCn = state.setlist.reduce((acc, s) => acc + Number(s.cn || 3), 0) / n;
    const gap = Math.abs(avgOs - avgCn);
    diagnostics.push({
      cls: gap <= 1.0 && avgOs >= 3.2 ? 'ok' : 'warn',
      text:
        gap <= 1.0 && avgOs >= 3.2
          ? `✅ Sydney Dual-Crowd Balanced: Avg Overseas ${avgOs.toFixed(1)}/5 · China Circle ${avgCn.toFixed(1)}/5. / 悉尼本地与华语受众非常均衡（海外 ${avgOs.toFixed(1)} · 华语 ${avgCn.toFixed(1)}）。`
          : `⚠️ Audience Skew (OS ${avgOs.toFixed(1)} vs CN ${avgCn.toFixed(1)}): Mix in a dual-market bridge hit if performing to a mixed Sydney crowd. / 受众略有偏移（海外 ${avgOs.toFixed(1)} vs 华语 ${avgCn.toFixed(1)}），混合场建议补一首双通热曲。`,
    });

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
    getSortedCandidates(false).forEach(({ song, metrics }, idx) => {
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
    document.getElementById('cloud-author-select')?.addEventListener('change', () => {
      const cmtAuthor = document.getElementById('ed-comment-author');
      if (cmtAuthor && MEMBERS.some((m) => m.id === state.authorId)) {
        cmtAuthor.value = state.authorId;
      }
    });

    document.getElementById('btn-copy-tsv')?.addEventListener('click', () => {
      copyText(
        buildTsvForGoogleSheets(),
        'Copied TSV! Open Google Sheets and press Cmd/Ctrl+V. / 已复制表格格式，打开 Google Sheets 直接粘贴即可！'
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
      if (!window.confirm('Reset pool back to the 8 initial !NVOLUTION band songs? / 确定重置为乐队初始 8 首候选曲吗？')) return;
      state.candidates = buildStarterCandidates();
      state.setlist = [];
      state.originFilter = 'all';
      const sorted = getSortedCandidates(false);
      state.selectedId = sorted[0] ? sorted[0].song.id : null;
      saveLocalState();
      renderAll();
      setSyncFeedback('Reset to 8 initial band songs. / 已重置为乐队初始 8 首候选曲。');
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
      if (!window.confirm(`Remove "${song.title}" from Candidate Pool? / 确定从候选池移除「${song.title}」吗？`)) return;
      state.candidates = state.candidates.filter((c) => c.id !== song.id);
      state.setlist = state.setlist.filter((s) => !(s.source === 'candidate' && s.songId === song.id));
      const sorted = getSortedCandidates(false);
      state.selectedId = sorted[0] ? sorted[0].song.id : null;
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
