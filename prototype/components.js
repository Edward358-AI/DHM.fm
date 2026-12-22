import { drumDigits } from '../public/js/counter.js';

export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDhm(ms, unit = 'dhm', locale = 'en-US') {
  if (ms <= 0) return '0m';
  if (ms < 60_000) return '<1m';
  const totalMin = Math.floor(ms / 60_000);
  const fmt = (n) => new Intl.NumberFormat(locale || 'en-US').format(n);
  if (unit === 'm') return `${fmt(totalMin)}m`;
  if (unit === 'hm') {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? `${fmt(h)}h ${m}m` : `${m}m`;
  }
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${fmt(d)}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function formatSrDuration(ms, unit = 'dhm', suffix = '') {
  const totalMin = Math.floor(Math.max(0, ms) / 60_000);
  let text;
  if (unit === 'm') {
    text = `${totalMin} ${totalMin === 1 ? 'minute' : 'minutes'}`;
  } else if (unit === 'hm') {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    text = h > 0 ? `${h} ${h === 1 ? 'hour' : 'hours'}, ${m} ${m === 1 ? 'minute' : 'minutes'}` : `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  } else {
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    text = `${d} ${d === 1 ? 'day' : 'days'}, ${h} ${h === 1 ? 'hour' : 'hours'}, ${m} ${m === 1 ? 'minute' : 'minutes'}`;
  }
  return suffix ? `${text} ${suffix}` : text;
}

export function formatClock(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatPct(pct) {
  if (pct === null || Number.isNaN(pct)) return '—';
  const rounded = Math.round(pct * 10) / 10;
  if (Object.is(rounded, -0) || rounded === 0) return '0.0%';
  const abs = Math.abs(rounded).toFixed(1);
  return rounded < 0 ? `\u2212${abs}%` : `+${abs}%`;
}

export function formatCount(n, prefs) {
  return new Intl.NumberFormat(prefs.locale || 'en-US').format(n);
}

export function formatTime(ts, prefs) {
  const opts = { hour: '2-digit', minute: '2-digit' };
  if (prefs.clock === '24') opts.hour12 = false;
  else if (prefs.clock === '12') opts.hour12 = true;
  return new Intl.DateTimeFormat(prefs.locale || 'en-US', opts).format(ts);
}

export function formatDate(ts, prefs, now) {
  const d = new Date(ts);
  const n = new Date(now);
  const sameYear = d.getFullYear() === n.getFullYear();
  return new Intl.DateTimeFormat(prefs.locale || 'en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(d);
}

export function formatFullDate(ts, prefs) {
  return new Intl.DateTimeFormat(prefs.locale || 'en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(ts);
}

export function dayHeading(ts, prefs, now) {
  const d = new Date(ts);
  const n = new Date(now);
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOfDay(n) - startOfDay(d)) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  const sameYear = d.getFullYear() === n.getFullYear();
  return new Intl.DateTimeFormat(prefs.locale || 'en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(d);
}

export function needleAngle(pct) {
  const clamped = Math.max(-10, Math.min(10, pct));
  return (clamped / 10) * 45;
}

export function trackUrl(id) {
  return `track.html?id=${encodeURIComponent(id)}`;
}

export function artistUrl(name) {
  return `artist.html?name=${encodeURIComponent(name)}`;
}

export function albumUrl(artist, album) {
  return `album.html?artist=${encodeURIComponent(artist)}&album=${encodeURIComponent(album)}`;
}

export function hasCjk(s) {
  return /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(s);
}

// Inline Lucide icons (ISC License — https://lucide.dev)
const SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
export const ICONS = {
  'audio-lines': `<svg ${SVG_ATTRS}><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>`,
  gauge: `<svg ${SVG_ATTRS}><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>`,
  database: `<svg ${SVG_ATTRS}><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>`,
  upload: `<svg ${SVG_ATTRS}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
  'external-link': `<svg ${SVG_ATTRS}><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  pause: `<svg ${SVG_ATTRS}><rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/></svg>`,
  'alert-circle': `<svg ${SVG_ATTRS}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  'wifi-off': `<svg ${SVG_ATTRS}><path d="M12 20h.01"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/><path d="M5 12.859a10 10 0 0 1 5.17-2.69"/><path d="M19 12.859a10 10 0 0 0-2.007-1.523"/><path d="M2 8.82a15 15 0 0 1 4.177-2.643"/><path d="M22 8.82a15 15 0 0 0-11.288-3.764"/><path d="m2 2 20 20"/></svg>`,
  'chevron-left': `<svg ${SVG_ATTRS}><path d="m15 18-6-6 6-6"/></svg>`,
};

function renderDrum(digit, unlit, sep = false) {
  let cells = '';
  for (let i = 0; i <= 9; i++) cells += `<span class="drum-digit">${i}</span>`;
  return `<span class="drum${unlit ? ' drum--unlit' : ''}${sep ? ' drum--sep' : ''}" data-digit="${digit}"><span class="drum-strip" style="transform:translateY(-${Number(digit) * 10}%)">${cells}</span></span>`;
}

const UNIT_OPTIONS = [
  { key: 'dhm', label: 'd h m' },
  { key: 'hm', label: 'h m' },
  { key: 'm', label: 'm' },
];

export function unitSwitch(current = 'dhm', extraCls = '') {
  const buttons = UNIT_OPTIONS.map((u) => {
    const active = u.key === current;
    return `<button type="button" class="unit-switch-btn" role="radio" aria-checked="${active}" data-unit="${u.key}" tabindex="${active ? '0' : '-1'}">${u.label}</button>`;
  }).join('');
  return `<div class="unit-switch${extraCls ? ` ${extraCls}` : ''}" role="radiogroup" aria-label="Counter units" data-unit-switch>${buttons}</div>`;
}

export function unitSelect(current = 'dhm', section = 'overview', cls = 'select') {
  const opts = UNIT_OPTIONS.map((u) => `<option value="${u.key}"${u.key === current ? ' selected' : ''}>${u.label}</option>`).join('');
  return `<select class="${escapeHtml(cls)}" aria-label="Counter units" data-unit-select="${escapeHtml(section)}">${opts}</select>`;
}

export function counter(ms, o) {
  const unit = o.unit || 'dhm';
  const d = drumDigits(ms, unit);
  const all = (d.days ?? '') + (d.hours ?? '') + d.minutes;
  const firstNonZero = all.search(/[1-9]/);
  const litStart = firstNonZero === -1 ? all.length - 1 : firstNonZero;
  const is4d = all.length >= 8;
  const sizeCls = o.size === 'compact' ? 'counter--compact' : 'counter--full';
  const idAttr = o.id ? ` id="${escapeHtml(o.id)}"` : '';
  const showSwitch = o.showUnitSwitch !== false;

  const groupHtml = (str, offset, unitChar, hidden, thousandsSep) => {
    let drums = '';
    for (let i = 0; i < str.length; i++) {
      const fromRight = str.length - 1 - i;
      const sep = thousandsSep && fromRight > 0 && fromRight % 3 === 0;
      drums += renderDrum(str[i], !hidden && offset + i < litStart, sep);
    }
    const name = unitChar === 'd' ? 'days' : unitChar === 'h' ? 'hours' : 'minutes';
    return `<span class="counter-group" data-counter-group="${name}"${hidden ? ' hidden' : ''}>${drums}<span class="counter-unit">${unitChar}</span></span>`;
  };

  let offset = 0;
  const dayStr = d.days ?? '000';
  const dayHtml = groupHtml(dayStr, offset, 'd', d.days === null, false);
  if (d.days !== null) offset += d.days.length;

  const hourStr = d.hours ?? '00';
  const hourHtml = groupHtml(hourStr, offset, 'h', d.hours === null, false);
  if (d.hours !== null) offset += d.hours.length;

  const minHtml = groupHtml(d.minutes, offset, 'm', false, unit === 'm');

  const footHtml = (o.caption || showSwitch)
    ? `<div class="counter-foot">${o.caption ? `<div class="counter-caption">${escapeHtml(o.caption)}</div>` : '<span></span>'}${showSwitch ? unitSwitch(unit, o.hideMobileUnitSwitch ? 'desktop-only-inline' : '') : ''}</div>`
    : '';

  return `<div${idAttr} class="counter ${sizeCls}${is4d ? ' counter--4d' : ''}" data-ms="${Math.max(0, Math.floor(ms))}" data-unit="${escapeHtml(unit)}">
    <span class="sr-only">${escapeHtml(o.srText)}</span>
    <div class="counter-housing" aria-hidden="true">
      ${dayHtml}
      ${hourHtml}
      ${minHtml}
    </div>
    ${footHtml}
    ${o.meta ? `<div class="counter-meta tnum">${escapeHtml(o.meta)}</div>` : ''}
  </div>`;
}

export function sourceMinutes(s) {
  const keys = ['import', 'live', 'estimated'];
  const raw = keys.map((k) => Math.max(0, Number(s[k]) || 0));
  const totalMin = Math.floor((raw[0] + raw[1] + raw[2]) / 60_000);
  const items = keys.map((k, i) => {
    const exact = raw[i] / 60_000;
    const base = Math.floor(exact);
    return { k, raw: raw[i], base, rem: exact - base };
  });
  let leftover = totalMin - items.reduce((sum, x) => sum + x.base, 0);
  if (leftover > 0) {
    const ranked = items
      .filter((x) => x.raw > 0)
      .sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < leftover && i < ranked.length; i++) {
      ranked[i].base += 1;
    }
  }
  return {
    import: items[0].base,
    live: items[1].base,
    estimated: items[2].base,
  };
}

export function sourceStrip(s, prefs = { unit: 'dhm', locale: 'en-US' }) {
  const total = s.import + s.live + s.estimated;
  const pct = (v) => (total > 0 ? ((v / total) * 100).toFixed(3) : '0');
  const mins = sourceMinutes(s);
  const fmtMin = (m) => (m === 0 ? '0m' : formatDhm(m * 60_000, prefs.unit, prefs.locale));
  const estLabel = mins.estimated > 0 ? `≈${fmtMin(mins.estimated)}` : '0m';

  return `<div class="source-strip-wrap">
    <button type="button" class="source-strip-btn" data-open-source-sheet aria-label="About listening sources">
      <div class="source-strip" aria-hidden="true">
        <span class="source-seg--import" style="width:${pct(s.import)}%"></span>
        <span class="source-seg--live" style="width:${pct(s.live)}%"></span>
        <span class="source-seg--estimated" style="width:${pct(s.estimated)}%"></span>
      </div>
    </button>
    <div class="source-legend">
      <span class="source-legend-item"><span class="source-swatch source-seg--import" aria-hidden="true"></span><span class="source-label">Import</span> <span class="source-val">${escapeHtml(fmtMin(mins.import))}</span></span>
      <span class="source-legend-item"><span class="source-swatch source-seg--live" aria-hidden="true"></span><span class="source-label">Live</span> <span class="source-val">${escapeHtml(fmtMin(mins.live))}</span></span>
      <span class="source-legend-item"><span class="source-swatch source-seg--estimated" aria-hidden="true"></span><span class="source-label">Estimated</span> <span class="source-val">${escapeHtml(estLabel)}</span></span>
    </div>
  </div>`;
}

const RANGE_META = [
  { key: 'today', label: 'Today', short: 'Today', caption: 'Today' },
  { key: '7d', label: '7 days', short: '7d', caption: 'Last 7 days' },
  { key: '30d', label: '30 days', short: '30d', caption: 'Last 30 days' },
  { key: '12m', label: '12 months', short: '12m', caption: 'Last 12 months' },
  { key: 'all', label: 'All time', short: 'All', caption: 'All time' },
  { key: 'custom', label: 'Custom', short: 'Custom', caption: 'Custom range' },
];

export function rangeCaption(range) {
  return (RANGE_META.find((r) => r.key === range) || RANGE_META[2]).caption;
}

export function formatRangeDates(fromIso, toIso, prefs) {
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const a = parse(fromIso);
  const b = parse(toIso);
  if (a === null || b === null) return 'Custom range';
  const locale = prefs.locale || 'en-US';
  const da = new Date(a);
  const db = new Date(b);
  const sameYear = da.getUTCFullYear() === db.getUTCFullYear();
  const fmtNoYr = (t) => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(t);
  const fmtWithYr = (t) => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(t);
  if (a === b) return fmtWithYr(a);
  return sameYear ? `${fmtNoYr(a)} – ${fmtWithYr(b)}` : `${fmtWithYr(a)} – ${fmtWithYr(b)}`;
}

export function customRangeBar(fromIso, toIso, hidden = true, section = 'overview') {
  const s = escapeHtml(section);
  return `<div class="custom-range" data-custom-range="${s}"${hidden ? ' hidden' : ''}>
    <label class="custom-field">
      <span class="meta-text">From</span>
      <input type="date" class="input input--date" value="${escapeHtml(fromIso)}" min="2021-03-03" max="2026-12-21" data-custom-from="${s}">
    </label>
    <label class="custom-field">
      <span class="meta-text">To</span>
      <input type="date" class="input input--date" value="${escapeHtml(toIso)}" min="2021-03-03" max="2026-12-21" data-custom-to="${s}">
    </label>
    <div class="custom-range-err" data-custom-err="${s}" hidden></div>
  </div>`;
}

export function rangeSwitch(current) {
  const buttons = RANGE_META.map((r) => {
    const active = r.key === current;
    return `<button type="button" class="seg-btn" role="radio" aria-checked="${active}" data-range="${r.key}" tabindex="${active ? '0' : '-1'}"><span class="seg-label-full">${r.label}</span><span class="seg-label-short">${r.short}</span></button>`;
  }).join('');
  return `<div class="seg seg--full seg--range" role="radiogroup" aria-label="Time range" data-seg="range">
    <span class="seg-thumb" aria-hidden="true"></span>
    ${buttons}
  </div>`;
}

export function rangeSelect(current, section = 'overview', cls = 'select') {
  const opts = RANGE_META.map((r) => {
    const text = r.key === 'custom' ? 'Custom…' : r.caption;
    return `<option value="${r.key}"${r.key === current ? ' selected' : ''}>${text}</option>`;
  }).join('');
  return `<select class="${escapeHtml(cls)}" aria-label="Time range" data-range-select="${escapeHtml(section)}">${opts}</select>`;
}

export function topCategorySelect(current = 'tracks') {
  const opts = [['tracks', 'Tracks'], ['artists', 'Artists'], ['albums', 'Albums']]
    .map(([k, lbl]) => `<option value="${k}"${k === current ? ' selected' : ''}>${lbl}</option>`).join('');
  return `<select class="select" aria-label="Top category" data-top-select>${opts}</select>`;
}

export function dashTabs(active = 'overview') {
  const tabs = [['overview', 'Overview'], ['top', 'Top'], ['recent', 'Recent']].map(([k, lbl]) => {
    const sel = k === active;
    return `<button type="button" class="dash-tab" role="tab" aria-selected="${sel}" data-dash-tab="${k}" tabindex="${sel ? '0' : '-1'}">${lbl}</button>`;
  }).join('');
  return `<div class="dash-tabs mobile-only" role="tablist" aria-label="Dashboard sections" data-dash-tabs>${tabs}</div>`;
}

function barLabel(bucket, range, prefs, now, bucketMode) {
  const locale = prefs.locale || 'en-US';
  if (range === 'today' || (range === 'custom' && bucketMode === 'hour')) {
    return formatTime(bucket.start, prefs);
  }
  if (range === '7d' || range === '30d') {
    return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(bucket.start);
  }
  if (range === 'custom' && bucketMode === 'day') {
    return new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(bucket.start);
  }
  if (range === '12m' || (range === 'custom' && bucketMode === 'month')) {
    return new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(bucket.start);
  }
  return String(new Date(bucket.start).getUTCFullYear());
}

function chartReadoutBar(readoutAttr, stepperAttr) {
  return `<div class="chart-readout-row">
    <div class="bars-readout tnum" ${readoutAttr} aria-live="off">&nbsp;</div>
    <div class="chart-step-btns" ${stepperAttr} hidden>
      <button type="button" class="chart-step-btn" data-step="-1" aria-label="Previous bar">‹</button>
      <button type="button" class="chart-step-btn" data-step="1" aria-label="Next bar">›</button>
      <button type="button" class="chart-step-btn" data-step="0" aria-label="Clear selection">×</button>
    </div>
  </div>`;
}

export function dayBars(b, range, prefs, now, bucketMode = null) {
  const maxMs = Math.max(1, ...b.map((x) => x.ms));
  const barsHtml = b.map((bucket, idx) => {
    const isCurrent = range !== 'custom' && idx === b.length - 1;
    const h = bucket.ms > 0 ? Math.max(6, Math.round((bucket.ms / maxMs) * 100)) : 2;
    const lbl = barLabel(bucket, range, prefs, now, bucketMode);
    return `<div class="bar${isCurrent ? ' bar--current' : ''}" data-bar-idx="${idx}" data-ms="${bucket.ms}" data-label="${escapeHtml(lbl)}">
      <div class="bar-fill" style="height:${h}%;transform:scaleY(1)"></div>
    </div>`;
  }).join('');

  const fmtUtcShort = (t) => new Intl.DateTimeFormat(prefs.locale || 'en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(t);
  const fmtUtcMon = (t) => new Intl.DateTimeFormat(prefs.locale || 'en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(t);
  let startLabel = '';
  let endLabel = '';
  if (b.length) {
    if (range === 'custom') {
      if (bucketMode === 'hour') {
        startLabel = formatTime(b[0].start, prefs);
        endLabel = formatTime(b[b.length - 1].start, prefs);
      } else if (bucketMode === 'month') {
        startLabel = fmtUtcMon(b[0].start);
        endLabel = fmtUtcMon(b[b.length - 1].start);
      } else {
        startLabel = fmtUtcShort(b[0].start);
        endLabel = fmtUtcShort(b[b.length - 1].start);
      }
    } else {
      startLabel = range === 'today' ? formatTime(b[0].start, prefs) : range === 'all' ? String(new Date(b[0].start).getUTCFullYear()) : formatDate(b[0].start, prefs, now);
      endLabel = range === 'today' ? 'Now' : range === '12m' ? 'This month' : range === 'all' ? String(new Date(now).getUTCFullYear()) : 'Today';
    }
  }

  const srRows = b.map((bucket) => `<tr><td>${escapeHtml(barLabel(bucket, range, prefs, now, bucketMode))}</td><td>${escapeHtml(formatDhm(bucket.ms, prefs.unit, prefs.locale))}</td></tr>`).join('');

  return `<div class="bars-wrap">
    ${chartReadoutBar('data-bars-readout', 'data-bars-stepper')}
    <div class="bars" tabindex="0" role="slider" aria-label="Listening by period" aria-valuemin="0" aria-valuemax="${Math.max(0, b.length - 1)}" aria-valuenow="${Math.max(0, b.length - 1)}" data-bars>
      ${barsHtml}
    </div>
    <div class="bars-ends tnum"><span>${escapeHtml(startLabel)}</span><span>${escapeHtml(endLabel)}</span></div>
    <div class="sr-only"><table><caption>Listening over time</caption><tbody>${srRows}</tbody></table></div>
  </div>`;
}

export function nowPlaying(status, latest, prefs, now) {
  let stateHtml = '';
  let showTrack = false;
  if (status.state === 'playing') {
    stateHtml = `<span class="dot dot--amber" aria-hidden="true"></span><span>Playing</span>`;
    showTrack = true;
  } else if (status.state === 'paused') {
    stateHtml = `<span class="icon">${ICONS.pause}</span><span>Paused at ${escapeHtml(formatClock(status.progressMs))}</span>`;
    showTrack = true;
  } else if (status.state === 'rate-limited') {
    stateHtml = `<span class="icon">${ICONS['alert-circle']}</span><span>Waiting for Spotify until ${escapeHtml(formatTime(status.retryAt, prefs))}</span>`;
  } else if (status.state === 'stopped') {
    stateHtml = `<span class="icon">${ICONS['alert-circle']}</span><span>Tracker stopped at ${escapeHtml(formatTime(status.stoppedAt, prefs))}. Check the server</span>`;
  } else if (status.state === 'disconnected') {
    stateHtml = `<span class="icon">${ICONS['alert-circle']}</span><span>Spotify disconnected</span>`;
  } else {
    const endTs = latest ? latest.endedAt : status.lastEndAt;
    stateHtml = `<span class="dot" aria-hidden="true"></span><span>Nothing playing. Last play ended at ${escapeHtml(formatTime(endTs, prefs))}</span>`;
  }

  if (!showTrack) {
    return `<section id="now-playing" class="card now-playing" aria-labelledby="np-heading">
      <h2 id="np-heading" class="sr-only">Now playing</h2>
      <div class="np-state">${stateHtml}</div>
    </section>`;
  }

  const pct = Math.min(100, Math.max(0, (status.progressMs / Math.max(1, status.durationMs)) * 100));
  return `<section id="now-playing" class="card now-playing" aria-labelledby="np-heading">
    <h2 id="np-heading" class="sr-only">Now playing</h2>
    <div class="np-state">${stateHtml}</div>
    <div class="np-title" aria-live="polite"><a href="${trackUrl(status.trackId)}">${escapeHtml(status.trackName)}</a></div>
    <div class="np-meta-row">
      <div class="np-sub"><a href="${artistUrl(status.artistName)}">${escapeHtml(status.artistName)}</a></div>
      <span class="np-meta-sep" aria-hidden="true">·</span>
      <div class="np-album"><a href="${albumUrl(status.artistName, status.albumName)}">${escapeHtml(status.albumName)}</a></div>
    </div>
    <div class="np-progress"><div class="np-progress-fill" data-np-fill style="width:${pct.toFixed(2)}%"></div></div>
    <div class="np-times tnum"><span data-np-pos>${escapeHtml(formatClock(status.progressMs))}</span><span>${escapeHtml(formatClock(status.durationMs))}</span></div>
    <div class="np-counted tnum">Counted <span data-np-counted>${escapeHtml(formatClock(status.countedMs))}</span> of this play</div>
  </section>`;
}

export function rankedList(rows, kind, prefs = { locale: 'en-US', unit: 'dhm' }) {
  if (!rows.length) {
    return `<p class="secondary-text">Nothing played in this range yet</p>`;
  }
  const topMs = Math.max(1, rows[0].ms);
  const items = rows.map((row, i) => {
    const href = kind === 'tracks'
      ? trackUrl(row.key)
      : kind === 'artists'
        ? artistUrl(row.artistName)
        : albumUrl(row.artistName, row.albumName);
    const pct = Math.max(2, Math.round((row.ms / topMs) * 100));
    const timeText = (row.estimatedMs > 0 ? '≈' : '') + formatDhm(row.ms, prefs.unit, prefs.locale);
    const streamLabel = `${formatCount(row.streams, prefs)} ${row.streams === 1 ? 'stream' : 'streams'}`;
    const hiddenAttr = i >= 10 ? ' hidden' : '';
    return `<a href="${href}" class="ranked-row" data-rank-row${hiddenAttr}>
      <span class="ranked-rank tnum">${i + 1}</span>
      <span class="ranked-main">
        <span class="ranked-name">${escapeHtml(row.name)}</span>
        <span class="ranked-sub">${escapeHtml(row.secondary)}</span>
      </span>
      <span class="ranked-vals">
        <span class="ranked-time tnum">${escapeHtml(timeText)}</span>
        <span class="ranked-streams tnum">${escapeHtml(streamLabel)}</span>
      </span>
      <span class="ranked-bar" style="width:${pct}%" aria-hidden="true"></span>
    </a>`;
  }).join('');

  const toggle = rows.length > 10
    ? `<button type="button" class="btn-quiet" data-toggle-50 data-expanded="false">Show ${Math.min(50, rows.length)}</button>`
    : '';
  return `<div class="ranked-list" data-ranked-list="${kind}">${items}${toggle}</div>`;
}

export function recentPlays(rows, prefs, now) {
  if (!rows.length) {
    return `<p class="secondary-text">Nothing played in this range yet</p>`;
  }
  const groups = [];
  for (const r of rows) {
    const heading = dayHeading(r.startedAt, prefs, now);
    const last = groups[groups.length - 1];
    if (!last || last.heading !== heading) {
      groups.push({ heading, dayMs: r.msPlayed, rows: [r] });
    } else {
      last.dayMs += r.msPlayed;
      last.rows.push(r);
    }
  }

  return groups.map((g) => {
    const items = g.rows.map((r) => {
      const isShort = r.msPlayed < 30_000;
      const isEst = r.source === 'estimated';
      const durText = (isEst ? '≈' : '') + formatClock(r.msPlayed);
      let subText = '';
      if (isEst) subText = 'estimated';
      else if (isShort) subText = r.skipped ? 'short, skipped' : 'short';
      else if (r.trackMs) subText = `of ${formatClock(r.trackMs)}`;

      return `<a href="${trackUrl(r.trackId)}" class="play-row${isShort ? ' play-row--short' : ''}">
        <span class="play-clock tnum">${escapeHtml(formatTime(r.startedAt, prefs))}</span>
        <span class="play-main">
          <span class="play-title">${escapeHtml(r.trackName)}</span>
          <span class="play-artist">${escapeHtml(r.artistName)}</span>
        </span>
        <span class="play-dur">
          <span class="play-ms tnum">${escapeHtml(durText)}</span>
          ${subText ? `<span class="play-sub">${escapeHtml(subText)}</span>` : ''}
        </span>
      </a>`;
    }).join('');
    const dayTotal = formatDhm(g.dayMs, prefs.unit || 'dhm', prefs.locale);
    return `<div class="day-group">
      <div class="day-heading"><span>${escapeHtml(g.heading)}</span><span class="meta-text tnum">${escapeHtml(dayTotal)}</span></div>
      ${items}
    </div>`;
  }).join('');
}

export function statsRow(items) {
  const cells = items.map((it) => `<div class="stat-item">
    <div class="stat-val tnum">${escapeHtml(it.value)}</div>
    <div class="stat-label">${escapeHtml(it.label)}</div>
  </div>`).join('');
  return `<div class="stats-row">${cells}</div>`;
}

export function playRug(rows, prefs, now) {
  if (!rows.length) return '';
  const sorted = [...rows].sort((a, b) => a.startedAt - b.startedAt);
  const first = sorted[0].startedAt;
  const span = Math.max(1, now - first);
  const ticks = sorted.map((r, idx) => {
    const pct = Math.min(99.5, Math.max(0.5, ((r.startedAt - first) / span) * 100));
    const est = r.source === 'estimated';
    const label = `${formatFullDate(r.startedAt, prefs)}  ${formatTime(r.startedAt, prefs)}  ${est ? '≈' : ''}${formatClock(r.msPlayed)}`;
    return `<button type="button" class="rug-tick${est ? ' rug-tick--est' : ''}" style="left:${pct.toFixed(2)}%" data-rug-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"></button>`;
  }).join('');

  return `<div class="rug-wrap" data-rug>
    <div class="rug-readout tnum" data-rug-readout>&nbsp;</div>
    <div class="rug">${ticks}</div>
    <div class="rug-ends">
      <div class="rug-end">
        <span class="secondary-text tnum">${escapeHtml(formatFullDate(first, prefs))}</span>
        <span class="meta-text">First played</span>
      </div>
      <div class="rug-end rug-end--right">
        <span class="secondary-text tnum">${escapeHtml(formatFullDate(sorted[sorted.length - 1].startedAt, prefs))}</span>
        <span class="meta-text">Last played</span>
      </div>
    </div>
  </div>`;
}

export function playLog(rows, prefs, now) {
  const mobile = rows.map((r, idx) => {
    const flags = [r.skipped && 'skipped', r.offline && 'offline', r.shuffle && 'shuffle'].filter(Boolean).join(', ');
    const src = r.source === 'estimated' ? 'Estimated' : r.source === 'import' ? 'Import' : 'Live';
    const dur = `${r.source === 'estimated' ? '≈' : ''}${formatClock(r.msPlayed)}${r.trackMs ? ` of ${formatClock(r.trackMs)}` : ''}`;
    return `<div class="log-mobile-row" data-log-row${idx >= 50 ? ' hidden' : ''}>
      <div class="log-mobile-top tnum"><span>${escapeHtml(formatFullDate(r.startedAt, prefs))}</span><span class="meta-text">${escapeHtml(formatTime(r.startedAt, prefs))}</span></div>
      <div class="log-mobile-bot"><span class="secondary-text tnum">${escapeHtml(dur)}</span><span class="meta-text">${escapeHtml(src)}${flags ? ` · ${escapeHtml(flags)}` : ''}</span></div>
    </div>`;
  }).join('');

  const desktopRows = rows.map((r, idx) => {
    const flags = [r.skipped && 'skipped', r.offline && 'offline', r.shuffle && 'shuffle'].filter(Boolean).join(', ') || '—';
    const src = r.source === 'estimated' ? 'Estimated' : r.source === 'import' ? 'Import' : 'Live';
    const dur = `${r.source === 'estimated' ? '≈' : ''}${formatClock(r.msPlayed)}${r.trackMs ? ` of ${formatClock(r.trackMs)}` : ''}`;
    return `<tr data-log-row${idx >= 50 ? ' hidden' : ''}>
      <td class="tnum">${escapeHtml(formatFullDate(r.startedAt, prefs))}</td>
      <td class="tnum">${escapeHtml(formatTime(r.startedAt, prefs))}</td>
      <td class="tnum">${escapeHtml(dur)}</td>
      <td>${escapeHtml(src)}</td>
      <td class="secondary-text">${escapeHtml(flags)}</td>
    </tr>`;
  }).join('');

  return `<div class="log-mobile">${mobile}</div>
    <table class="data-table log-desktop">
      <thead><tr><th>Date</th><th>Time</th><th>Listened</th><th>Source</th><th>Flags</th></tr></thead>
      <tbody>${desktopRows}</tbody>
    </table>`;
}

export function sourceSheetDialog() {
  return `<dialog class="sheet" id="source-sheet" aria-labelledby="source-sheet-title">
    <h2 id="source-sheet-title" class="section-title">Listening sources</h2>
    <div class="sheet-list">
      <div class="sheet-item"><strong>Live</strong><span class="secondary-text">Counted second by second while the song played.</span></div>
      <div class="sheet-item"><strong>Import</strong><span class="secondary-text">From your Spotify export, which replaces anything DHM counted for the same days.</span></div>
      <div class="sheet-item"><strong>Estimated</strong><span class="secondary-text">Found in Spotify's recent plays after live tracking missed it. Counted as the full song length, or less if there wasn't time to play it all.</span></div>
    </div>
    <button type="button" class="btn btn-secondary" data-close-source-sheet>Close</button>
  </dialog>`;
}

export function driftMeter(report, prefs = { unit: 'dhm', locale: 'en-US' }) {
  const targetAngle = needleAngle(report.diffPct ?? 0);
  // Pivot (160, 144), arc radius 116, -45deg to +45deg
  const pt = (deg, r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [160 + r * Math.cos(rad), 144 + r * Math.sin(rad)];
  };
  const arcPath = (a0, a1, r) => {
    const [x0, y0] = pt(a0, r);
    const [x1, y1] = pt(a1, r);
    return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  const ticks = [
    { v: -10, lbl: '−10' }, { v: -5, lbl: '−5' }, { v: -2, lbl: '−2' }, { v: -1, lbl: '' },
    { v: 0, lbl: '0' },
    { v: 1, lbl: '' }, { v: 2, lbl: '+2' }, { v: 5, lbl: '+5' }, { v: 10, lbl: '+10' },
  ];
  const tickMarkup = ticks.map((tk) => {
    const a = (tk.v / 10) * 45;
    const [x0, y0] = pt(a, 106);
    const [x1, y1] = pt(a, 118);
    const [tx, ty] = pt(a, 91);
    const major = tk.lbl !== '';
    return `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="var(--meter-ink)" stroke-width="${major ? 1.8 : 1}" opacity="${major ? 0.9 : 0.45}"/>`
      + (tk.lbl ? `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="var(--meter-ink)" font-size="11" font-family="var(--font-cond)" font-weight="500">${tk.lbl}</text>` : '');
  }).join('');

  return `<div class="meter-card">
    <svg class="meter-svg" viewBox="0 0 320 172" role="img" aria-label="Drift meter showing ${escapeHtml(formatPct(report.diffPct))}">
      <defs>
        <radialGradient id="meter-bg" cx="50%" cy="68%" r="65%">
          <stop offset="0%" stop-color="#F6E6BA"/>
          <stop offset="55%" stop-color="#F3DFA6"/>
          <stop offset="100%" stop-color="#E8C778"/>
        </radialGradient>
      </defs>
      <rect x="6" y="6" width="308" height="160" rx="14" fill="var(--housing)"/>
      <rect x="14" y="14" width="292" height="144" rx="8" fill="url(#meter-bg)" stroke="rgb(35 26 8 / 0.25)" stroke-width="1"/>
      <path d="${arcPath(-4.5, 4.5, 112)}" fill="none" stroke="var(--meter-ink)" stroke-width="10" opacity="0.12"/>
      <path d="${arcPath(-45, -22.5, 112)}" fill="none" stroke="var(--meter-red)" stroke-width="8" opacity="0.85"/>
      <path d="${arcPath(22.5, 45, 112)}" fill="none" stroke="var(--meter-red)" stroke-width="8" opacity="0.85"/>
      ${tickMarkup}
      <g class="meter-needle" data-meter-needle data-target-angle="${targetAngle.toFixed(2)}" style="transform:rotate(-45deg)">
        <line x1="160" y1="144" x2="160" y2="38" stroke="var(--meter-ink)" stroke-width="2" stroke-linecap="round"/>
      </g>
      <circle cx="160" cy="144" r="7" fill="var(--meter-ink)"/>
    </svg>
    <div class="big-figure tnum">${escapeHtml(formatPct(report.diffPct))}</div>
    <p class="prose">DHM tracked ${escapeHtml(formatDhm(report.trackedMs, prefs.unit, prefs.locale))}. Spotify's export has ${escapeHtml(formatDhm(report.exportMs, prefs.unit, prefs.locale))}.</p>
    <div class="meta-text">Nov 2 to Dec 14, 2026. Negative means DHM counted less.</div>
  </div>`;
}

export function comparisonChart(days, prefs, now) {
  const maxMs = Math.max(3_600_000, ...days.flatMap((d) => [d.exportMs, d.trackedMs]));
  const maxHours = Math.max(2, Math.ceil(maxMs / 3_600_000));
  const ceilMs = maxHours * 3_600_000;
  const midHours = Math.round(maxHours / 2);

  const cols = days.map((d, idx) => {
    const baseMs = Math.min(d.exportMs, d.trackedMs);
    const topMs = Math.max(d.exportMs, d.trackedMs);
    const baseH = (baseMs / ceilMs) * 100;
    const rawGapH = ((topMs - baseMs) / ceilMs) * 100;
    const hasGap = d.trackedMs !== d.exportMs;
    const gapH = hasGap ? Math.max(rawGapH, 1.4) : 0;
    const visBaseH = hasGap ? Math.min(baseH, 100 - gapH) : baseH;
    const topEdge = visBaseH + gapH;
    const diff = d.exportMs > 0 ? ((d.trackedMs - d.exportMs) / d.exportMs) * 100 : 0;
    const off10 = Math.abs(diff) > 10;
    const dotBottom = Math.min(96, topEdge + 3);
    const gapCls = d.trackedMs < d.exportMs ? 'comp-gap--under' : 'comp-gap--over';
    const label = `${formatDate(d.start, prefs, now)}   Export ${formatDhm(d.exportMs, prefs.unit, prefs.locale)}   Tracked ${formatDhm(d.trackedMs, prefs.unit, prefs.locale)}   ${formatPct(diff)}`;
    return `<div class="comp-day" data-comp-idx="${idx}" data-label="${escapeHtml(label)}">
      <div class="comp-base${hasGap ? ' comp-base--capped' : ''}" style="height:${visBaseH.toFixed(2)}%"></div>
      ${hasGap ? `<div class="comp-gap ${gapCls}" style="bottom:${visBaseH.toFixed(2)}%;height:${gapH.toFixed(2)}%"></div>` : ''}
      ${off10 ? `<span class="comp-dot" style="bottom:${dotBottom.toFixed(2)}%"></span>` : ''}
    </div>`;
  }).join('');

  const srRows = days.map((d) => {
    const diff = d.exportMs > 0 ? ((d.trackedMs - d.exportMs) / d.exportMs) * 100 : 0;
    return `<tr><td>${escapeHtml(formatDate(d.start, prefs, now))}</td><td>${escapeHtml(formatDhm(d.exportMs, prefs.unit, prefs.locale))}</td><td>${escapeHtml(formatDhm(d.trackedMs, prefs.unit, prefs.locale))}</td><td>${escapeHtml(formatPct(diff))}</td></tr>`;
  }).join('');

  return `<div class="comp-chart-wrap">
    ${chartReadoutBar('data-comp-readout', 'data-comp-stepper')}
    <div class="comp-plot">
      <div class="comp-grid" aria-hidden="true">
        <div class="comp-grid-line"><span class="comp-grid-label tnum">${maxHours}h</span><span class="comp-grid-rule"></span></div>
        <div class="comp-grid-line"><span class="comp-grid-label tnum">${midHours}h</span><span class="comp-grid-rule"></span></div>
        <div class="comp-grid-line"><span class="comp-grid-label tnum">0h</span><span class="comp-grid-rule"></span></div>
      </div>
      <div class="comp-bars" tabindex="0" role="slider" aria-label="Daily comparison" aria-valuemin="0" aria-valuemax="${Math.max(0, days.length - 1)}" aria-valuenow="${Math.max(0, days.length - 1)}" data-comp-bars>
        ${cols}
      </div>
    </div>
    <div class="bars-ends tnum"><span>${escapeHtml(formatDate(days[0].start, prefs, now))}</span><span>${escapeHtml(formatDate(days[days.length - 1].start, prefs, now))}</span></div>
    <div class="comp-legend">
      <span class="source-legend-item"><span class="comp-swatch comp-swatch--matched" aria-hidden="true"></span><span>Matched</span></span>
      <span class="source-legend-item"><span class="comp-swatch comp-swatch--under" aria-hidden="true"></span><span>Undercount</span></span>
      <span class="source-legend-item"><span class="comp-swatch comp-swatch--over" aria-hidden="true"></span><span>Overcount</span></span>
    </div>
    <div class="sr-only"><table><caption>Tracked vs export per day</caption><tbody>${srRows}</tbody></table></div>
  </div>`;
}

export function layout({ title, tab, prefs, status, now, body, banner, narrow, backLink }) {
  const nav = [
    { key: 'listening', label: 'Listening', href: 'index.html', icon: 'audio-lines' },
    { key: 'accuracy', label: 'Accuracy', href: 'accuracy.html', icon: 'gauge' },
    { key: 'data', label: 'Data', href: 'data.html', icon: 'database' },
  ];

  const topLinks = nav.map((n) => `<a href="${n.href}"${tab === n.key ? ' aria-current="page"' : ''}>${n.label}</a>`).join('');
  const tabLinks = nav.map((n) => `<a href="${n.href}"${tab === n.key ? ' aria-current="page"' : ''}><span class="icon">${ICONS[n.icon]}</span><span>${n.label}</span></a>`).join('');

  let pill = `<a href="data.html#tracker" class="tracker-pill"><span class="dot" aria-hidden="true"></span><span>Idle</span></a>`;
  if (status.label === 'live') {
    pill = `<a href="data.html#tracker" class="tracker-pill tracker-pill--live"><span class="dot dot--amber" aria-hidden="true"></span><span>Live</span></a>`;
  } else if (status.label === 'paused') {
    pill = `<a href="data.html#tracker" class="tracker-pill"><span>Paused by Spotify</span></a>`;
  } else if (status.label === 'stopped') {
    pill = `<a href="data.html#tracker" class="tracker-pill"><span>Tracker stopped</span></a>`;
  }

  return `<div class="shell">
    <header class="topbar">
      <div class="topbar-inner">
        <a href="index.html" class="brand">DHM.fm</a>
        <nav class="topnav" aria-label="Primary">${topLinks}</nav>
        ${pill}
      </div>
    </header>
    ${banner || ''}
    <main class="main${narrow ? ' main--narrow' : ''}">
      ${backLink ? `<a href="${escapeHtml(backLink.href)}" class="back-link"><span class="icon">${ICONS['chevron-left']}</span><span>${escapeHtml(backLink.label)}</span></a>` : ''}
      ${body}
    </main>
    <nav class="tabbar" aria-label="Primary">${tabLinks}</nav>
  </div>${sourceSheetDialog()}`;
}
