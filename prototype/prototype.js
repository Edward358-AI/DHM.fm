import { rollTo } from '../public/js/counter.js';
import {
  NOW,
  REDIRECT_URI,
  DEFAULT_CUSTOM,
  RANGES_DATA,
  RECENT_PLAYS,
  ACCURACY_DATA,
  DATA_PAGE_SAMPLE,
  getCustomRangeData,
  getRecentPlaysForRange,
  getTopLists,
  getNowPlayingState,
  getTrackData,
  getArtistData,
  getAlbumData,
} from './sample.js';
import {
  escapeHtml,
  formatDhm,
  formatSrDuration,
  formatRangeDates,
  formatClock,
  formatPct,
  formatCount,
  formatTime,
  formatDate,
  formatFullDate,
  hasCjk,
  ICONS,
  counter,
  sourceStrip,
  rangeCaption,
  rangeSwitch,
  rangeSelect,
  unitSelect,
  topCategorySelect,
  dashTabs,
  customRangeBar,
  dayBars,
  nowPlaying,
  rankedList,
  recentPlays,
  statsRow,
  playRug,
  playLog,
  driftMeter,
  comparisonChart,
  layout,
  trackUrl,
  artistUrl,
  albumUrl,
} from './components.js';

const params = new URLSearchParams(location.search);
const VALID_RANGES = new Set(['today', '7d', '30d', '12m', 'all', 'custom']);
const VALID_STATES = new Set(['playing', 'paused', 'idle', 'rate-limited', 'disconnected', 'offline', 'empty']);
const VALID_UNITS = new Set(['dhm', 'hm', 'm']);

function getPrefs() {
  const theme = localStorage.getItem('dhm_theme') || 'system';
  const clock = localStorage.getItem('dhm_clock') || '24';
  const rawUnit = localStorage.getItem('dhm_unit');
  const unit = rawUnit && VALID_UNITS.has(rawUnit) ? rawUnit : 'dhm';
  return { theme, clock, unit, locale: 'en-US' };
}

function applyTheme(theme) {
  if (theme === 'dark' || theme === 'light') {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

function getRange() {
  const q = params.get('range');
  if (q && VALID_RANGES.has(q)) return q;
  const saved = localStorage.getItem('dhm_range');
  if (saved && VALID_RANGES.has(saved)) return saved;
  return '30d';
}

function getHomeState() {
  const q = params.get('state');
  return q && VALID_STATES.has(q) ? q : 'playing';
}

function positionThumb(seg, instant = false) {
  const thumb = seg.querySelector('.seg-thumb');
  const active = seg.querySelector('[aria-checked="true"]');
  if (!thumb || !active) return;
  if (instant) thumb.style.transition = 'none';
  thumb.style.width = `${active.offsetWidth}px`;
  thumb.style.transform = `translateX(${active.offsetLeft}px)`;
  if (instant) {
    void thumb.offsetWidth;
    thumb.style.transition = '';
  }
}

function wireSegmented(seg, onPick) {
  if (!seg) return;
  positionThumb(seg, true);
  window.addEventListener('resize', () => positionThumb(seg, true));
  const btns = [...seg.querySelectorAll('[role="radio"]')];
  const select = (btn) => {
    for (const b of btns) {
      const hit = b === btn;
      b.setAttribute('aria-checked', String(hit));
      b.tabIndex = hit ? 0 : -1;
    }
    positionThumb(seg);
    onPick(btn);
  };
  seg.addEventListener('click', (e) => {
    const btn = e.target.closest('[role="radio"]');
    if (btn) select(btn);
  });
  seg.addEventListener('keydown', (e) => {
    const cur = btns.indexOf(document.activeElement);
    if (cur === -1) return;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (cur + 1) % btns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (cur - 1 + btns.length) % btns.length;
    if (next !== -1) {
      e.preventDefault();
      btns[next].focus();
      select(btns[next]);
    }
  });
}

function wireUnitSwitch(prefs, onChange) {
  const group = document.querySelector('[data-unit-switch]');
  const selectEl = document.querySelector('[data-unit-select]');
  const btns = group ? [...group.querySelectorAll('[role="radio"]')] : [];
  const apply = (unit) => {
    if (!unit || !VALID_UNITS.has(unit) || unit === prefs.unit) return;
    prefs.unit = unit;
    localStorage.setItem('dhm_unit', unit);
    for (const b of btns) {
      const hit = b.dataset.unit === unit;
      b.setAttribute('aria-checked', String(hit));
      b.tabIndex = hit ? 0 : -1;
    }
    if (selectEl) selectEl.value = unit;
    onChange(unit);
  };
  if (group) {
    group.addEventListener('click', (e) => {
      const btn = e.target.closest('[role="radio"]');
      if (btn) apply(btn.dataset.unit);
    });
    group.addEventListener('keydown', (e) => {
      const cur = btns.indexOf(document.activeElement);
      if (cur === -1) return;
      let next = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (cur + 1) % btns.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (cur - 1 + btns.length) % btns.length;
      if (next !== -1) {
        e.preventDefault();
        const target = btns[next];
        target.focus();
        apply(target.dataset.unit);
      }
    });
  }
  selectEl?.addEventListener('change', (e) => apply(e.target.value));
}

function wireSourceSheet() {
  const dlg = document.getElementById('source-sheet');
  if (!dlg) return;
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-source-sheet]')) {
      dlg.showModal();
    } else if (e.target.closest('[data-close-source-sheet]') || e.target === dlg) {
      dlg.close();
    }
  });
}

let docScrubAbort = null;

function wireScrub(container, readout, stepper, itemSelector, onIndex, onDone) {
  if (!container || !readout) return;
  const items = [...container.querySelectorAll(itemSelector)];
  if (!items.length) return;
  docScrubAbort?.abort();
  docScrubAbort = new AbortController();

  let activeIdx = -1;
  let pinned = false;
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let lockedAxis = null;

  const prevBtn = stepper?.querySelector('[data-step="-1"]');
  const nextBtn = stepper?.querySelector('[data-step="1"]');

  const syncStepper = () => {
    if (!stepper) return;
    stepper.hidden = !pinned || activeIdx < 0;
    if (prevBtn) prevBtn.disabled = activeIdx <= 0;
    if (nextBtn) nextBtn.disabled = activeIdx >= items.length - 1;
  };

  const setIdx = (idx, pin = pinned) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    pinned = pin;
    if (clamped !== activeIdx) {
      if (activeIdx >= 0) items[activeIdx].classList.remove('bar--active', 'is-active');
      activeIdx = clamped;
      const item = items[activeIdx];
      item.classList.add('bar--active', 'is-active');
      container.classList.add('has-active');
      container.setAttribute('aria-valuenow', String(activeIdx));
      readout.textContent = item.dataset.label || '';
      onIndex(item, activeIdx);
    }
    syncStepper();
  };

  const clear = () => {
    if (activeIdx >= 0) items[activeIdx].classList.remove('bar--active', 'is-active');
    activeIdx = -1;
    pinned = false;
    dragging = false;
    moved = false;
    lockedAxis = null;
    container.classList.remove('has-active');
    readout.innerHTML = '&nbsp;';
    syncStepper();
    onDone();
  };

  const indexFromClientX = (clientX) => {
    const rect = container.getBoundingClientRect();
    const ratio = (clientX - rect.left) / Math.max(1, rect.width);
    return Math.max(0, Math.min(items.length - 1, Math.floor(ratio * items.length)));
  };

  container.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    lockedAxis = e.pointerType === 'mouse' ? 'x' : null;
  });

  container.addEventListener('pointermove', (e) => {
    if (!dragging && e.pointerType === 'mouse') {
      if (!pinned) setIdx(indexFromClientX(e.clientX), false);
      return;
    }
    if (!dragging) return;
    if (!lockedAxis) {
      const dx = Math.abs(e.clientX - startX);
      const dy = Math.abs(e.clientY - startY);
      if (dx + dy < 6) return;
      lockedAxis = dx >= dy ? 'x' : 'y';
      if (lockedAxis === 'x') {
        moved = true;
        container.setPointerCapture?.(e.pointerId);
      }
    }
    if (lockedAxis === 'x') {
      if (Math.abs(e.clientX - startX) >= 6) moved = true;
      if (moved) setIdx(indexFromClientX(e.clientX), true);
    }
  });

  container.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    const axis = lockedAxis;
    lockedAxis = null;
    if (axis === 'y') return;
    const idx = indexFromClientX(e.clientX);
    if (!moved) {
      if (pinned && idx === activeIdx) clear();
      else setIdx(idx, true);
    } else {
      setIdx(activeIdx >= 0 ? activeIdx : idx, true);
    }
  });

  container.addEventListener('pointercancel', () => {
    dragging = false;
    lockedAxis = null;
  });

  container.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !dragging && !pinned) clear();
  });

  stepper?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-step]');
    if (!btn) return;
    const step = Number(btn.dataset.step);
    if (step === 0) clear();
    else setIdx((activeIdx >= 0 ? activeIdx : 0) + step, true);
  });

  document.addEventListener('pointerdown', (e) => {
    if (pinned && !e.target.closest('.bars-wrap, .comp-chart-wrap')) clear();
  }, { signal: docScrubAbort.signal });

  container.addEventListener('keydown', (e) => {
    const cur = activeIdx >= 0 ? activeIdx : items.length - 1;
    if (e.key === 'ArrowRight') { e.preventDefault(); setIdx(cur + 1, true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setIdx(cur - 1, true); }
    else if (e.key === 'Escape') { clear(); }
  });
}

function setLiveFavicon(active) {
  const link = document.querySelector('link[rel="icon"]') || (() => {
    const el = document.createElement('link');
    el.rel = 'icon';
    document.head.appendChild(el);
    return el;
  })();
  const dot = active ? `<circle cx="26" cy="6" r="5" fill="#F2A53A"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#090B10"/><text x="16" y="21" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="11" fill="#F1E9D8">dhm</text>${dot}</svg>`;
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function renderPrototypeBar(extraHtml = '') {
  const styleId = 'proto-bar-style';
  if (!document.getElementById(styleId)) {
    const st = document.createElement('style');
    st.id = styleId;
    st.textContent = `
      .proto-bar {
        margin: 24px auto 80px;
        max-width: 1240px;
        padding: 12px var(--pad-page);
        border-top: 1px dashed var(--line-strong);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        font-size: 13px;
        color: var(--text-3);
      }
      .proto-bar select, .proto-bar button {
        font-size: 13px;
        min-height: 36px;
        padding: 4px 10px;
        border-radius: 8px;
        border: 1px solid var(--line);
        background: var(--ink-2);
        color: var(--text-1);
        cursor: pointer;
      }
      .proto-bar a { color: var(--text-2); text-decoration: underline; }
      @media (min-width: 600px) { .proto-bar { margin-bottom: 24px; } }
    `;
    document.head.appendChild(st);
  }
  const prefs = getPrefs();
  const bar = document.createElement('aside');
  bar.className = 'proto-bar';
  bar.setAttribute('aria-label', 'Prototype controls');
  bar.innerHTML = `
    <strong>Prototype</strong>
    <label>Theme
      <select data-proto-theme>
        <option value="system"${prefs.theme === 'system' ? ' selected' : ''}>System</option>
        <option value="dark"${prefs.theme === 'dark' ? ' selected' : ''}>Dark</option>
        <option value="light"${prefs.theme === 'light' ? ' selected' : ''}>Light</option>
      </select>
    </label>
    ${extraHtml}
    <a href="connect.html">First-run screen</a>
  `;
  document.body.appendChild(bar);
  bar.querySelector('[data-proto-theme]')?.addEventListener('change', (e) => {
    const val = e.target.value;
    localStorage.setItem('dhm_theme', val);
    applyTheme(val);
  });
}

function buildHomeStatus(homeState) {
  if (homeState === 'playing') return { label: 'live' };
  if (homeState === 'rate-limited') return { label: 'paused' };
  if (homeState === 'offline') return { label: 'idle' };
  return { label: 'idle' };
}

function buildHomeBanner(homeState, prefs) {
  if (homeState === 'rate-limited') {
    return `<div class="banner" role="status"><div class="banner-inner"><span class="icon">${ICONS['alert-circle']}</span><span class="banner-text">Spotify asked DHM.fm to wait. Checking again at ${escapeHtml(formatTime(Date.parse('2026-12-21T14:06:00Z'), prefs))}.</span></div></div>`;
  }
  if (homeState === 'disconnected') {
    return `<div class="banner banner--error" role="status"><div class="banner-inner"><span class="icon">${ICONS['alert-circle']}</span><span class="banner-text">Spotify disconnected.</span><a href="connect.html" class="btn btn-secondary">Reconnect</a></div></div>`;
  }
  if (homeState === 'offline') {
    return `<div class="banner" role="status"><div class="banner-inner"><span class="icon">${ICONS['wifi-off']}</span><span class="banner-text">Offline. Showing data from ${escapeHtml(formatTime(NOW, prefs))}.</span></div></div>`;
  }
  return '';
}

function loadSectionState(sec, defaultRange, fallbackUnit, useUrl = false) {
  const qRange = useUrl ? params.get('range') : null;
  const savedRange = localStorage.getItem(`dhm_${sec}_range`) || (useUrl ? localStorage.getItem('dhm_range') : null);
  const rawRange = qRange && VALID_RANGES.has(qRange)
    ? qRange
    : (savedRange && VALID_RANGES.has(savedRange) ? savedRange : defaultRange);
  const savedUnit = localStorage.getItem(`dhm_${sec}_unit`);
  const unit = savedUnit && VALID_UNITS.has(savedUnit) ? savedUnit : fallbackUnit;
  let from = (useUrl ? params.get('from') : null) || localStorage.getItem(`dhm_${sec}_from`) || (useUrl ? localStorage.getItem('dhm_custom_from') : null) || DEFAULT_CUSTOM.from;
  let to = (useUrl ? params.get('to') : null) || localStorage.getItem(`dhm_${sec}_to`) || (useUrl ? localStorage.getItem('dhm_custom_to') : null) || DEFAULT_CUSTOM.to;
  if (!getCustomRangeData(from, to)) {
    from = DEFAULT_CUSTOM.from;
    to = DEFAULT_CUSTOM.to;
  }
  return { range: rawRange, unit, from, to };
}

function renderHome() {
  const prefs = getPrefs();
  const homeState = getHomeState();
  const isEmpty = homeState === 'empty';
  const npData = getNowPlayingState(homeState === 'offline' ? 'idle' : homeState);
  let activeTab = 'tracks';
  let recentShown = 20;
  const savedDash = sessionStorage.getItem('dhm_dash_tab');
  let dashTab = savedDash === 'top' || savedDash === 'recent' ? savedDash : 'overview';

  const ov = loadSectionState('overview', '30d', prefs.unit, true);
  const topState = loadSectionState('top', '30d', prefs.unit, false);
  const recState = loadSectionState('recent', 'all', prefs.unit, false);
  const sections = { overview: ov, top: topState, recent: recState };

  const ovPrefs = { ...prefs, unit: ov.unit };
  const topPrefs = { ...prefs, unit: topState.unit };
  const recPrefs = { ...prefs, unit: recState.unit };

  const captionFor = (st) => (st.range === 'custom' ? formatRangeDates(st.from, st.to, prefs) : rangeCaption(st.range));

  const getRangeBundle = (st) => {
    const raw = st.range === 'custom' ? getCustomRangeData(st.from, st.to) : RANGES_DATA[st.range];
    if (isEmpty) {
      return {
        ms: 0,
        streams: 0,
        shortPlays: 0,
        bySource: { import: 0, live: 0, estimated: 0 },
        buckets: raw.buckets.map((b) => ({ ...b, ms: 0 })),
        bucketMode: raw.bucketMode || null,
      };
    }
    return raw;
  };

  const getRecentRows = () => (isEmpty ? [] : getRecentPlaysForRange(recState.range, recState.from, recState.to));

  const renderInner = () => {
    const ovBundle = getRangeBundle(ov);
    const topBundle = getRangeBundle(topState);
    const lists = isEmpty ? { tracks: [], artists: [], albums: [] } : getTopLists(topState.range, topBundle.ms);
    const meta = isEmpty
      ? ''
      : `${formatCount(ovBundle.streams, prefs)} streams, ${formatCount(ovBundle.shortPlays, prefs)} short plays`;
    const cap = captionFor(ov);
    const srText = formatSrDuration(ovBundle.ms, ov.unit, cap.toLowerCase());

    const emptyNotice = isEmpty
      ? `<div class="card" style="display:flex;flex-direction:column;gap:12px;">
          <p class="prose">Counting since ${escapeHtml(formatTime(NOW, prefs))} today. Import your Spotify history to fill in the years before.</p>
          <div><a href="data.html" class="btn btn-secondary">Import history</a></div>
        </div>`
      : '';

    const npHtml = isEmpty ? '' : nowPlaying(npData, RECENT_PLAYS[0], prefs, NOW);
    const topTabsHtml = `<div class="seg desktop-only-inline" role="radiogroup" aria-label="Top category" data-seg="top">
      <span class="seg-thumb" aria-hidden="true"></span>
      <button type="button" class="seg-btn" role="radio" aria-checked="${activeTab === 'tracks'}" data-top-tab="tracks" tabindex="${activeTab === 'tracks' ? '0' : '-1'}">Tracks</button>
      <button type="button" class="seg-btn" role="radio" aria-checked="${activeTab === 'artists'}" data-top-tab="artists" tabindex="${activeTab === 'artists' ? '0' : '-1'}">Artists</button>
      <button type="button" class="seg-btn" role="radio" aria-checked="${activeTab === 'albums'}" data-top-tab="albums" tabindex="${activeTab === 'albums' ? '0' : '-1'}">Albums</button>
    </div>`;

    const allRecent = getRecentRows();
    const recentSlice = allRecent.slice(0, recentShown);
    const showMoreRecent = `<button type="button" class="btn-quiet" data-more-recent${recentShown >= allRecent.length ? ' hidden' : ''}>Show more</button>`;

    return `<div class="split" data-dash="${dashTab}">
      ${dashTabs(dashTab)}
      <div class="rail">
        <div class="sticky-range desktop-only">${rangeSwitch(ov.range)}</div>
        <div class="dash-overview" data-dash-panel="overview">
          <div class="mobile-controls mobile-only">
            ${rangeSelect(ov.range, 'overview')}
            ${unitSelect(ov.unit, 'overview')}
          </div>
          ${customRangeBar(ov.from, ov.to, ov.range !== 'custom', 'overview')}
          <div data-counter-wrap>${counter(ovBundle.ms, { id: 'home-counter', size: 'full', unit: ov.unit, hideMobileUnitSwitch: true, caption: cap, meta, srText, live: homeState === 'playing' })}</div>
          ${emptyNotice}
          <div data-source-wrap>${sourceStrip(ovBundle.bySource, ovPrefs)}</div>
          <div data-bars-wrap>${dayBars(ovBundle.buckets, ov.range, ovPrefs, NOW, ovBundle.bucketMode)}</div>
          ${npHtml}
        </div>
      </div>
      <div class="content">
        <section class="section" data-dash-panel="top" aria-labelledby="top-heading">
          <div class="mobile-controls mobile-only">
            ${rangeSelect(topState.range, 'top')}
            ${unitSelect(topState.unit, 'top')}
          </div>
          <div class="section-head">
            <div class="section-head-main">
              <h2 id="top-heading" class="section-title">Top</h2>
              <div class="section-inline-controls desktop-only-inline">
                ${rangeSelect(topState.range, 'top', 'select select--quiet')}
                ${unitSelect(topState.unit, 'top', 'select select--quiet')}
              </div>
            </div>
            <div class="mobile-only">${topCategorySelect(activeTab)}</div>
            ${topTabsHtml}
          </div>
          ${customRangeBar(topState.from, topState.to, topState.range !== 'custom', 'top')}
          <div data-top-panel="tracks"${activeTab !== 'tracks' ? ' hidden' : ''}>${rankedList(lists.tracks, 'tracks', topPrefs)}</div>
          <div data-top-panel="artists"${activeTab !== 'artists' ? ' hidden' : ''}>${rankedList(lists.artists, 'artists', topPrefs)}</div>
          <div data-top-panel="albums"${activeTab !== 'albums' ? ' hidden' : ''}>${rankedList(lists.albums, 'albums', topPrefs)}</div>
        </section>
        <section class="section" data-dash-panel="recent" aria-labelledby="recent-heading">
          <div class="mobile-controls mobile-only">
            ${rangeSelect(recState.range, 'recent')}
            ${unitSelect(recState.unit, 'recent')}
          </div>
          <div class="section-head">
            <div class="section-head-main">
              <h2 id="recent-heading" class="section-title">Recent plays</h2>
              <div class="section-inline-controls desktop-only-inline">
                ${rangeSelect(recState.range, 'recent', 'select select--quiet')}
                ${unitSelect(recState.unit, 'recent', 'select select--quiet')}
              </div>
            </div>
          </div>
          ${customRangeBar(recState.from, recState.to, recState.range !== 'custom', 'recent')}
          <div data-recent-list>${recentPlays(recentSlice, recPrefs, NOW)}</div>
          ${showMoreRecent}
        </section>
      </div>
    </div>
    ${homeState === 'playing' ? `<button type="button" class="np-dock" data-np-dock aria-label="Show now playing">
      <div class="np-dock-body">
        <span class="dot dot--amber" aria-hidden="true"></span>
        <div class="np-dock-text"><span class="np-dock-title">${escapeHtml(npData.trackName)}</span> <span class="np-dock-artist">· ${escapeHtml(npData.artistName)}</span></div>
        <span class="np-dock-pos tnum" data-np-dock-pos>${escapeHtml(formatClock(npData.progressMs))}</span>
      </div>
      <div class="np-progress"><div class="np-progress-fill" data-np-dock-fill style="width:${((npData.progressMs / npData.durationMs) * 100).toFixed(2)}%"></div></div>
    </button>` : ''}`;
  };

  document.getElementById('app').innerHTML = layout({
    title: 'Listening',
    tab: 'listening',
    prefs,
    status: buildHomeStatus(homeState),
    now: NOW,
    banner: buildHomeBanner(homeState, prefs),
    body: renderInner(),
  });

  const counterEl = () => document.getElementById('home-counter');
  let baseMs = getRangeBundle(ov).ms;
  if (!sessionStorage.getItem('dhm_rolled') && !isEmpty) {
    sessionStorage.setItem('dhm_rolled', '1');
    rollTo(counterEl(), baseMs, { fromZero: true, unit: ov.unit });
  }

  const wireHomeInteractive = () => {
    const syncCustomVisibility = (sec) => {
      const st = sections[sec];
      const box = document.querySelector(`[data-custom-range="${sec}"]`);
      const err = document.querySelector(`[data-custom-err="${sec}"]`);
      if (box) box.hidden = st.range !== 'custom';
      if (err) err.hidden = true;
    };

    const syncSelects = (sec) => {
      const st = sections[sec];
      document.querySelectorAll(`[data-range-select="${sec}"]`).forEach((el) => { el.value = st.range; });
      document.querySelectorAll(`[data-unit-select="${sec}"]`).forEach((el) => { el.value = st.unit; });
    };

    const persistSection = (sec) => {
      const st = sections[sec];
      localStorage.setItem(`dhm_${sec}_range`, st.range);
      localStorage.setItem(`dhm_${sec}_unit`, st.unit);
      if (st.range === 'custom') {
        localStorage.setItem(`dhm_${sec}_from`, st.from);
        localStorage.setItem(`dhm_${sec}_to`, st.to);
      }
      if (sec === 'overview') {
        localStorage.setItem('dhm_range', st.range);
        const url = new URL(location.href);
        url.searchParams.set('range', st.range);
        if (st.range === 'custom') {
          localStorage.setItem('dhm_custom_from', st.from);
          localStorage.setItem('dhm_custom_to', st.to);
          url.searchParams.set('from', st.from);
          url.searchParams.set('to', st.to);
        } else {
          url.searchParams.delete('from');
          url.searchParams.delete('to');
        }
        history.replaceState(null, '', url);
      }
    };

    const applyOverview = (animateBars = true) => {
      persistSection('overview');
      syncCustomVisibility('overview');
      syncSelects('overview');
      const seg = document.querySelector('[data-seg="range"]');
      if (seg) {
        for (const b of seg.querySelectorAll('[role="radio"]')) {
          const hit = b.dataset.range === ov.range;
          b.setAttribute('aria-checked', String(hit));
          b.tabIndex = hit ? 0 : -1;
        }
        positionThumb(seg);
      }
      const bundle = getRangeBundle(ov);
      baseMs = bundle.ms;
      const cap = captionFor(ov);
      const cEl = counterEl();
      cEl.querySelector('.counter-caption').textContent = cap;
      const metaEl = cEl.querySelector('.counter-meta');
      if (metaEl) {
        metaEl.textContent = isEmpty ? '' : `${formatCount(bundle.streams, prefs)} streams, ${formatCount(bundle.shortPlays, prefs)} short plays`;
      }
      rollTo(cEl, bundle.ms, {
        unit: ov.unit,
        durationMs: 720,
        srText: formatSrDuration(bundle.ms, ov.unit, cap.toLowerCase()),
      });
      document.querySelector('[data-source-wrap]').innerHTML = sourceStrip(bundle.bySource, ovPrefs);
      const barsWrap = document.querySelector('[data-bars-wrap]');
      barsWrap.innerHTML = dayBars(bundle.buckets, ov.range, ovPrefs, NOW, bundle.bucketMode);
      if (animateBars) {
        for (const fill of barsWrap.querySelectorAll('.bar-fill')) fill.style.transform = 'scaleY(0)';
        requestAnimationFrame(() => {
          for (const fill of barsWrap.querySelectorAll('.bar-fill')) fill.style.transform = 'scaleY(1)';
        });
      }
      wireBars();
    };

    const applyTop = () => {
      persistSection('top');
      syncCustomVisibility('top');
      syncSelects('top');
      const bundle = getRangeBundle(topState);
      const lists = isEmpty ? { tracks: [], artists: [], albums: [] } : getTopLists(topState.range, bundle.ms);
      for (const kind of ['tracks', 'artists', 'albums']) {
        const panel = document.querySelector(`[data-top-panel="${kind}"]`);
        const wasExpanded = panel.querySelector('[data-toggle-50]')?.dataset.expanded === 'true';
        panel.innerHTML = rankedList(lists[kind], kind, topPrefs);
        if (wasExpanded) {
          const btn = panel.querySelector('[data-toggle-50]');
          if (btn) {
            for (const row of panel.querySelectorAll('[data-rank-row]')) row.hidden = false;
            btn.dataset.expanded = 'true';
            btn.textContent = 'Show 10';
          }
        }
      }
      wireShow50();
    };

    const applyRecent = () => {
      persistSection('recent');
      syncCustomVisibility('recent');
      syncSelects('recent');
      recentShown = 20;
      const all = getRecentRows();
      document.querySelector('[data-recent-list]').innerHTML = recentPlays(all.slice(0, recentShown), recPrefs, NOW);
      const moreBtn = document.querySelector('[data-more-recent]');
      if (moreBtn) moreBtn.hidden = recentShown >= all.length;
    };

    wireSegmented(document.querySelector('[data-seg="range"]'), (btn) => {
      const nextRange = btn.dataset.range;
      if (!nextRange || nextRange === ov.range) return;
      ov.range = nextRange;
      applyOverview(true);
    });

    for (const [sec, applyFn] of [['overview', () => applyOverview(true)], ['top', applyTop], ['recent', applyRecent]]) {
      const st = sections[sec];
      document.querySelectorAll(`[data-range-select="${sec}"]`).forEach((sel) => {
        sel.addEventListener('change', (e) => {
          const nextRange = e.target.value;
          if (!nextRange || nextRange === st.range) return;
          st.range = nextRange;
          applyFn();
        });
      });

      const fromInput = document.querySelector(`[data-custom-from="${sec}"]`);
      const toInput = document.querySelector(`[data-custom-to="${sec}"]`);
      const onDateChange = () => {
        const f = fromInput?.value;
        const t = toInput?.value;
        if (!f || !t) return;
        const errEl = document.querySelector(`[data-custom-err="${sec}"]`);
        if (!getCustomRangeData(f, t)) {
          if (errEl) {
            errEl.textContent = 'Start date must be on or before end date';
            errEl.hidden = false;
          }
          return;
        }
        st.from = f;
        st.to = t;
        st.range = 'custom';
        applyFn();
      };
      fromInput?.addEventListener('change', onDateChange);
      toInput?.addEventListener('change', onDateChange);
    }

    wireUnitSwitch(ovPrefs, (unit) => {
      ov.unit = unit;
      persistSection('overview');
      syncSelects('overview');
      const bundle = getRangeBundle(ov);
      const cap = captionFor(ov);
      rollTo(counterEl(), baseMs, {
        unit,
        durationMs: 480,
        srText: formatSrDuration(baseMs, unit, cap.toLowerCase()),
      });
      document.querySelector('[data-source-wrap]').innerHTML = sourceStrip(bundle.bySource, ovPrefs);
      document.querySelector('[data-bars-wrap]').innerHTML = dayBars(bundle.buckets, ov.range, ovPrefs, NOW, bundle.bucketMode);
      wireBars();
    });

    document.querySelectorAll('[data-unit-select="top"]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const u = e.target.value;
        if (!VALID_UNITS.has(u) || u === topState.unit) return;
        topState.unit = u;
        topPrefs.unit = u;
        applyTop();
      });
    });

    document.querySelectorAll('[data-unit-select="recent"]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const u = e.target.value;
        if (!VALID_UNITS.has(u) || u === recState.unit) return;
        recState.unit = u;
        recPrefs.unit = u;
        applyRecent();
      });
    });

    const applyTopTab = (kind) => {
      if (!kind) return;
      activeTab = kind;
      for (const k of ['tracks', 'artists', 'albums']) {
        const panel = document.querySelector(`[data-top-panel="${k}"]`);
        panel.hidden = k !== activeTab;
      }
      const seg = document.querySelector('[data-seg="top"]');
      if (seg) {
        for (const b of seg.querySelectorAll('[role="radio"]')) {
          const hit = b.dataset.topTab === activeTab;
          b.setAttribute('aria-checked', String(hit));
          b.tabIndex = hit ? 0 : -1;
        }
        positionThumb(seg);
      }
      const topSel = document.querySelector('[data-top-select]');
      if (topSel) topSel.value = activeTab;
    };

    wireSegmented(document.querySelector('[data-seg="top"]'), (btn) => applyTopTab(btn.dataset.topTab));
    document.querySelector('[data-top-select]')?.addEventListener('change', (e) => applyTopTab(e.target.value));

    const wireShow50 = () => {
      for (const btn of document.querySelectorAll('[data-toggle-50]')) {
        btn.addEventListener('click', () => {
          const list = btn.closest('[data-ranked-list]');
          const expanded = btn.dataset.expanded === 'true';
          const rows = [...list.querySelectorAll('[data-rank-row]')];
          rows.forEach((r, idx) => { r.hidden = expanded ? idx >= 10 : false; });
          btn.dataset.expanded = String(!expanded);
          btn.textContent = expanded ? `Show ${Math.min(50, rows.length)}` : 'Show 10';
        });
      }
    };
    wireShow50();

    const wireBars = () => {
      const bars = document.querySelector('[data-bars]');
      const readout = document.querySelector('[data-bars-readout]');
      const stepper = document.querySelector('[data-bars-stepper]');
      wireScrub(
        bars,
        readout,
        stepper,
        '[data-bar-idx]',
        (item) => {
          const ms = Number(item.dataset.ms || 0);
          readout.textContent = `${item.dataset.label}   ${formatDhm(ms, ovPrefs.unit, ovPrefs.locale)}`;
          rollTo(counterEl(), ms, { instant: true, unit: ovPrefs.unit });
        },
        () => {
          rollTo(counterEl(), baseMs, { durationMs: 480, unit: ovPrefs.unit });
        },
      );
    };
    wireBars();

    const moreBtn = document.querySelector('[data-more-recent]');
    if (moreBtn) {
      moreBtn.addEventListener('click', () => {
        const all = getRecentRows();
        recentShown = Math.min(all.length, recentShown + 50);
        document.querySelector('[data-recent-list]').innerHTML = recentPlays(all.slice(0, recentShown), recPrefs, NOW);
        if (recentShown >= all.length) moreBtn.hidden = true;
      });
    }

    const npCard = document.getElementById('now-playing');
    const npDock = document.querySelector('[data-np-dock]');
    let cardInView = true;
    const syncDock = () => {
      if (!npDock) return;
      npDock.classList.toggle('is-visible', dashTab !== 'overview' || !cardInView);
    };

    const splitEl = document.querySelector('.split');
    const dashTabWrap = document.querySelector('[data-dash-tabs]');
    const dashBtns = dashTabWrap ? [...dashTabWrap.querySelectorAll('[data-dash-tab]')] : [];
    const setDashTab = (tab) => {
      dashTab = tab;
      sessionStorage.setItem('dhm_dash_tab', tab);
      if (splitEl) splitEl.dataset.dash = tab;
      for (const b of dashBtns) {
        const hit = b.dataset.dashTab === tab;
        b.setAttribute('aria-selected', String(hit));
        b.tabIndex = hit ? 0 : -1;
      }
      syncDock();
    };
    if (dashTabWrap) {
      dashTabWrap.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-dash-tab]');
        if (btn) setDashTab(btn.dataset.dashTab);
      });
      dashTabWrap.addEventListener('keydown', (e) => {
        const cur = dashBtns.indexOf(document.activeElement);
        if (cur === -1) return;
        let next = -1;
        if (e.key === 'ArrowRight') next = (cur + 1) % dashBtns.length;
        else if (e.key === 'ArrowLeft') next = (cur - 1 + dashBtns.length) % dashBtns.length;
        if (next !== -1) {
          e.preventDefault();
          dashBtns[next].focus();
          setDashTab(dashBtns[next].dataset.dashTab);
        }
      });
    }

    if (npCard && npDock && 'IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entries) => {
        cardInView = entries[0].isIntersecting;
        syncDock();
      }, { threshold: 0.1 });
      obs.observe(npCard);
      syncDock();
      npDock.addEventListener('click', () => {
        setDashTab('overview');
        requestAnimationFrame(() => npCard.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      });
    }
  };

  wireHomeInteractive();
  wireSourceSheet();

  if (homeState === 'playing') {
    document.title = `▶ ${npData.trackName} – DHM.fm`;
    setLiveFavicon(true);
    let elapsed = 0;
    setInterval(() => {
      elapsed += 1000;
      const added = Math.min(elapsed, npData.durationMs - npData.progressMs);
      const pos = npData.progressMs + added;
      const cnt = npData.countedMs + added;
      const fill = document.querySelector('[data-np-fill]');
      const dockFill = document.querySelector('[data-np-dock-fill]');
      const posEl = document.querySelector('[data-np-pos]');
      const dockPosEl = document.querySelector('[data-np-dock-pos]');
      const cntEl = document.querySelector('[data-np-counted]');
      const pct = `${((pos / npData.durationMs) * 100).toFixed(2)}%`;
      if (fill) fill.style.width = pct;
      if (dockFill) dockFill.style.width = pct;
      if (posEl) posEl.textContent = formatClock(pos);
      if (dockPosEl) dockPosEl.textContent = formatClock(pos);
      if (cntEl) cntEl.textContent = formatClock(cnt);
    }, 1000);
  } else {
    document.title = 'DHM.fm';
    setLiveFavicon(false);
  }

  renderPrototypeBar(`
    <label>Home state
      <select data-proto-state>
        ${[...VALID_STATES].map((s) => `<option value="${s}"${s === homeState ? ' selected' : ''}>${s}</option>`).join('')}
      </select>
    </label>
    <button type="button" data-proto-roll>Replay roll</button>
  `);
  document.querySelector('[data-proto-state]')?.addEventListener('change', (e) => {
    const url = new URL(location.href);
    url.searchParams.set('state', e.target.value);
    location.href = url.toString();
  });
  document.querySelector('[data-proto-roll]')?.addEventListener('click', () => {
    rollTo(counterEl(), baseMs, { fromZero: true, unit: ov.unit });
  });
}

function renderTrack() {
  const prefs = getPrefs();
  const data = getTrackData(params.get('id'));
  const titleCls = hasCjk(data.trackName) ? 'page-title page-title--cjk' : 'page-title';
  let logShown = 50;

  const body = `<div class="split">
    <div class="rail">
      <h1 class="${titleCls}">${escapeHtml(data.trackName)}</h1>
      <div class="secondary-text"><a href="${artistUrl(data.artistName)}">${escapeHtml(data.artistName)}</a></div>
      <div class="meta-text"><a href="${albumUrl(data.artistName, data.albumName)}">${escapeHtml(data.albumName)}</a></div>
      ${counter(data.summary.ms, { id: 'track-counter', size: 'compact', unit: prefs.unit, srText: formatSrDuration(data.summary.ms, prefs.unit, `all time for ${data.trackName}`) })}
      <div data-source-wrap>${sourceStrip(data.summary.bySource, prefs)}</div>
      ${statsRow([
        { label: 'Streams', value: formatCount(data.summary.streams, prefs) },
        { label: 'Short plays', value: formatCount(data.summary.shortPlays, prefs) },
        { label: 'Length', value: data.trackMs ? formatClock(data.trackMs) : '—' },
      ])}
    </div>
    <div class="content">
      <section class="section" aria-label="Play timeline">
        ${playRug(data.plays, prefs, NOW)}
      </section>
      <section class="section" aria-labelledby="plays-heading">
        <h2 id="plays-heading" class="section-title">Plays</h2>
        <div data-play-log>${playLog(data.plays, prefs, NOW)}</div>
        ${data.plays.length > 50 ? `<button type="button" class="btn-quiet" data-more-log>Show more</button>` : ''}
      </section>
    </div>
  </div>`;

  document.title = `${data.trackName} – DHM.fm`;
  document.getElementById('app').innerHTML = layout({
    title: data.trackName,
    tab: 'listening',
    prefs,
    status: { label: 'live' },
    now: NOW,
    backLink: { label: 'Listening', href: 'index.html' },
    body,
  });

  wireSourceSheet();
  wireUnitSwitch(prefs, (unit) => {
    rollTo(document.getElementById('track-counter'), data.summary.ms, {
      unit,
      durationMs: 480,
      srText: formatSrDuration(data.summary.ms, unit, `all time for ${data.trackName}`),
    });
    document.querySelector('[data-source-wrap]').innerHTML = sourceStrip(data.summary.bySource, prefs);
  });
  const rug = document.querySelector('[data-rug]');
  const rugReadout = document.querySelector('[data-rug-readout]');
  if (rug && rugReadout) {
    const clearTicks = () => {
      for (const tk of rug.querySelectorAll('.rug-tick.is-active')) tk.classList.remove('is-active');
      rugReadout.innerHTML = '&nbsp;';
    };
    rug.addEventListener('click', (e) => {
      const tk = e.target.closest('.rug-tick');
      if (!tk) return;
      for (const x of rug.querySelectorAll('.rug-tick.is-active')) x.classList.remove('is-active');
      tk.classList.add('is-active');
      rugReadout.textContent = tk.dataset.rugLabel || '';
    });
    rug.addEventListener('mouseover', (e) => {
      const tk = e.target.closest('.rug-tick');
      if (tk) rugReadout.textContent = tk.dataset.rugLabel || '';
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('[data-rug]')) clearTicks();
    });
  }

  const moreLog = document.querySelector('[data-more-log]');
  if (moreLog) {
    moreLog.addEventListener('click', () => {
      logShown += 50;
      let total = 0;
      for (const box of document.querySelectorAll('.log-mobile, .log-desktop')) {
        const rows = [...box.querySelectorAll('[data-log-row]')];
        total = Math.max(total, rows.length);
        rows.forEach((r, idx) => {
          if (idx < logShown) r.hidden = false;
        });
      }
      if (logShown >= total) moreLog.hidden = true;
    });
  }
  renderPrototypeBar();
}

function renderArtist() {
  const prefs = getPrefs();
  const data = getArtistData(params.get('name'));
  const titleCls = hasCjk(data.artistName) ? 'page-title page-title--cjk' : 'page-title';

  const body = `<div class="split">
    <div class="rail">
      <h1 class="${titleCls}">${escapeHtml(data.artistName)}</h1>
      <div class="meta-text">Counts plays where ${escapeHtml(data.artistName)} is the main artist</div>
      ${counter(data.summary.ms, { id: 'artist-counter', size: 'compact', unit: prefs.unit, srText: formatSrDuration(data.summary.ms, prefs.unit, `all time for ${data.artistName}`) })}
      <div data-source-wrap>${sourceStrip(data.summary.bySource, prefs)}</div>
      ${statsRow([
        { label: 'Streams', value: formatCount(data.summary.streams, prefs) },
        { label: 'Short plays', value: formatCount(data.summary.shortPlays, prefs) },
        { label: 'First played', value: formatFullDate(data.summary.firstPlayed, prefs) },
        { label: 'Last played', value: formatFullDate(data.summary.lastPlayed, prefs) },
      ])}
    </div>
    <div class="content">
      <div class="top-tiles" data-top-tiles>
        <a href="${trackUrl(data.topSong.key)}" class="card top-tile">
          <span class="meta-text">Top song</span>
          <span class="top-tile-name">${escapeHtml(data.topSong.name)}</span>
          <span class="top-tile-val tnum">${escapeHtml(formatDhm(data.topSong.ms, prefs.unit, prefs.locale))}</span>
        </a>
        <a href="${albumUrl(data.artistName, data.topAlbum.albumName)}" class="card top-tile">
          <span class="meta-text">Top album</span>
          <span class="top-tile-name">${escapeHtml(data.topAlbum.name)}</span>
          <span class="top-tile-val tnum">${escapeHtml(formatDhm(data.topAlbum.ms, prefs.unit, prefs.locale))}</span>
        </a>
      </div>
      <section class="section" aria-labelledby="songs-heading">
        <h2 id="songs-heading" class="section-title">Songs</h2>
        <div data-artist-songs>${rankedList(data.songs, 'tracks', prefs)}</div>
      </section>
      <section class="section" aria-labelledby="albums-heading">
        <h2 id="albums-heading" class="section-title">Albums</h2>
        <div data-artist-albums>${rankedList(data.albums, 'albums', prefs)}</div>
      </section>
    </div>
  </div>`;

  document.title = `${data.artistName} – DHM.fm`;
  document.getElementById('app').innerHTML = layout({
    title: data.artistName,
    tab: 'listening',
    prefs,
    status: { label: 'live' },
    now: NOW,
    backLink: { label: 'Listening', href: 'index.html' },
    body,
  });
  wireSourceSheet();
  wireUnitSwitch(prefs, (unit) => {
    rollTo(document.getElementById('artist-counter'), data.summary.ms, {
      unit,
      durationMs: 480,
      srText: formatSrDuration(data.summary.ms, unit, `all time for ${data.artistName}`),
    });
    document.querySelector('[data-source-wrap]').innerHTML = sourceStrip(data.summary.bySource, prefs);
    const vals = document.querySelectorAll('[data-top-tiles] .top-tile-val');
    if (vals[0]) vals[0].textContent = formatDhm(data.topSong.ms, unit, prefs.locale);
    if (vals[1]) vals[1].textContent = formatDhm(data.topAlbum.ms, unit, prefs.locale);
    document.querySelector('[data-artist-songs]').innerHTML = rankedList(data.songs, 'tracks', prefs);
    document.querySelector('[data-artist-albums]').innerHTML = rankedList(data.albums, 'albums', prefs);
  });
  renderPrototypeBar();
}

function renderAlbum() {
  const prefs = getPrefs();
  const data = getAlbumData(params.get('artist'), params.get('album'));
  const titleCls = hasCjk(data.albumName) ? 'page-title page-title--cjk' : 'page-title';

  const body = `<div class="split">
    <div class="rail">
      <h1 class="${titleCls}">${escapeHtml(data.albumName)}</h1>
      <div class="secondary-text"><a href="${artistUrl(data.artistName)}">${escapeHtml(data.artistName)}</a></div>
      ${counter(data.summary.ms, { id: 'album-counter', size: 'compact', unit: prefs.unit, srText: formatSrDuration(data.summary.ms, prefs.unit, `all time for ${data.albumName}`) })}
      <div data-source-wrap>${sourceStrip(data.summary.bySource, prefs)}</div>
      ${statsRow([
        { label: 'Streams', value: formatCount(data.summary.streams, prefs) },
        { label: 'Short plays', value: formatCount(data.summary.shortPlays, prefs) },
        { label: 'First played', value: formatFullDate(data.summary.firstPlayed, prefs) },
        { label: 'Last played', value: formatFullDate(data.summary.lastPlayed, prefs) },
      ])}
    </div>
    <div class="content">
      <a href="${trackUrl(data.topSong.key)}" class="card top-tile" data-top-tile>
        <span class="meta-text">Top song</span>
        <span class="top-tile-name">${escapeHtml(data.topSong.name)}</span>
        <span class="top-tile-val tnum">${escapeHtml(formatDhm(data.topSong.ms, prefs.unit, prefs.locale))}</span>
      </a>
      <section class="section" aria-labelledby="songs-heading">
        <h2 id="songs-heading" class="section-title">Songs</h2>
        <div data-album-songs>${rankedList(data.songs, 'tracks', prefs)}</div>
      </section>
    </div>
  </div>`;

  document.title = `${data.albumName} – DHM.fm`;
  document.getElementById('app').innerHTML = layout({
    title: data.albumName,
    tab: 'listening',
    prefs,
    status: { label: 'live' },
    now: NOW,
    backLink: { label: 'Listening', href: 'index.html' },
    body,
  });
  wireSourceSheet();
  wireUnitSwitch(prefs, (unit) => {
    rollTo(document.getElementById('album-counter'), data.summary.ms, {
      unit,
      durationMs: 480,
      srText: formatSrDuration(data.summary.ms, unit, `all time for ${data.albumName}`),
    });
    document.querySelector('[data-source-wrap]').innerHTML = sourceStrip(data.summary.bySource, prefs);
    const val = document.querySelector('[data-top-tile] .top-tile-val');
    if (val) val.textContent = formatDhm(data.topSong.ms, unit, prefs.locale);
    document.querySelector('[data-album-songs]').innerHTML = rankedList(data.songs, 'tracks', prefs);
  });
  renderPrototypeBar();
}

function renderAccuracy() {
  const prefs = getPrefs();
  const emptyMode = params.get('empty') === '1';
  const exps = structuredClone(ACCURACY_DATA.experiments);

  const gaps = [...ACCURACY_DATA.days]
    .sort((a, b) => Math.abs(b.exportMs - b.trackedMs) - Math.abs(a.exportMs - a.trackedMs))
    .slice(0, 5)
    .map((d) => {
      const pct = d.exportMs > 0 ? ((d.trackedMs - d.exportMs) / d.exportMs) * 100 : 0;
      const pctCls = pct < 0 ? 'pct-neg' : pct > 0 ? 'pct-pos' : '';
      return `<div class="row-item">
        <div class="row-item-top">
          <span class="row-item-title tnum">${escapeHtml(formatDate(d.start, prefs, NOW))}</span>
          <span class="tnum ${pctCls}">${escapeHtml(formatPct(pct))}</span>
        </div>
        <div class="row-item-metrics tnum">
          <span>Export ${escapeHtml(formatDhm(d.exportMs, prefs.unit, prefs.locale))}</span>
          <span>Tracked ${escapeHtml(formatDhm(d.trackedMs, prefs.unit, prefs.locale))}</span>
        </div>
      </div>`;
    }).join('');

  const renderExps = () => exps.map((ex) => {
    let right = '';
    let metrics = '';
    if (ex.state === 'idle') {
      right = `<button type="button" class="btn btn-secondary" data-exp-start="${ex.key}">Start</button>`;
    } else if (ex.state === 'running') {
      right = `<button type="button" class="btn btn-primary" data-exp-stop="${ex.key}">Stop</button>`;
      metrics = `<div class="meta-text">Started at ${escapeHtml(formatTime(ex.startedAt, prefs))}</div>`;
    } else if (ex.state === 'waiting') {
      right = `<span class="meta-text">Waiting for export</span>`;
      metrics = `<div class="meta-text tnum">${escapeHtml(formatTime(ex.startedAt, prefs))}–${escapeHtml(formatTime(ex.stoppedAt, prefs))}</div>`;
    } else {
      const pctCls = ex.diffPct < 0 ? 'pct-neg' : ex.diffPct > 0 ? 'pct-pos' : '';
      right = `<span class="meta-text tnum">Logged ${escapeHtml(formatDate(ex.startedAt, prefs, NOW))}</span>`;
      metrics = `<div class="row-item-metrics tnum">
        <span>${escapeHtml(formatTime(ex.startedAt, prefs))}–${escapeHtml(formatTime(ex.stoppedAt, prefs))}</span>
        <span>Tracked ${escapeHtml(formatDhm(ex.trackedMs, prefs.unit, prefs.locale))}</span>
        <span>Export ${escapeHtml(formatDhm(ex.exportMs, prefs.unit, prefs.locale))}</span>
        <span class="${pctCls}">${escapeHtml(formatPct(ex.diffPct))}</span>
      </div>`;
    }

    return `<div class="row-item">
      <div class="row-item-top">
        <span class="row-item-title">${escapeHtml(ex.name)}</span>
        ${right}
      </div>
      ${metrics}
      <form class="note-form" data-exp-note="${ex.key}">
        <input class="input" type="text" placeholder="Note" value="${escapeHtml(ex.note)}" aria-label="Note for ${escapeHtml(ex.name)}">
        <button type="submit" class="btn btn-secondary">Save</button>
      </form>
    </div>`;
  }).join('');

  const body = emptyMode
    ? `<div class="page-single content">
        <section class="section">
          <h1 class="page-title">Accuracy</h1>
          <p class="prose">Accuracy needs a Spotify export that overlaps days DHM tracked. Request your Extended streaming history from Spotify, then import it here.</p>
          <div class="actions-row">
            <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener" class="btn-quiet">Open Spotify privacy settings <span class="icon">${ICONS['external-link']}</span></a>
            <a href="data.html" class="btn btn-secondary">Import export</a>
          </div>
        </section>
      </div>`
    : `<div class="page-single content">
        <section class="section">
          <h1 class="page-title">Accuracy</h1>
          <div class="meta-text">Latest export: imported ${escapeHtml(formatFullDate(ACCURACY_DATA.importedAt, prefs))}</div>
          ${driftMeter(ACCURACY_DATA, prefs)}
        </section>
        <section class="section" aria-labelledby="byday-heading">
          <h2 id="byday-heading" class="section-title">By day</h2>
          ${comparisonChart(ACCURACY_DATA.days, prefs, NOW)}
        </section>
        <section class="section" aria-labelledby="gaps-heading">
          <h2 id="gaps-heading" class="section-title">Biggest gaps</h2>
          <div class="row-list">${gaps}</div>
        </section>
        <section class="section" aria-labelledby="exp-heading">
          <h2 id="exp-heading" class="section-title">Experiments</h2>
          <div class="row-list" data-exp-list>${renderExps()}</div>
        </section>
      </div>`;

  document.title = 'Accuracy – DHM.fm';
  document.getElementById('app').innerHTML = layout({
    title: 'Accuracy',
    tab: 'accuracy',
    prefs,
    status: { label: 'live' },
    now: NOW,
    narrow: true,
    body,
  });

  const swingNeedle = () => {
    const needle = document.querySelector('[data-meter-needle]');
    if (!needle) return;
    const target = needle.dataset.targetAngle || '0';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      needle.style.transform = `rotate(${target}deg)`;
      return;
    }
    needle.style.transition = 'none';
    needle.style.transform = 'rotate(-45deg)';
    void needle.getBoundingClientRect();
    requestAnimationFrame(() => {
      needle.style.transition = '';
      needle.style.transform = `rotate(${target}deg)`;
    });
  };
  swingNeedle();

  wireScrub(
    document.querySelector('[data-comp-bars]'),
    document.querySelector('[data-comp-readout]'),
    document.querySelector('[data-comp-stepper]'),
    '[data-comp-idx]',
    () => {},
    () => {},
  );

  const expList = document.querySelector('[data-exp-list]');
  if (expList) {
    const redraw = () => { expList.innerHTML = renderExps(); };
    expList.addEventListener('click', (e) => {
      const startBtn = e.target.closest('[data-exp-start]');
      const stopBtn = e.target.closest('[data-exp-stop]');
      if (startBtn) {
        const item = exps.find((x) => x.key === startBtn.dataset.expStart);
        if (item) { item.state = 'running'; item.startedAt = NOW; redraw(); }
      } else if (stopBtn) {
        const item = exps.find((x) => x.key === stopBtn.dataset.expStop);
        if (item) { item.state = 'waiting'; item.stoppedAt = NOW + 600_000; redraw(); }
      }
    });
    expList.addEventListener('submit', (e) => {
      const form = e.target.closest('[data-exp-note]');
      if (!form) return;
      e.preventDefault();
      const item = exps.find((x) => x.key === form.dataset.expNote);
      if (item) item.note = form.querySelector('input').value.trim();
    });
  }

  renderPrototypeBar(`
    <button type="button" data-proto-empty>${emptyMode ? 'Show populated' : 'Show empty'}</button>
    ${emptyMode ? '' : '<button type="button" data-proto-needle>Replay needle</button>'}
  `);
  document.querySelector('[data-proto-empty]')?.addEventListener('click', () => {
    const url = new URL(location.href);
    if (emptyMode) url.searchParams.delete('empty');
    else url.searchParams.set('empty', '1');
    location.href = url.toString();
  });
  document.querySelector('[data-proto-needle]')?.addEventListener('click', swingNeedle);
}

function renderData() {
  const prefs = getPrefs();
  const prev = DATA_PAGE_SAMPLE.importPreview;

  const historyMobile = DATA_PAGE_SAMPLE.imports.map((imp) => `<div class="log-mobile-row">
    <div class="log-mobile-top"><strong>${escapeHtml(imp.fileNames)}</strong><span class="meta-text tnum">${escapeHtml(formatFullDate(imp.createdAt, prefs))}</span></div>
    <div class="log-mobile-bot secondary-text tnum"><span>${escapeHtml(formatCount(imp.playsAdded, prefs))} added</span><span>${escapeHtml(formatFullDate(imp.rangeStart, prefs))} – ${escapeHtml(formatFullDate(imp.rangeEnd, prefs))}</span><span>${escapeHtml(formatCount(imp.superseded, prefs))} replaced</span></div>
  </div>`).join('');

  const historyDesktop = DATA_PAGE_SAMPLE.imports.map((imp) => `<tr>
    <td>${escapeHtml(imp.fileNames)}</td>
    <td class="tnum">${escapeHtml(formatFullDate(imp.createdAt, prefs))}</td>
    <td class="num tnum">${escapeHtml(formatCount(imp.playsAdded, prefs))}</td>
    <td class="tnum">${escapeHtml(formatFullDate(imp.rangeStart, prefs))} – ${escapeHtml(formatFullDate(imp.rangeEnd, prefs))}</td>
    <td class="num tnum">${escapeHtml(formatCount(imp.superseded, prefs))}</td>
  </tr>`).join('');

  const rlRows = DATA_PAGE_SAMPLE.rateLimits.rows.map((r) => `<tr>
    <td class="tnum">${escapeHtml(formatDate(r.at, prefs, NOW))} ${escapeHtml(formatTime(r.at, prefs))}</td>
    <td>${escapeHtml(r.endpoint)}</td>
    <td>${r.reason === 'QUOTA_EXCEEDED' ? 'Quota' : 'Rate limit'}</td>
    <td class="num tnum">${r.retryAfterS} s</td>
  </tr>`).join('');

  const body = `<div class="page-single content">
    <h1 class="page-title">Data</h1>

    <section class="section" aria-labelledby="import-heading">
      <h2 id="import-heading" class="section-title">Import</h2>
      <div data-import-flow>
        <div class="drop-zone" role="button" tabindex="0" data-drop-zone>
          <span class="icon">${ICONS.upload}</span>
          <div class="drop-title">Drop your Spotify export here</div>
          <div class="secondary-text">The .zip, or Streaming_History_Audio_*.json files</div>
          <span class="btn btn-secondary">Choose files</span>
          <input type="file" hidden multiple accept=".zip,.json" data-file-input>
          <div class="zone-banner" hidden data-zone-error></div>
        </div>
      </div>

      <div class="log-mobile">${historyMobile}</div>
      <table class="data-table log-desktop">
        <thead><tr><th>File</th><th>Imported</th><th class="num">Plays added</th><th>Range covered</th><th class="num">Replaced</th></tr></thead>
        <tbody>${historyDesktop}</tbody>
      </table>
    </section>

    <section id="tracker" class="section" aria-labelledby="tracker-heading">
      <h2 id="tracker-heading" class="section-title">Tracker</h2>
      <p class="prose">Checking Spotify every 5 s while you play, every 30 s when idle. Last check 2 s ago.</p>
    </section>

    <section class="section" aria-labelledby="spotify-heading">
      <h2 id="spotify-heading" class="section-title">Spotify</h2>
      <div class="kv-list">
        <div class="kv-row">
          <span class="secondary-text">Connected</span>
          <a href="connect.html" class="btn btn-secondary">Reconnect</a>
        </div>
        <div class="mono-box">${escapeHtml(REDIRECT_URI)}</div>
      </div>
    </section>

    <section class="section" aria-labelledby="rl-heading">
      <h2 id="rl-heading" class="section-title">Rate limits</h2>
      <p class="prose">${DATA_PAGE_SAMPLE.rateLimits.count7d} rate limits in the last 7 days, longest wait ${DATA_PAGE_SAMPLE.rateLimits.longestWaitS} s</p>
      <table class="data-table">
        <thead><tr><th>Time</th><th>Endpoint</th><th>Reason</th><th class="num">Wait</th></tr></thead>
        <tbody>${rlRows}</tbody>
      </table>
    </section>

    <section class="section" aria-labelledby="display-heading">
      <h2 id="display-heading" class="section-title">Display</h2>
      <div class="display-mobile mobile-only">
        <label class="display-field">
          <span class="meta-text">Theme</span>
          <select class="select" data-select-theme>
            ${['system', 'dark', 'light'].map((t) => `<option value="${t}"${prefs.theme === t ? ' selected' : ''}>${t[0].toUpperCase() + t.slice(1)}</option>`).join('')}
          </select>
        </label>
        <label class="display-field">
          <span class="meta-text">Clock</span>
          <select class="select" data-select-clock>
            ${[['locale', 'Locale'], ['24', '24-hour'], ['12', '12-hour']].map(([c, lbl]) => `<option value="${c}"${prefs.clock === c ? ' selected' : ''}>${lbl}</option>`).join('')}
          </select>
        </label>
        <label class="display-field">
          <span class="meta-text">Units</span>
          <select class="select" data-select-unit>
            ${[['dhm', 'd h m'], ['hm', 'h m'], ['m', 'm']].map(([u, lbl]) => `<option value="${u}"${prefs.unit === u ? ' selected' : ''}>${lbl}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="kv-list display-desktop desktop-only">
        <div class="kv-row">
          <span>Theme</span>
          <div class="radio-group" role="radiogroup" aria-label="Theme">
            ${['system', 'dark', 'light'].map((t) => `<button type="button" class="btn ${prefs.theme === t ? 'btn-primary' : 'btn-secondary'}" data-set-theme="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}
          </div>
        </div>
        <div class="kv-row">
          <span>Clock</span>
          <div class="radio-group" role="radiogroup" aria-label="Clock">
            ${[['locale', 'Locale'], ['24', '24-hour'], ['12', '12-hour']].map(([c, lbl]) => `<button type="button" class="btn ${prefs.clock === c ? 'btn-primary' : 'btn-secondary'}" data-set-clock="${c}">${lbl}</button>`).join('')}
          </div>
        </div>
        <div class="kv-row">
          <span>Units</span>
          <div class="radio-group" role="radiogroup" aria-label="Units">
            ${[['dhm', 'd h m'], ['hm', 'h m'], ['m', 'm']].map(([u, lbl]) => `<button type="button" class="btn ${prefs.unit === u ? 'btn-primary' : 'btn-secondary'}" data-set-unit="${u}">${lbl}</button>`).join('')}
          </div>
        </div>
      </div>
    </section>
  </div>`;

  document.title = 'Data – DHM.fm';
  document.getElementById('app').innerHTML = layout({
    title: 'Data',
    tab: 'data',
    prefs,
    status: { label: 'live' },
    now: NOW,
    narrow: true,
    body,
  });

  const flow = document.querySelector('[data-import-flow]');
  const showError = (msg) => {
    resetToDrop();
    const err = flow.querySelector('[data-zone-error]');
    err.textContent = msg;
    err.hidden = false;
  };

  const resetToDrop = () => {
    flow.innerHTML = `<div class="drop-zone" role="button" tabindex="0" data-drop-zone>
      <span class="icon">${ICONS.upload}</span>
      <div class="drop-title">Drop your Spotify export here</div>
      <div class="secondary-text">The .zip, or Streaming_History_Audio_*.json files</div>
      <span class="btn btn-secondary">Choose files</span>
      <input type="file" hidden multiple accept=".zip,.json" data-file-input>
      <div class="zone-banner" hidden data-zone-error></div>
    </div>`;
    wireDropZone();
  };

  const startFakeImport = (fileName = 'Streaming_History_Audio_2019-2026.json') => {
    flow.innerHTML = `<div class="card" style="display:flex;flex-direction:column;gap:12px;">
      <div class="drop-title">Reading ${escapeHtml(fileName)}</div>
      <div class="secondary-text tnum" data-read-count>0 plays found</div>
      <div class="progress-track"><div class="progress-fill" data-read-fill></div></div>
    </div>`;

    let step = 0;
    const steps = 10;
    const timer = setInterval(() => {
      step++;
      const countEl = flow.querySelector('[data-read-count]');
      const fillEl = flow.querySelector('[data-read-fill]');
      if (!countEl || !fillEl) { clearInterval(timer); return; }
      const n = Math.round((prev.found * step) / steps);
      countEl.textContent = `${formatCount(n, prefs)} plays found`;
      fillEl.style.transform = `scaleX(${step / steps})`;
      if (step >= steps) {
        clearInterval(timer);
        showPreview();
      }
    }, 100);
  };

  const showPreview = () => {
    flow.innerHTML = `<div class="card" style="display:flex;flex-direction:column;gap:10px;">
      <div class="tnum">${formatCount(prev.found, prefs)} plays found, ${escapeHtml(formatFullDate(prev.rangeStart, prefs))} to ${escapeHtml(formatFullDate(prev.rangeEnd, prefs))}</div>
      <div class="secondary-text tnum">${formatCount(prev.newPlays, prefs)} new, ${formatCount(prev.alreadyImported, prefs)} already imported</div>
      <div class="secondary-text tnum">Replaces ${formatCount(prev.replacesLive, prefs)} live and ${formatCount(prev.replacesEstimated, prefs)} estimated plays in that range</div>
      <div class="actions-row" style="margin-top:6px;">
        <button type="button" class="btn btn-danger" data-confirm-import>Import ${formatCount(prev.newPlays, prefs)} plays</button>
        <button type="button" class="btn-quiet" data-cancel-import>Cancel</button>
      </div>
    </div>`;
    flow.querySelector('[data-confirm-import]').addEventListener('click', showDone);
    flow.querySelector('[data-cancel-import]').addEventListener('click', resetToDrop);
  };

  const showDone = () => {
    flow.innerHTML = `<div class="card" style="display:flex;flex-direction:column;gap:12px;">
      <div class="drop-title tnum">Imported ${formatCount(prev.newPlays, prefs)} plays</div>
      ${counter(prev.allTimeBeforeMs, { id: 'import-done-counter', size: 'compact', unit: prefs.unit, showUnitSwitch: false, caption: 'All time', srText: formatSrDuration(prev.allTimeAfterMs, prefs.unit, 'all time') })}
      <div><a href="accuracy.html" class="btn-quiet">See accuracy</a></div>
    </div>`;
    const el = document.getElementById('import-done-counter');
    requestAnimationFrame(() => rollTo(el, prev.allTimeAfterMs, { unit: prefs.unit, durationMs: 720 }));
  };

  const handleFiles = (files) => {
    if (!files || !files.length) return;
    const names = [...files].map((f) => f.name);
    if (names.some((n) => /StreamingHistory(_music_)?\d+\.json$/i.test(n) || /(Userdata|Identity|Payments)\.json$/i.test(n))) {
      showError('This is the Account data package. DHM.fm needs Extended streaming history, the files named Streaming_History_Audio_….json.');
      return;
    }
    if (names.every((n) => /Streaming_History_Video_/i.test(n))) {
      showError('No music plays in these files. DHM.fm imports music only for now.');
      return;
    }
    if (!names.some((n) => /\.(zip|json)$/i.test(n))) {
      showError(`Couldn't read ${names[0]} as a Spotify export. Pick the .zip Spotify emailed you, or the JSON files inside it.`);
      return;
    }
    startFakeImport(names[0]);
  };

  const wireDropZone = () => {
    const zone = flow.querySelector('[data-drop-zone]');
    const input = flow.querySelector('[data-file-input]');
    if (!zone || !input) return;
    zone.addEventListener('click', () => input.click());
    zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    input.addEventListener('change', () => handleFiles(input.files));
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-dragover'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('is-dragover');
      handleFiles(e.dataTransfer?.files);
    });
  };
  wireDropZone();

  document.querySelectorAll('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      localStorage.setItem('dhm_theme', btn.dataset.setTheme);
      applyTheme(btn.dataset.setTheme);
      location.reload();
    });
  });

  document.querySelectorAll('[data-set-clock]').forEach((btn) => {
    btn.addEventListener('click', () => {
      localStorage.setItem('dhm_clock', btn.dataset.setClock);
      location.reload();
    });
  });

  const saveGlobalUnit = (u) => {
    localStorage.setItem('dhm_unit', u);
    localStorage.setItem('dhm_overview_unit', u);
    localStorage.setItem('dhm_top_unit', u);
    localStorage.setItem('dhm_recent_unit', u);
  };

  document.querySelectorAll('[data-set-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      saveGlobalUnit(btn.dataset.setUnit);
      location.reload();
    });
  });

  document.querySelector('[data-select-theme]')?.addEventListener('change', (e) => {
    localStorage.setItem('dhm_theme', e.target.value);
    applyTheme(e.target.value);
    location.reload();
  });
  document.querySelector('[data-select-clock]')?.addEventListener('change', (e) => {
    localStorage.setItem('dhm_clock', e.target.value);
    location.reload();
  });
  document.querySelector('[data-select-unit]')?.addEventListener('change', (e) => {
    saveGlobalUnit(e.target.value);
    location.reload();
  });

  renderPrototypeBar(`
    <button type="button" data-proto-import>Simulate import</button>
    <button type="button" data-proto-rej-acct>Reject: Account data</button>
    <button type="button" data-proto-rej-vid>Reject: Video only</button>
    <button type="button" data-proto-rej-bad>Reject: Unreadable</button>
  `);
  document.querySelector('[data-proto-import]')?.addEventListener('click', () => startFakeImport());
  document.querySelector('[data-proto-rej-acct]')?.addEventListener('click', () => {
    showError('This is the Account data package. DHM.fm needs Extended streaming history, the files named Streaming_History_Audio_….json.');
  });
  document.querySelector('[data-proto-rej-vid]')?.addEventListener('click', () => {
    showError('No music plays in these files. DHM.fm imports music only for now.');
  });
  document.querySelector('[data-proto-rej-bad]')?.addEventListener('click', () => {
    showError("Couldn't read report.zip as a Spotify export. Pick the .zip Spotify emailed you, or the JSON files inside it.");
  });
}

function renderConnect() {
  document.title = 'Connect Spotify – DHM.fm';
  document.getElementById('app').innerHTML = `<div class="shell">
    <header class="topbar">
      <div class="topbar-inner">
        <a href="index.html" class="brand">DHM.fm</a>
      </div>
    </header>
    <main class="connect-wrap">
      <h1 class="page-title">Connect Spotify to start counting</h1>
      <p class="prose">DHM.fm reads what you play through your own Spotify app. Your listening data stays on this server.</p>
      <a href="index.html" class="btn btn-primary">Connect Spotify</a>
      <p class="meta-text">Redirect URI in use: ${escapeHtml(REDIRECT_URI)}</p>
    </main>
  </div>`;
  renderPrototypeBar();
}

applyTheme(getPrefs().theme);

const page = document.body.dataset.page;
if (page === 'home') renderHome();
else if (page === 'track') renderTrack();
else if (page === 'artist') renderArtist();
else if (page === 'album') renderAlbum();
else if (page === 'accuracy') renderAccuracy();
else if (page === 'data') renderData();
else if (page === 'connect') renderConnect();
