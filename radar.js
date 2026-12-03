/**
 * !NVOLUTION Unlisted Anime Music & Meme Trend Radar Frontend
 * Supports live FastAPI backend connection with seamless fallback to data/radar-snapshot.json.
 */

(() => {
  const STORAGE_API_KEY = 'involution-radar-api-url';
  const STORAGE_TOKEN_KEY = 'involution-radar-sync-token';
  const MAX_UNCOVERED_ON_GRAPH = 10;

  const REGION_LABELS = {
    AU: 'AU (Sydney)',
    US: 'US / Western',
    JP: 'Japan',
    TWHK: 'TW / HK / SEA',
    GLOBAL: 'All Overseas',
  };

  const SOURCE_LABELS = {
    netease: 'NetEase ACG',
    bilibili_music: 'Bilibili Music',
    bilibili_kichiku: 'Bilibili 鬼畜',
    bangumi: 'Bangumi',
    moegirl: 'Moegirl 梗',
    apple_music_cn: 'Apple Music CN',
    youtube: 'YouTube',
    anilist: 'AniList',
    reddit: 'Reddit',
    apple_music: 'Apple Music',
    animethemes: 'AnimeThemes',
  };

  const CATEGORY_META = {
    anime: { label: 'Anime', cls: 'cat-anime' },
    vocaloid: { label: 'Vocaloid', cls: 'cat-vocaloid' },
    game: { label: 'Game-Tied', cls: 'cat-game' },
    jmusic: { label: 'J-Pop / J-Rock', cls: 'cat-jmusic' },
    meme: { label: 'Meme', cls: 'cat-meme' },
  };

  const state = {
    snapshot: null,
    mode: 'music',
    category: 'all',
    region: 'AU',
    window: 'live',
    repertoireFilter: 'all',
    search: '',
    selectedId: null,
    rightTab: 'inspector', // 'inspector' | 'browse'
    pinnedIds: new Set(),
    sortBy: 'combined',
    sortAsc: false,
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

  // --- Data Loading (Live Backend -> Static JSON Fallback) ---
  async function loadSnapshot() {
    const pill = document.getElementById('mode-status-pill');
    const urlInput = document.getElementById('api-url-input');
    const baseApi = state.apiUrl.trim().replace(/\/+$/, '');
    if (urlInput && urlInput.value !== baseApi) urlInput.value = baseApi;

    if (baseApi) {
      try {
        pill.textContent = 'Connecting to backend...';
        pill.className = 'radar-pill warn';
        const resp = await fetch(`${baseApi}/api/snapshot`, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        state.snapshot = await resp.json();
        state.usingLiveApi = true;
        updateConnectionBadge();
        renderAll();
        return;
      } catch (err) {
        console.warn('Live backend unreachable, falling back to static JSON:', err);
        state.usingLiveApi = false;
      }
    }

    try {
      const resp = await fetch('data/radar-snapshot.json', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.snapshot = await resp.json();
      state.usingLiveApi = false;
      updateConnectionBadge(baseApi ? 'Backend unreachable → Static JSON' : null);
      renderAll();
    } catch (err) {
      pill.textContent = 'Failed to load snapshot';
      pill.className = 'radar-pill err';
      document.getElementById('source-health-strip').innerHTML =
        `<span class="panel-meta" style="color:#ef4444;">Error loading data/radar-snapshot.json (${escapeHtml(String(err))}). Serve via HTTP (e.g. python3 -m http.server) or connect backend API.</span>`;
    }
  }

  async function triggerBackendSync() {
    const baseApi = state.apiUrl.trim().replace(/\/+$/, '');
    if (!baseApi) {
      alert('Enter your running backend API URL first (e.g., http://localhost:8000) and click Connect.');
      return;
    }
    const btn = document.getElementById('btn-trigger-sync');
    const orig = btn.textContent;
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
      btn.textContent = orig;
      btn.disabled = false;
    }
  }

  function updateConnectionBadge(overrideMsg) {
    const pill = document.getElementById('mode-status-pill');
    const syncLbl = document.getElementById('last-sync-label');
    if (!state.snapshot) return;

    const snapMode = state.snapshot.mode || 'seed_baseline';
    if (overrideMsg) {
      pill.textContent = overrideMsg;
      pill.className = 'radar-pill warn';
    } else if (state.usingLiveApi) {
      pill.textContent = snapMode === 'live_sync' ? 'LIVE BACKEND API' : `BACKEND API (${snapMode.toUpperCase()})`;
      pill.className = snapMode === 'live_sync' ? 'radar-pill ok' : 'radar-pill warn';
    } else {
      pill.textContent = snapMode === 'live_sync' ? 'STATIC SNAPSHOT (DAILY SYNC)' : 'STATIC SNAPSHOT (SEED BASELINE)';
      pill.className = snapMode === 'live_sync' ? 'radar-pill ok' : 'radar-pill warn';
    }

    const syncedAt = state.snapshot.synced_at ? state.snapshot.synced_at.replace('T', ' ').replace('+00:00', ' UTC') : '--';
    syncLbl.textContent = `Sync: ${syncedAt}`;
  }

  // --- Helpers ---
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getScores(entity) {
    const cn = Number((entity.china_heat || {})[state.window] || 0);
    const osMap = (entity.overseas_heat || {})[state.region] || (entity.overseas_heat || {}).AU || {};
    const os = Number(osMap[state.window] || 0);
    return { cn, os };
  }

  function getQuadrant(cn, os) {
    if (cn >= 55 && os >= 55) return { id: 'universal', label: 'Universal ★', color: '#f59e0b' };
    if (cn >= 55 && os < 55) return { id: 'cn_dominant', label: 'CN-Dominant', color: '#ef4444' };
    if (cn < 55 && os >= 55) return { id: 'overseas_dominant', label: 'Overseas-Led', color: '#38bdf8' };
    return { id: 'niche', label: 'Niche / Cult', color: '#94a3b8' };
  }

  function getEntityCategory(entity) {
    if (entity.category && CATEGORY_META[entity.category]) return entity.category;
    if (entity.kind === 'meme') return 'meme';
    const tags = (entity.tags || []).map((t) => String(t).toLowerCase());
    if (tags.some((t) => t.includes('vocaloid'))) return 'vocaloid';
    if (tags.some((t) => t.includes('game'))) return 'game';
    if (tags.some((t) => t.includes('j-pop') || t.includes('jmusic'))) return 'jmusic';
    return 'anime';
  }

  function renderCategoryBadge(entity) {
    const cat = getEntityCategory(entity);
    const meta = CATEGORY_META[cat] || CATEGORY_META.anime;
    return `<span class="cat-badge ${meta.cls}">${escapeHtml(meta.label)}</span>`;
  }

  function getFilteredEntities() {
    if (!state.snapshot || !state.snapshot.entities) return [];
    const q = state.search.trim().toLowerCase();

    return state.snapshot.entities.filter((e) => {
      if (state.mode === 'music' && e.kind !== 'music') return false;
      if (state.mode === 'meme' && e.kind !== 'meme') return false;
      if (state.mode === 'crossover' && !e.is_crossover) return false;

      if (state.category !== 'all' && getEntityCategory(e) !== state.category) return false;

      if (state.repertoireFilter === 'covered' && !e.in_repertoire) return false;
      if (state.repertoireFilter === 'gap' && e.in_repertoire) return false;

      if (q) {
        const hay = [
          e.canonical_title,
          e.title_cn,
          e.title_jp,
          e.anime_title,
          e.anime_title_cn,
          e.artist,
          getEntityCategory(e),
          ...(e.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function heatColorStyle(val) {
    const v = Math.max(0, Math.min(100, Number(val || 0)));
    if (v >= 85) return 'background: rgba(239, 68, 68, 0.24); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.45);';
    if (v >= 70) return 'background: rgba(245, 158, 11, 0.22); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.45);';
    if (v >= 55) return 'background: rgba(56, 189, 248, 0.18); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);';
    return 'background: rgba(148, 163, 184, 0.12); color: var(--text-secondary); border: 1px solid var(--glass-border);';
  }

  function selectGraphItems(items) {
    const byHeatDesc = (a, b) => {
      const sa = getScores(a);
      const sb = getScores(b);
      return sb.cn + sb.os - (sa.cn + sa.os);
    };
    const inSetlist = items.filter((e) => e.in_repertoire).sort(byHeatDesc);
    const notInSetlist = items.filter((e) => !e.in_repertoire).sort(byHeatDesc);

    // Always prioritize the currently selected song in the Right Tab + any pinned songs so
    // any song you inspect or pick from the Right Tab ALWAYS renders itself inside the Matrix!
    const mustIncludeUncovered = [];
    const restUncovered = [];
    notInSetlist.forEach((e) => {
      if (e.entity_id === state.selectedId || state.pinnedIds.has(e.entity_id)) {
        mustIncludeUncovered.push(e);
      } else {
        restUncovered.push(e);
      }
    });

    // Respect max-10 uncovered cap unless user explicitly pinned >10 items themselves
    const cap = Math.max(MAX_UNCOVERED_ON_GRAPH, mustIncludeUncovered.length);
    const cappedUncovered = [...mustIncludeUncovered, ...restUncovered].slice(0, cap);

    // Also include selected/pinned entity from full snapshot if active filter hid it from `items`
    const graphMap = new Map();
    [...inSetlist, ...cappedUncovered].forEach((e) => graphMap.set(e.entity_id, e));
    const allEntities = (state.snapshot && state.snapshot.entities) || [];
    if (state.selectedId && !graphMap.has(state.selectedId)) {
      const selObj = allEntities.find((e) => e.entity_id === state.selectedId);
      if (selObj) graphMap.set(selObj.entity_id, selObj);
    }
    state.pinnedIds.forEach((pid) => {
      if (!graphMap.has(pid)) {
        const pObj = allEntities.find((e) => e.entity_id === pid);
        if (pObj) graphMap.set(pObj.entity_id, pObj);
      }
    });

    return {
      graphItems: Array.from(graphMap.values()),
      uncoveredTotal: notInSetlist.length,
      uncoveredShown: cappedUncovered.length,
      coveredShown: inSetlist.length,
    };
  }

  // --- Rendering ---
  function renderAll() {
    if (!state.snapshot) return;
    renderSourceHealth();

    const items = getFilteredEntities();
    const allEntities = state.snapshot.entities || [];
    if (!state.selectedId || !allEntities.some((e) => e.entity_id === state.selectedId)) {
      state.selectedId = items.length ? items[0].entity_id : null;
    }

    const graphMeta = selectGraphItems(items);

    const modeTitle =
      state.mode === 'music'
        ? 'Music Heat Matrix'
        : state.mode === 'meme'
          ? 'Meme & 梗 Matrix'
          : state.mode === 'crossover'
            ? 'Meme → Music Crossover Matrix'
            : 'Unified Music + Meme Matrix';
    const catSuffix = state.category !== 'all' ? ` [${CATEGORY_META[state.category].label}]` : '';
    document.getElementById('quadrant-heading').textContent =
      `China vs. Overseas (${REGION_LABELS[state.region]}) — ${modeTitle}${catSuffix}`;

    let countText = `${graphMeta.graphItems.length} shown`;
    if (state.repertoireFilter === 'gap') {
      countText =
        graphMeta.uncoveredTotal > MAX_UNCOVERED_ON_GRAPH
          ? `Top ${graphMeta.uncoveredShown} of ${graphMeta.uncoveredTotal} not in setlist`
          : `${graphMeta.uncoveredShown} not in setlist (max ${MAX_UNCOVERED_ON_GRAPH})`;
    } else if (graphMeta.uncoveredTotal > MAX_UNCOVERED_ON_GRAPH) {
      countText = `${graphMeta.graphItems.length} on graph (top ${graphMeta.uncoveredShown}/${graphMeta.uncoveredTotal} uncovered) • ${items.length} in list`;
    } else {
      countText = `${graphMeta.graphItems.length} on graph`;
    }
    document.getElementById('visible-count').textContent = countText;

    const clearPinsBtn = document.getElementById('btn-clear-pins');
    if (clearPinsBtn) {
      clearPinsBtn.style.display = state.pinnedIds.size > 0 ? 'inline-flex' : 'none';
      clearPinsBtn.textContent = `Clear Pins (${state.pinnedIds.size})`;
    }

    document.getElementById('browse-tab-count').textContent = String(items.length);

    renderQuadrant(graphMeta.graphItems);
    const selected = allEntities.find((e) => e.entity_id === state.selectedId) || null;
    renderInspector(selected);
    renderRightBrowseList(items);
    renderHeatmapTable(items);
    renderRepertoireGaps();
  }

  function renderSourceHealth() {
    const strip = document.getElementById('source-health-strip');
    const sources = state.snapshot.sources || [];
    if (!sources.length) {
      strip.innerHTML = '<span class="panel-meta">No source diagnostics available.</span>';
      return;
    }

    const cnChips = sources.filter((s) => s.market === 'CN');
    const osChips = sources.filter((s) => s.market !== 'CN');

    const chipHtml = (s) =>
      `<span class="source-chip" title="${escapeHtml(s.message || s.status)}">` +
      `<span class="source-dot ${escapeHtml(s.status)}"></span>` +
      `${escapeHtml(s.name)}</span>`;

    strip.innerHTML =
      `<span class="panel-meta" style="margin-right:0.2rem;">CN:</span>` +
      cnChips.map(chipHtml).join('') +
      `<span class="panel-meta" style="margin:0 0.25rem 0 0.6rem;">OVERSEAS:</span>` +
      osChips.map(chipHtml).join('');
  }

  function renderQuadrant(items) {
    const svg = document.getElementById('quadrant-svg');
    const W = 560;
    const H = 360;
    const padL = 44;
    const padR = 20;
    const padT = 22;
    const padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const xPos = (v) => padL + (Math.max(0, Math.min(100, v)) / 100) * plotW;
    const yPos = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;

    let out = '';

    // Gridlines
    [25, 55, 80].forEach((val) => {
      const gx = xPos(val);
      const gy = yPos(val);
      const isMid = val === 55;
      out += `<line x1="${gx}" y1="${padT}" x2="${gx}" y2="${H - padB}" stroke="var(--text-secondary)" stroke-width="${isMid ? 1.2 : 0.8}" stroke-dasharray="${isMid ? '5,4' : '2,5'}" opacity="${isMid ? 0.42 : 0.18}" />`;
      out += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="var(--text-secondary)" stroke-width="${isMid ? 1.2 : 0.8}" stroke-dasharray="${isMid ? '5,4' : '2,5'}" opacity="${isMid ? 0.42 : 0.18}" />`;
    });

    out += `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="var(--glass-border)" stroke-width="1.2" rx="4" />`;

    // Quadrant Labels
    out += `<text x="${padL + 8}" y="${padT + 16}" fill="#ef4444" font-size="11" font-family="var(--font-mono)" font-weight="600" opacity="0.9">CN-ONLY VIRAL / 圈内爆款</text>`;
    out += `<text x="${W - padR - 8}" y="${padT + 16}" text-anchor="end" fill="#f59e0b" font-size="11" font-family="var(--font-mono)" font-weight="600" opacity="0.95">UNIVERSAL BANGERS ★</text>`;
    out += `<text x="${padL + 8}" y="${H - padB - 8}" fill="var(--text-secondary)" font-size="11" font-family="var(--font-mono)" opacity="0.7">NICHE / CULT</text>`;
    out += `<text x="${W - padR - 8}" y="${H - padB - 8}" text-anchor="end" fill="#38bdf8" font-size="11" font-family="var(--font-mono)" font-weight="600" opacity="0.9">OVERSEAS-DOMINANT</text>`;

    // Axis Titles
    out += `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" fill="var(--text-secondary)" font-size="12">Overseas Heat — ${escapeHtml(REGION_LABELS[state.region])} →</text>`;
    out += `<text x="14" y="${padT + plotH / 2}" text-anchor="middle" fill="var(--text-secondary)" font-size="12" transform="rotate(-90 14 ${padT + plotH / 2})">China Heat →</text>`;

    const nodes = items.map((entity) => {
      const { cn, os } = getScores(entity);
      return {
        entity,
        cn,
        os,
        cx: xPos(os),
        cy: yPos(cn),
        isSel: entity.entity_id === state.selectedId,
      };
    });

    // Render selected node last so it stays on top
    nodes.sort((a, b) => Number(a.isSel) - Number(b.isSel));

    const placed = [];
    nodes.forEach(({ entity, cn, os, cx, cy, isSel }) => {
      const q = getQuadrant(cn, os);
      const r = isSel ? 9 : 6.8;
      const anchor = os > 66 ? 'end' : 'start';
      const dx = os > 66 ? -12 : 12;
      let ly = cy + 4;

      for (let t = 0; t < 5; t++) {
        const hit = placed.some((p) => Math.abs(p.x - (cx + dx)) < 96 && Math.abs(p.y - ly) < 14);
        if (!hit) break;
        ly += t % 2 === 0 ? 13 : -24;
        ly = Math.max(padT + 26, Math.min(H - padB - 18, ly));
      }
      placed.push({ x: cx + dx, y: ly });

      const isPinned = state.pinnedIds.has(entity.entity_id);
      const label = (entity.canonical_title || '').split(' / ')[0].slice(0, 24);
      out += `<g class="dot-node" data-eid="${escapeHtml(entity.entity_id)}">`;
      if (isSel) {
        out += `<circle cx="${cx}" cy="${cy}" r="15" fill="${q.color}" opacity="0.24" />`;
      }
      if (isPinned) {
        out += `<circle cx="${cx}" cy="${cy}" r="${r + 4.8}" fill="none" stroke="#c084fc" stroke-width="1.8" stroke-dasharray="3,2" />`;
      }
      if (entity.in_repertoire) {
        out += `<circle cx="${cx}" cy="${cy}" r="${r + 2.8}" fill="none" stroke="#10b981" stroke-width="2" />`;
      }
      out += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${q.color}" stroke="var(--bg-primary)" stroke-width="1.6" />`;
      out += `<text x="${cx + dx}" y="${ly}" text-anchor="${anchor}" fill="var(--text-primary)" font-size="11.5" font-weight="${isSel || isPinned ? '700' : '500'}" opacity="${isSel || isPinned ? '1' : '0.88'}">${escapeHtml(label)}</text>`;
      out += `</g>`;
    });

    if (!items.length) {
      out += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="var(--text-secondary)" font-size="13">No matching items for the current filter.</text>`;
    }

    svg.innerHTML = out;
    svg.querySelectorAll('.dot-node').forEach((el) => {
      el.addEventListener('click', () => {
        state.selectedId = el.getAttribute('data-eid');
        renderAll();
      });
    });
  }

  function renderInspector(entity) {
    if (!entity) {
      document.getElementById('ins-title').textContent = 'No item selected';
      document.getElementById('ins-alt').textContent = '';
      document.getElementById('ins-meta').textContent = 'Try broadening your search or filter settings.';
      document.getElementById('ins-badges').innerHTML = '';
      document.getElementById('ins-cn').textContent = '--';
      document.getElementById('ins-os').textContent = '--';
      document.getElementById('ins-vel').textContent = '--';
      document.getElementById('ins-bars-cn').innerHTML = '';
      document.getElementById('ins-bars-os').innerHTML = '';
      document.getElementById('ins-sparkline').innerHTML = '';
      return;
    }

    const { cn, os } = getScores(entity);
    const q = getQuadrant(cn, os);

    document.getElementById('ins-title').textContent = entity.canonical_title;
    const altParts = [entity.title_cn, entity.title_jp].filter((x, i, arr) => x && x !== entity.canonical_title && arr.indexOf(x) === i);
    document.getElementById('ins-alt').textContent = altParts.join('  •  ');
    document.getElementById('ins-meta').textContent =
      [entity.anime_title, entity.artist, entity.era].filter(Boolean).join('  •  ');

    // Badges
    const badges = [];
    badges.push(renderCategoryBadge(entity));
    badges.push(`<span class="radar-pill" style="border-color:${q.color}; color:${q.color};">${escapeHtml(q.label)}</span>`);
    if (entity.is_crossover) {
      badges.push(`<span class="radar-pill warn">Meme ↔ Music Crossover</span>`);
    }
    if (entity.in_repertoire) {
      badges.push(`<span class="radar-pill ok">✓ In Setlist: ${escapeHtml(entity.repertoire_match || 'Matched')}</span>`);
    } else {
      badges.push(`<span class="radar-pill">Not in songs.html yet</span>`);
    }
    document.getElementById('ins-badges').innerHTML = badges.join('');

    const pinBtn = document.getElementById('btn-pin-selected');
    if (pinBtn) {
      const pinned = state.pinnedIds.has(entity.entity_id);
      pinBtn.textContent = pinned ? '★ Pinned on Matrix' : '☆ Pin on Matrix';
      pinBtn.classList.toggle('primary', pinned);
    }

    // KPIs
    document.getElementById('ins-cn').textContent = Math.round(cn);
    document.getElementById('ins-os').textContent = Math.round(os);
    document.getElementById('ins-os-lbl').textContent = `${REGION_LABELS[state.region]} Heat`;
    const vel = Number(entity.velocity_7d_pct || 0);
    const velEl = document.getElementById('ins-vel');
    velEl.textContent = `${vel >= 0 ? '+' : ''}${vel.toFixed(0)}%`;
    velEl.style.color = vel < 0 ? '#f59e0b' : '#10b981';

    // Split Platform Bars
    const cnPlatforms = entity.platform_scores_cn || {};
    const osRegKey = state.region === 'GLOBAL' ? 'AU' : state.region;
    const osPlatforms = (entity.platform_scores_overseas || {})[osRegKey] || {};
    document.getElementById('ins-os-col-title').textContent = `Overseas (${REGION_LABELS[state.region]})`;

    const renderBarSet = (obj, color) => {
      const entries = Object.entries(obj);
      if (!entries.length) return '<span class="panel-meta">No direct platform readings</span>';
      return entries
        .sort((a, b) => b[1] - a[1])
        .map(([src, val]) => {
          const pct = Math.max(0, Math.min(100, Math.round(Number(val))));
          return `
            <div class="sig-bar-row">
              <div class="sig-bar-top">
                <span>${escapeHtml(SOURCE_LABELS[src] || src)}</span>
                <span class="code-font" style="color:var(--text-primary); font-weight:600;">${pct}</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill" style="width:${pct}%; background:${color};"></div>
              </div>
            </div>
          `;
        })
        .join('');
    };

    document.getElementById('ins-bars-cn').innerHTML = renderBarSet(cnPlatforms, '#ef4444');
    document.getElementById('ins-bars-os').innerHTML = renderBarSet(osPlatforms, '#38bdf8');

    // Dual Sparkline
    document.getElementById('ins-lifecycle').textContent = entity.lifecycle_type || 'Tracked';
    renderDualSparkline(entity.history_points || []);

    document.getElementById('ins-lead-lag').textContent = `// LEAD_LAG: ${entity.lead_lag_note || 'Balanced'}`;
    document.getElementById('ins-strategy').textContent = entity.strategy_note || '';
  }

  function renderRightBrowseList(items) {
    const container = document.getElementById('right-browse-list');
    if (!container) return;
    if (!items.length) {
      container.innerHTML = '<div class="panel-meta">No songs or memes match your current filter.</div>';
      return;
    }

    const sorted = [...items].sort((a, b) => {
      const sa = getScores(a);
      const sb = getScores(b);
      return sb.cn + sb.os - (sa.cn + sa.os);
    });

    container.innerHTML = sorted
      .map((e) => {
        const { cn, os } = getScores(e);
        const isSel = e.entity_id === state.selectedId;
        const isPinned = state.pinnedIds.has(e.entity_id);
        return `
          <div class="browse-row ${isSel ? 'active-row' : ''}" data-eid="${escapeHtml(e.entity_id)}">
            <div style="min-width: 0;">
              <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;">
                ${renderCategoryBadge(e)}
                <span style="font-weight: 700; font-size: 0.86rem; color: var(--text-primary);">${escapeHtml(e.canonical_title)}</span>
              </div>
              <div style="font-size: 0.74rem; color: var(--text-secondary); margin-top: 0.15rem;">
                ${escapeHtml(e.anime_title || e.title_cn || '')}${e.artist ? ' • ' + escapeHtml(e.artist) : ''}
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.5rem; shrink: 0;">
              <div class="gap-scores">CN ${Math.round(cn)}<br>${escapeHtml(state.region)} ${Math.round(os)}</div>
              <button type="button" class="radar-btn ${isPinned ? 'primary' : ''} btn-toggle-pin" data-pin-eid="${escapeHtml(e.entity_id)}" style="padding: 0.25rem 0.55rem; font-size: 0.7rem;">
                ${isPinned ? '★ Plotted' : '☆ Plot'}
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll('.browse-row').forEach((row) => {
      row.addEventListener('click', (evt) => {
        if (evt.target.closest('.btn-toggle-pin')) return;
        state.selectedId = row.getAttribute('data-eid');
        renderAll();
      });
    });

    container.querySelectorAll('.btn-toggle-pin').forEach((btn) => {
      btn.addEventListener('click', (evt) => {
        evt.stopPropagation();
        const eid = btn.getAttribute('data-pin-eid');
        if (state.pinnedIds.has(eid)) state.pinnedIds.delete(eid);
        else {
          state.pinnedIds.add(eid);
          state.selectedId = eid;
        }
        renderAll();
      });
    });
  }

  function renderDualSparkline(points) {
    const svg = document.getElementById('ins-sparkline');
    if (!points.length) {
      svg.innerHTML = '<text x="160" y="38" text-anchor="middle" fill="var(--text-secondary)" font-size="11">No history points yet</text>';
      return;
    }
    const W = 320;
    const H = 68;
    const padX = 10;
    const padY = 8;
    const n = Math.max(1, points.length - 1);

    const toLine = (key) =>
      points
        .map((p, i) => {
          const x = padX + (i / n) * (W - padX * 2);
          const v = Math.max(0, Math.min(100, Number(p[key] ?? 50)));
          const y = H - padY - (v / 100) * (H - padY * 2);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');

    const firstDate = points[0]?.date || '';
    const lastDate = points[points.length - 1]?.date || '';

    svg.innerHTML = `
      <line x1="${padX}" y1="${H / 2}" x2="${W - padX}" y2="${H / 2}" stroke="var(--glass-border)" stroke-dasharray="3,4" />
      <polyline fill="none" stroke="#ef4444" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${toLine('cn')}" />
      <polyline fill="none" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${toLine('os')}" />
      <text x="${padX}" y="${H - 1}" fill="var(--text-secondary)" font-size="9.5" font-family="var(--font-mono)">${escapeHtml(firstDate)}</text>
      <text x="${W - padX}" y="${H - 1}" text-anchor="end" fill="var(--text-secondary)" font-size="9.5" font-family="var(--font-mono)">${escapeHtml(lastDate)}</text>
    `;
  }

  function renderHeatmapTable(items) {
    const tbody = document.getElementById('heatmap-tbody');
    const win = state.window;

    const getVal = (e, col) => {
      if (col === 'title') return (e.canonical_title || '').toLowerCase();
      if (col === 'cn') return Number((e.china_heat || {})[win] || 0);
      if (col === 'twhk') return Number(((e.overseas_heat || {}).TWHK || {})[win] || 0);
      if (col === 'jp') return Number(((e.overseas_heat || {}).JP || {})[win] || 0);
      if (col === 'au') return Number(((e.overseas_heat || {}).AU || {})[win] || 0);
      if (col === 'us') return Number(((e.overseas_heat || {}).US || {})[win] || 0);
      if (col === 'vel') return Number(e.velocity_7d_pct || 0);
      if (col === 'lifecycle') return (e.lifecycle_type || '').toLowerCase();
      if (col === 'setlist') return e.in_repertoire ? 1 : 0;
      const { cn, os } = getScores(e);
      return cn + os;
    };

    const sorted = [...items].sort((a, b) => {
      const av = getVal(a, state.sortBy);
      const bv = getVal(b, state.sortBy);
      if (typeof av === 'string') return state.sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      return state.sortAsc ? av - bv : bv - av;
    });

    tbody.innerHTML = sorted
      .map((e) => {
        const cn = Math.round(getVal(e, 'cn'));
        const tw = Math.round(getVal(e, 'twhk'));
        const jp = Math.round(getVal(e, 'jp'));
        const au = Math.round(getVal(e, 'au'));
        const us = Math.round(getVal(e, 'us'));
        const vel = Number(e.velocity_7d_pct || 0);
        const selClass = e.entity_id === state.selectedId ? 'selected-row' : '';
        const crossBadge = e.is_crossover ? ' <span class="radar-pill warn" style="font-size:0.65rem; padding:0.1rem 0.4rem;">Crossover</span>' : '';

        return `
          <tr class="${selClass}" data-eid="${escapeHtml(e.entity_id)}">
            <td>
              <div style="display:flex; align-items:center; gap:0.4rem; flex-wrap:wrap; font-weight:700; color:var(--text-primary);">${renderCategoryBadge(e)}<span>${escapeHtml(e.canonical_title)}</span>${crossBadge}</div>
              <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:0.15rem;">${escapeHtml(e.title_cn || e.anime_title)} &bull; ${escapeHtml(e.artist || e.anime_title)}</div>
            </td>
            <td><span class="heat-cell" style="${heatColorStyle(cn)}">${cn}</span></td>
            <td><span class="heat-cell" style="${heatColorStyle(tw)}">${tw}</span></td>
            <td><span class="heat-cell" style="${heatColorStyle(jp)}">${jp}</span></td>
            <td><span class="heat-cell" style="${heatColorStyle(au)}">${au}</span></td>
            <td><span class="heat-cell" style="${heatColorStyle(us)}">${us}</span></td>
            <td class="code-font" style="font-weight:700; color:${vel < 0 ? '#f59e0b' : '#10b981'};">${vel >= 0 ? '+' : ''}${vel.toFixed(0)}%</td>
            <td>
              <div style="font-weight:600; font-size:0.8rem; color:var(--text-primary);">${escapeHtml(e.lifecycle_type)}</div>
              <div style="font-size:0.74rem; color:var(--text-secondary);">${escapeHtml(e.lead_lag_note)}</div>
            </td>
            <td>
              ${
                e.in_repertoire
                  ? '<span class="radar-pill ok" style="font-size:0.7rem;">In Setlist</span>'
                  : '<span class="radar-pill" style="font-size:0.7rem;">Gap</span>'
              }
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('tr[data-eid]').forEach((row) => {
      row.addEventListener('click', () => {
        state.selectedId = row.getAttribute('data-eid');
        renderAll();
      });
    });
  }

  function renderRepertoireGaps() {
    const rep = state.snapshot.repertoire_summary;
    const grid = document.getElementById('gap-grid');
    const lbl = document.getElementById('rep-stats-label');
    if (!rep) {
      grid.innerHTML = '<span class="panel-meta">No repertoire analysis present in snapshot.</span>';
      return;
    }

    const bal = rep.repertoire_evergreen_balance || { china: 0, au: 0 };
    lbl.textContent =
      `${rep.total_songs_in_html} songs parsed from songs.html  •  ` +
      `${rep.tracked_repertoire_matches} matched on radar  •  ` +
      `Evergreen balance: CN ${bal.china} / AU ${bal.au}`;

    const opp = rep.opportunities || {};
    const sections = [
      { title: 'Mixed Sydney Crowd (Universal ★)', list: opp.mixed_sydney_crowd || [], mode: 'music' },
      { title: 'CN Diaspora Gigs (CN-Dominant)', list: opp.cn_diaspora_hits || [], mode: 'music' },
      { title: 'Western Con Anthems (AU/US-Led)', list: opp.overseas_con_hits || [], mode: 'music' },
      { title: 'Meme Medley Gags (Crossover)', list: opp.meme_medley_gags || [], mode: 'crossover' },
    ];

    grid.innerHTML = sections
      .map((sec) => {
        const rows = sec.list.length
          ? sec.list
              .map(
                (item) => `
                <div class="gap-item" data-eid="${escapeHtml(item.entity_id)}" data-mode="${sec.mode}">
                  <div>
                    <div class="gap-item-title">${escapeHtml(item.title)}</div>
                    <div class="gap-item-sub">${escapeHtml(item.anime || '')}${item.artist ? ' • ' + escapeHtml(item.artist) : ''}</div>
                  </div>
                  <div class="gap-scores">CN ${Math.round(item.cn)}<br>AU ${Math.round(item.au)}</div>
                </div>
              `
              )
              .join('')
          : '<div class="panel-meta">All top candidates already covered!</div>';

        return `<div class="gap-card"><h3>${escapeHtml(sec.title)}</h3>${rows}</div>`;
      })
      .join('');

    grid.querySelectorAll('.gap-item').forEach((el) => {
      el.addEventListener('click', () => {
        const targetMode = el.getAttribute('data-mode');
        const eid = el.getAttribute('data-eid');
        state.mode = targetMode;
        state.category = 'all';
        state.repertoireFilter = 'all';
        document.getElementById('sel-repertoire').value = 'all';
        document.querySelectorAll('#mode-tabs .seg-tab').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-mode') === targetMode);
        });
        document.querySelectorAll('#category-tabs .cat-chip').forEach((c) => {
          c.classList.toggle('active', c.getAttribute('data-category') === 'all');
        });
        state.selectedId = eid;
        renderAll();
        document.getElementById('inspector-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
  }

  // --- Event Wiring ---
  function bindEvents() {
    document.querySelectorAll('#mode-tabs .seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.getAttribute('data-mode');
        if (state.mode === 'music' && state.category === 'meme') {
          state.category = 'all';
          syncCategoryChips();
        } else if (state.mode === 'meme' && state.category !== 'all' && state.category !== 'meme') {
          state.category = 'all';
          syncCategoryChips();
        }
        document.querySelectorAll('#mode-tabs .seg-tab').forEach((b) => b.classList.toggle('active', b === btn));
        renderAll();
      });
    });

    function syncCategoryChips() {
      document.querySelectorAll('#category-tabs .cat-chip').forEach((c) => {
        c.classList.toggle('active', c.getAttribute('data-category') === state.category);
      });
    }

    document.querySelectorAll('#category-tabs .cat-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.category = chip.getAttribute('data-category');
        // Keep Mode compatible with the chosen category so user never hits an empty mismatch
        if (state.category === 'meme' && state.mode === 'music') {
          state.mode = 'meme';
          document.querySelectorAll('#mode-tabs .seg-tab').forEach((b) =>
            b.classList.toggle('active', b.getAttribute('data-mode') === 'meme')
          );
        } else if (state.category !== 'all' && state.category !== 'meme' && state.mode === 'meme') {
          state.mode = 'music';
          document.querySelectorAll('#mode-tabs .seg-tab').forEach((b) =>
            b.classList.toggle('active', b.getAttribute('data-mode') === 'music')
          );
        }
        syncCategoryChips();
        renderAll();
      });
    });

    document.querySelectorAll('#right-panel-tabs .seg-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.rightTab = btn.getAttribute('data-right-tab');
        document.querySelectorAll('#right-panel-tabs .seg-tab').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('right-view-inspector').style.display = state.rightTab === 'inspector' ? 'flex' : 'none';
        document.getElementById('right-view-browse').style.display = state.rightTab === 'browse' ? 'flex' : 'none';
      });
    });

    document.getElementById('btn-pin-selected').addEventListener('click', () => {
      if (!state.selectedId) return;
      if (state.pinnedIds.has(state.selectedId)) state.pinnedIds.delete(state.selectedId);
      else state.pinnedIds.add(state.selectedId);
      renderAll();
    });

    document.getElementById('btn-clear-pins').addEventListener('click', () => {
      state.pinnedIds.clear();
      renderAll();
    });

    document.getElementById('sel-region').addEventListener('change', (e) => {
      state.region = e.target.value;
      renderAll();
    });
    document.getElementById('sel-window').addEventListener('change', (e) => {
      state.window = e.target.value;
      renderAll();
    });
    document.getElementById('sel-repertoire').addEventListener('change', (e) => {
      state.repertoireFilter = e.target.value;
      renderAll();
    });
    document.getElementById('search-input').addEventListener('input', (e) => {
      state.search = e.target.value;
      renderAll();
    });

    document.querySelectorAll('#heatmap-table thead th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const col = th.getAttribute('data-sort');
        if (state.sortBy === col) state.sortAsc = !state.sortAsc;
        else {
          state.sortBy = col;
          state.sortAsc = col === 'title';
        }
        renderAll();
      });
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

  document.addEventListener('DOMContentLoaded', () => {
    initThemeSwitcher();
    bindEvents();
    loadSnapshot();
  });
})();
