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
    '7d': '近一周旬榜',
    '3m': '近三月榜',
    '6m': '近半年旬榜',
    classic: '经典榜',
  };

  const TYPE_LABELS = {
    song: '歌曲',
    anime: '动漫',
    game: '游戏',
  };

  const SUBCAT_LABELS = {
    all: '全部歌曲',
    anime: '动漫曲',
    jrock: 'J-Rock',
    game: '游戏曲',
    vocaloid: 'Vocaloid',
  };

  const REGION_LABELS = {
    ALL: '全部地区',
    CN: '中国',
    AU: '澳洲',
    JP: '日本',
    TWHK: '港台/SEA',
    US: '欧美',
  };

  const METRIC_LABELS = {
    song_fame: '歌曲知名度',
    tie_in_buzz: '动漫/游戏讨论度',
    artist_fame: '歌手知名度',
    trendy: 'Trendy 程度',
  };

  const BENCH_COLORS = ['#38bdf8', '#10b981', '#c084fc', '#f59e0b', '#ec4899', '#94a3b8'];

  const state = {
    snapshot: null,
    window: '7d', // '7d' | '3m' | '6m' | 'classic'
    itemType: 'song', // 'song' | 'anime' | 'game'
    subCategory: 'all', // 'all' | 'anime' | 'jrock' | 'game' | 'vocaloid'
    region: 'ALL', // 'ALL' | 'CN' | 'AU' | 'JP' | 'TWHK' | 'US'
    repertoireFilter: 'all',
    search: '',
    selectedId: null,
    matrixView: 'radar', // 'radar' | 'scatter'
    xAxis: 'song_fame',
    yAxis: 'trendy',
    activeBenchmarks: new Set(),
    benchmarksInitialized: false,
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
      updateStatusBadge(baseApi ? 'API离线 → 静态数据' : null);
      renderAll();
    } catch (err) {
      pill.textContent = 'Load Failed';
      pill.className = 'radar-pill err';
      document.getElementById('rank-list').innerHTML =
        `<div class="panel-meta" style="color:#ef4444;">无法加载 data/radar-snapshot.json (${escapeHtml(String(err))})</div>`;
    }
  }

  async function triggerBackendSync() {
    const baseApi = state.apiUrl.trim().replace(/\/+$/, '');
    if (!baseApi) {
      alert('请先在数据源中输入后端 API 地址（如 http://localhost:8000）再点击 Run Sync。');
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

  // --- Rendering ---
  function renderAll() {
    if (!state.snapshot) return;
    renderSourceHealth();

    // Show/hide song-only dropdowns cleanly
    const isSong = state.itemType === 'song';
    document.getElementById('subcat-wrap').style.display = isSong ? 'inline-flex' : 'none';
    document.getElementById('rep-filter-wrap').style.display = isSong ? 'inline-flex' : 'none';

    const items = getFilteredList();
    const all = getEntities();
    if (!state.selectedId || !items.some((e) => e.entity_id === state.selectedId)) {
      state.selectedId = items.length ? items[0].entity_id : (all[0]?.entity_id || null);
    }

    const catLabel = isSong ? SUBCAT_LABELS[state.subCategory] : TYPE_LABELS[state.itemType];
    document.getElementById('list-heading').textContent =
      `${WINDOW_LABELS[state.window]} — ${catLabel} (${REGION_LABELS[state.region]})`;
    document.getElementById('list-summary-meta').textContent = `共 ${items.length} 条结果`;

    renderRankList(items);

    const selected = all.find((e) => e.entity_id === state.selectedId) || null;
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

  function renderRankList(items) {
    const list = document.getElementById('rank-list');
    if (!items.length) {
      list.innerHTML = '<div class="panel-meta" style="padding: 1rem 0;">当前筛选条件下暂无结果。</div>';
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
          ? '<span class="radar-pill ok" style="padding:0.06rem 0.4rem; font-size:0.65rem;">✓ 已收录</span>'
          : '';
        const cnTitle = e.title_cn && e.title_cn !== e.canonical_title ? ` (${e.title_cn})` : '';
        const metaLine =
          e.item_type === 'song'
            ? [e.artist, e.tie_in_title_cn || e.tie_in_title].filter(Boolean).join(' • ')
            : [e.artist, e.era].filter(Boolean).join(' • ');

        return `
          <div class="rank-item ${isSel ? 'selected' : ''}" data-eid="${escapeHtml(e.entity_id)}">
            <div class="rank-num ${idx < 3 ? 'top3' : ''}">#${idx + 1}</div>
            <div style="min-width: 0;">
              <div class="rank-title-row">
                <span class="rank-title">${escapeHtml(e.canonical_title)}</span>
                <span style="font-size:0.78rem; color:var(--text-secondary);">${escapeHtml(cnTitle)}</span>
                ${subBadge}
                ${repTag}
              </div>
              <div class="rank-sub">${escapeHtml(metaLine)}</div>
            </div>
            <div class="rank-right">
              <span class="rank-score">${score}</span>
              <span class="trend-chip trend-${escapeHtml(e.trend_status || 'steady')}">${escapeHtml(e.trend_label || '稳步')}</span>
            </div>
          </div>
        `;
      })
      .join('');

    list.querySelectorAll('.rank-item').forEach((row) => {
      row.addEventListener('click', () => {
        state.selectedId = row.getAttribute('data-eid');
        renderAll();
      });
    });
  }

  function renderBenchmarkStrip() {
    const strip = document.getElementById('benchmark-strip');
    const benches = getBenchmarkSongs();
    const label = '<span class="panel-meta" style="margin-right:0.2rem;">代表曲目对比:</span>';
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

  // --- View A: 4-Axis Diamond Radar Chart ---
  function drawFourAxisRadar(selected) {
    const svg = document.getElementById('matrix-svg');
    const W = 480;
    const H = 315;
    const cx = W / 2;
    const cy = H / 2 + 4;
    const R = 108;

    // 4 axes clockwise from Top: song_fame, tie_in_buzz, trendy, artist_fame
    const axes = [
      { key: 'song_fame', label: '歌曲本身有名程度', angle: -Math.PI / 2, tx: cx, ty: cy - R - 16, anchor: 'middle' },
      { key: 'tie_in_buzz', label: '联动动漫/游戏讨论度', angle: 0, tx: cx + R + 12, ty: cy + 4, anchor: 'start' },
      { key: 'trendy', label: 'Trendy 程度 (上升趋势)', angle: Math.PI / 2, tx: cx, ty: cy + R + 22, anchor: 'middle' },
      { key: 'artist_fame', label: '歌手知名度', angle: Math.PI, tx: cx - R - 12, ty: cy + 4, anchor: 'end' },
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

    // Axis spokes & labels
    axes.forEach((a) => {
      const [ex, ey] = pointFor(100, a.angle);
      out += `<line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="var(--text-secondary)" stroke-width="0.9" opacity="0.3" />`;
      out += `<text x="${a.tx}" y="${a.ty}" text-anchor="${a.anchor}" fill="var(--text-primary)" font-size="11.5" font-weight="700">${escapeHtml(a.label)}</text>`;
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
        out += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.2" fill="${color}" />`;
      });
    });

    // Plot Selected Song boldly on top!
    if (selected) {
      const m = getMatrix(selected);
      const pts = axes.map((a) => pointFor(m[a.key], a.angle).map((n) => n.toFixed(1)).join(',')).join(' ');
      out += `<polygon points="${pts}" fill="var(--accent-primary)" fill-opacity="0.26" stroke="var(--accent-primary)" stroke-width="2.6" />`;
      axes.forEach((a) => {
        const [px, py] = pointFor(m[a.key], a.angle);
        out += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.8" fill="var(--accent-primary)" stroke="var(--bg-primary)" stroke-width="1.5" />`;
      });
      // Compact legend badge inside top-left
      out += `<rect x="10" y="10" width="10" height="10" rx="2" fill="var(--accent-primary)" />`;
      out += `<text x="25" y="19" fill="var(--text-primary)" font-size="11" font-weight="700">当前选中: ${escapeHtml(selected.canonical_title.slice(0, 22))}</text>`;
    }

    svg.innerHTML = out;
  }

  // --- View B: 2D Customizable Matrix Scatter (Benchmarks + Selected Song) ---
  function drawTwoDimScatter(selected) {
    const svg = document.getElementById('matrix-svg');
    const W = 480;
    const H = 315;
    const padL = 44;
    const padR = 22;
    const padT = 22;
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

    out += `<text x="${padL + plotW / 2}" y="${H - 8}" text-anchor="middle" fill="var(--text-secondary)" font-size="11.5" font-weight="600">${escapeHtml(METRIC_LABELS[state.xAxis])} →</text>`;
    out += `<text x="14" y="${padT + plotH / 2}" text-anchor="middle" fill="var(--text-secondary)" font-size="11.5" font-weight="600" transform="rotate(-90 14 ${padT + plotH / 2})">${escapeHtml(METRIC_LABELS[state.yAxis])} →</text>`;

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
      // Dot radius gently scales with artist_fame
      const r = isSel ? 9.5 : 5 + (m.artist_fame / 100) * 3.5;
      const anchor = xv > 68 ? 'end' : 'start';
      const dx = xv > 68 ? -12 : 12;
      let ly = cy + 4;
      for (let t = 0; t < 4; t++) {
        if (!placed.some((p) => Math.abs(p.x - (cx + dx)) < 85 && Math.abs(p.y - ly) < 14)) break;
        ly += t % 2 === 0 ? 13 : -24;
        ly = Math.max(padT + 14, Math.min(H - padB - 8, ly));
      }
      placed.push({ x: cx + dx, y: ly });

      const fill = isSel ? 'var(--accent-primary)' : color;
      out += `<g style="cursor:pointer;" data-scatter-eid="${escapeHtml(entity.entity_id)}">`;
      if (isSel) {
        out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="16" fill="var(--accent-primary)" opacity="0.22" />`;
      }
      out += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${fill}" stroke="var(--bg-primary)" stroke-width="1.6" />`;
      out += `<text x="${(cx + dx).toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="var(--text-primary)" font-size="11" font-weight="${isSel ? '800' : '600'}">${escapeHtml(entity.canonical_title.slice(0, 22))}</text>`;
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
    const subParts = [
      entity.title_cn && entity.title_cn !== entity.canonical_title ? entity.title_cn : '',
      entity.artist,
      entity.tie_in_title && entity.item_type === 'song' ? `联动: ${entity.tie_in_title_cn || entity.tie_in_title}` : '',
      entity.era,
    ].filter(Boolean);
    document.getElementById('det-sub').textContent = subParts.join(' • ');

    const trendBadge = document.getElementById('det-trend-badge');
    trendBadge.textContent = entity.trend_label || '稳步流行';
    trendBadge.className = `trend-chip trend-${entity.trend_status || 'steady'}`;

    const repBadge = document.getElementById('det-rep-badge');
    repBadge.style.display = entity.in_repertoire ? 'inline-flex' : 'none';
    if (entity.in_repertoire) {
      repBadge.textContent = `✓ 已收录${entity.repertoire_match ? ': ' + entity.repertoire_match : ''}`;
    }

    const vel = Number(entity.velocity_7d_pct || 0);
    const velEl = document.getElementById('det-vel');
    velEl.textContent = `趋势变化: ${vel >= 0 ? '+' : ''}${vel.toFixed(0)}%`;
    velEl.style.color = vel < 0 ? '#f59e0b' : '#10b981';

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
    const regs = ['CN', 'AU', 'JP', 'TWHK', 'US'];
    document.getElementById('region-mini-strip').innerHTML = regs
      .map((r) => {
        const val = Math.round(getScore(entity, r, state.window));
        const activeCls = state.region === r ? 'active-reg' : '';
        return `
          <div class="region-mini-box ${activeCls}">
            <div class="region-mini-lbl">${r === 'TWHK' ? 'TW/HK' : r}</div>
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

    document.getElementById('search-input').addEventListener('input', (e) => {
      state.search = e.target.value;
      renderAll();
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

  document.addEventListener('DOMContentLoaded', () => {
    initThemeSwitcher();
    bindEvents();
    loadSnapshot();
  });
})();
