import { drumDigits } from '../../public/js/counter.js';
import { escapeHtml, formatClock, formatDhm, spokenDhm, type Unit } from '../format.ts';
import type { ImportPreview, ImportResult } from '../import/importer.ts';
import { bucketUnit, type Bucket, type DateRange, type PlayRow, type Range, type SourceMs, type TopRow } from '../stats.ts';
import type { TrackerStatus } from '../tracker/poller.ts';
import {
  countOf,
  dayHeading,
  formatCount,
  formatDate,
  formatFullDate,
  formatTime,
  formatWith,
  isoDay,
  startOfDay,
} from './dates.ts';
import { icon } from './icons.ts';
import { trackerLabel } from './layout.ts';
import type { Prefs } from './prefs.ts';
import { RANGE_KEYS, RANGE_LABELS, rangeKey } from './ranges.ts';

export const trackUrl = (id: string) => `/track/${encodeURIComponent(id)}`;
export const artistUrl = (name: string) => `/artist/${encodeURIComponent(name)}`;
export const albumUrl = (artist: string, album: string) =>
  `/album/${encodeURIComponent(artist)}/${encodeURIComponent(album)}`;

const link = (href: string, text: string) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`;
const total = (ms: number, prefs: Prefs) => formatDhm(ms, prefs.unit, prefs.locale);

export const UNIT_LABELS: Record<Unit, string> = { dhm: 'd h m', hm: 'h m', m: 'm' };

function drum(digit: string, unlit: boolean, sep: boolean): string {
  let cells = '';
  for (let i = 0; i <= 9; i++) cells += `<span class="drum-digit">${i}</span>`;
  return `<span class="drum${unlit ? ' drum--unlit' : ''}${sep ? ' drum--sep' : ''}" data-digit="${digit}"><span class="drum-strip" style="transform:translateY(-${Number(digit) * 10}%)">${cells}</span></span>`;
}

function unitSwitch(current: Unit): string {
  const buttons = (Object.keys(UNIT_LABELS) as Unit[])
    .map((u) => {
      const on = u === current;
      return `<button type="button" class="unit-switch-btn" role="radio" aria-checked="${on}" data-unit="${u}" tabindex="${on ? 0 : -1}">${UNIT_LABELS[u]}</button>`;
    })
    .join('');
  return `<div class="unit-switch" role="radiogroup" aria-label="Counter units" data-unit-switch>${buttons}</div>`;
}

export type CounterOptions = {
  id: string;
  size: 'full' | 'compact';
  unit: Unit;
  /** What the time is about, for screen readers: `in the last 30 days`. */
  about: string;
  caption?: string;
  meta?: string;
  /** Hide the unit buttons: on phones when a dropdown replaces them, or always. */
  units?: 'desktop' | 'none';
  /** Marks a counter that goes up while a song plays. */
  live?: boolean;
  /** What to read out when the drums are about to roll to another value. */
  spokenMs?: number;
};

export function counter(ms: number, o: CounterOptions): string {
  const d = drumDigits(ms, o.unit);
  const all = (d.days ?? '') + (d.hours ?? '') + d.minutes;
  const firstLit = all.search(/[1-9]/);
  const litFrom = firstLit === -1 ? all.length - 1 : firstLit;

  let offset = 0;
  const group = (digits: string | null, name: string, unitChar: string): string => {
    const start = offset;
    if (digits !== null) offset += digits.length;
    const drums = [...(digits ?? '00')]
      .map((digit, i, list) => {
        const right = list.length - 1 - i;
        return drum(digit, digits !== null && start + i < litFrom, o.unit === 'm' && right > 0 && right % 3 === 0);
      })
      .join('');
    return `<span class="counter-group" data-counter-group="${name}"${digits === null ? ' hidden' : ''}>${drums}<span class="counter-unit">${unitChar}</span></span>`;
  };
  const drums = group(d.days, 'days', 'd') + group(d.hours, 'hours', 'h') + group(d.minutes, 'minutes', 'm');

  const caption = o.caption === undefined ? '<span></span>' : `<div class="counter-caption">${escapeHtml(o.caption)}</div>`;
  const units =
    o.units === 'none' ? '' : `<div${o.units === 'desktop' ? ' class="desktop-only"' : ''}>${unitSwitch(o.unit)}</div>`;
  return `<div id="${o.id}" class="counter counter--${o.size}${all.length >= 8 ? ' counter--4d' : ''}" data-counter data-total="${Math.floor(ms)}" data-unit="${o.unit}"${o.live ? ' data-live' : ''}>
    <span class="sr-only">${escapeHtml(`${spokenDhm(o.spokenMs ?? ms, o.unit)} ${o.about}`)}</span>
    <div class="counter-housing" aria-hidden="true">${drums}</div>
    <div class="counter-foot">${caption}${units}</div>
    ${o.meta === undefined ? '' : `<div class="counter-meta tnum">${escapeHtml(o.meta)}</div>`}
  </div>`;
}

/** The import step that asks before anything is written. */
export function importPreview(p: ImportPreview, prefs: Prefs): string {
  const replaces = p.replacesLive + p.replacesEstimated;
  const confirm =
    p.newPlays + replaces === 0
      ? ''
      : `<button type="button" class="btn ${replaces > 0 ? 'btn-danger' : 'btn-primary'}" data-confirm-import>Import ${escapeHtml(countOf(p.newPlays, 'play', prefs))}</button>`;
  return `<div class="card stack">
    <div class="tnum">${escapeHtml(`${countOf(p.found, 'play', prefs)} found, ${formatFullDate(p.rangeStart, prefs)} to ${formatFullDate(p.rangeEnd, prefs)}`)}</div>
    <div class="secondary-text tnum">${formatCount(p.newPlays, prefs)} new, ${formatCount(p.alreadyImported, prefs)} already imported</div>
    <div class="secondary-text tnum">Replaces ${formatCount(p.replacesLive, prefs)} live and ${escapeHtml(countOf(p.replacesEstimated, 'estimated play', prefs))} in that range</div>
    <div class="actions-row">${confirm}<button type="button" class="btn-quiet" data-cancel-import>Cancel</button></div>
  </div>`;
}

/** The counter shows the total from before the import; the browser rolls it to the new one. */
export function importDone(r: ImportResult, before: number, after: number, prefs: Prefs): string {
  return `<div class="card stack">
    <div class="drop-title tnum">Imported ${escapeHtml(countOf(r.playsAdded, 'play', prefs))}</div>
    ${counter(before, { id: 'import-counter', size: 'compact', unit: prefs.unit, about: 'all time', caption: 'All time', units: 'none', spokenMs: after })}
    <div><a href="/accuracy" class="btn-quiet">See accuracy</a></div>
  </div>`;
}


/** Whole minutes per source, by largest remainder, so the three always add up to the counter. */
export function sourceMinutes(s: SourceMs): SourceMs {
  const out: SourceMs = { import: 0, live: 0, estimated: 0 };
  const keys = Object.keys(out) as (keyof SourceMs)[];
  for (const k of keys) out[k] = Math.floor(s[k] / 60_000);
  const sum = Math.floor((s.import + s.live + s.estimated) / 60_000);
  const left = sum - out.import - out.live - out.estimated;
  for (const k of keys.sort((a, b) => (s[b] % 60_000) - (s[a] % 60_000)).slice(0, left)) out[k]++;
  return out;
}

export function sourceStrip(s: SourceMs, prefs: Prefs): string {
  const all = s.import + s.live + s.estimated;
  const minutes = sourceMinutes(s);
  const sources = [
    { key: 'import', label: 'Import' },
    { key: 'live', label: 'Live' },
    { key: 'estimated', label: 'Estimated' },
  ] as const;
  const segments = sources
    .map(({ key }) => `<span class="source-seg--${key}" style="width:${all > 0 ? ((s[key] / all) * 100).toFixed(3) : 0}%"></span>`)
    .join('');
  const legend = sources
    .map(({ key, label }) => {
      const value = total(minutes[key] * 60_000, prefs);
      return `<span class="source-legend-item"><span class="source-swatch source-seg--${key}" aria-hidden="true"></span><span class="source-label">${label}</span> <span class="source-val">${key === 'estimated' && minutes[key] > 0 ? '≈' : ''}${value}</span></span>`;
    })
    .join('');
  return `<div class="source-strip-wrap">
    <button type="button" class="source-strip-btn" data-open-source-sheet aria-label="About listening sources"><span class="source-strip" aria-hidden="true">${segments}</span></button>
    <div class="source-legend">${legend}</div>
  </div>`;
}

export type HomeSection = 'overview' | 'top' | 'recent';

export function unitSelect(current: Unit, section: HomeSection, quiet = false): string {
  const options = (Object.keys(UNIT_LABELS) as Unit[])
    .map((u) => `<option value="${u}"${u === current ? ' selected' : ''}>${UNIT_LABELS[u]}</option>`)
    .join('');
  return `<select class="select${quiet ? ' select--quiet' : ''}" aria-label="Units" data-unit-select="${section}">${options}</select>`;
}

export function rangeSwitch(current: Range | DateRange): string {
  const buttons = RANGE_KEYS.map((key) => {
    const on = key === rangeKey(current);
    const { label, short } = RANGE_LABELS[key];
    return `<button type="button" class="seg-btn" role="radio" aria-checked="${on}" data-value="${key}" tabindex="${on ? 0 : -1}"><span class="seg-label-full">${label}</span><span class="seg-label-short">${short}</span></button>`;
  }).join('');
  return `<div class="seg seg--full seg--range" role="radiogroup" aria-label="Time range" data-seg="range"><span class="seg-thumb" aria-hidden="true"></span>${buttons}</div>`;
}

export function rangeSelect(current: Range | DateRange, section: HomeSection, quiet = false): string {
  const options = RANGE_KEYS.map(
    (key) => `<option value="${key}"${key === rangeKey(current) ? ' selected' : ''}>${RANGE_LABELS[key].caption}</option>`,
  ).join('');
  return `<select class="select${quiet ? ' select--quiet' : ''}" aria-label="Time range" data-range-select="${section}">${options}</select>`;
}

/** The From and To fields. Until a custom range is picked they hold the days of the current one. */
export function customRangeFields(range: Range | DateRange, shown: Bucket[], section: HomeSection, now: number): string {
  const from = typeof range === 'string' ? shown[0].start : range.from;
  const to = typeof range === 'string' ? now : range.to;
  const field = (label: string, name: string, value: number) =>
    `<label class="custom-field"><span class="meta-text">${label}</span><input type="date" class="input input--date" value="${isoDay(value)}" min="2006-01-01" max="${isoDay(now)}" data-${name}="${section}"></label>`;
  return `<div class="custom-range" data-custom-range="${section}"${rangeKey(range) === 'custom' ? '' : ' hidden'}>
    ${field('From', 'from', from)}${field('To', 'to', to)}
    <div class="custom-range-err" role="alert" data-custom-err hidden>Start date must be on or before end date</div>
  </div>`;
}

export function segmented(name: string, label: string, options: [string, string][], current: string): string {
  const buttons = options
    .map(([value, text]) => `<button type="button" class="seg-btn" role="radio" aria-checked="${value === current}" data-value="${value}" tabindex="${value === current ? 0 : -1}">${text}</button>`)
    .join('');
  return `<div class="seg desktop-only-inline" role="radiogroup" aria-label="${label}" data-seg="${name}"><span class="seg-thumb" aria-hidden="true"></span>${buttons}</div>`;
}

/** The line above a chart: what the picked bar says, and buttons to step through thin bars with a thumb. */
export function chartReadout(): string {
  return `<div class="chart-readout-row">
    <div class="bars-readout tnum" data-readout>&nbsp;</div>
    <div class="chart-step-btns" data-stepper hidden>
      <button type="button" class="chart-step-btn" data-step="-1" aria-label="Previous bar">‹</button>
      <button type="button" class="chart-step-btn" data-step="1" aria-label="Next bar">›</button>
      <button type="button" class="chart-step-btn" data-step="0" aria-label="Clear selection">×</button>
    </div>
  </div>`;
}

export function dayBars(bars: Bucket[], range: Range | DateRange, prefs: Prefs, now: number): string {
  const unit = bucketUnit(range);
  const label = (ts: number): string => {
    if (unit === 'hour') return formatTime(ts, prefs);
    if (unit === 'day') return formatWith(ts, prefs.locale, { weekday: 'short', month: 'short', day: 'numeric' });
    if (unit === 'month') return formatWith(ts, prefs.locale, { month: 'short', year: 'numeric' });
    return formatWith(ts, prefs.locale, { year: 'numeric' });
  };
  const end = (b: Bucket): string => {
    if (unit === 'day') return startOfDay(b.start) === startOfDay(now) ? 'Today' : formatDate(b.start, prefs, now);
    if (unit === 'month' && b.start <= now && now <= b.end) return 'This month';
    return label(b.start);
  };
  const most = Math.max(1, ...bars.map((b) => b.ms));
  const columns = bars
    .map((b) => {
      const height = b.ms > 0 ? Math.max(6, Math.round((b.ms / most) * 100)) : 2;
      const text = `${label(b.start)}   ${total(b.ms, prefs)}`;
      return `<div class="bar${b.start <= now && now <= b.end ? ' bar--current' : ''}" data-bar data-ms="${b.ms}" data-label="${escapeHtml(text)}"><div class="bar-fill" style="height:${height}%"></div></div>`;
    })
    .join('');
  const table = bars.map((b) => `<tr><td>${escapeHtml(label(b.start))}</td><td>${total(b.ms, prefs)}</td></tr>`).join('');
  const last = bars.length - 1;
  return `<div class="bars-wrap" data-chart="bars">
    ${chartReadout()}
    <div class="bars" tabindex="0" role="slider" aria-label="Listening by ${unit}" aria-valuemin="0" aria-valuemax="${last}" aria-valuenow="${last}" aria-valuetext="${escapeHtml(`${label(bars[last].start)}, ${total(bars[last].ms, prefs)}`)}" data-track>${columns}</div>
    <div class="bars-ends tnum"><span>${escapeHtml(end(bars[0]))}</span><span>${bars.length > 1 ? escapeHtml(end(bars[last])) : ''}</span></div>
    <div class="sr-only"><table><caption>Listening by ${unit}</caption><tbody>${table}</tbody></table></div>
  </div>`;
}

function progress(progressMs: number, durationMs: number): string {
  const pct = Math.min(100, (progressMs / Math.max(1, durationMs)) * 100).toFixed(2);
  return `<div class="np-progress"><div class="np-progress-fill" data-np-fill style="transform:scaleX(${Number(pct) / 100})"></div></div>`;
}

export function nowPlaying(status: TrackerStatus, latest: PlayRow | null, prefs: Prefs, now: number): string {
  const label = trackerLabel(status, now);
  const c = status.current;
  const time = (ts: number) => escapeHtml(formatTime(ts, prefs));
  const card = (state: string, rest = '') => `<section class="card now-playing" aria-labelledby="np-heading">
    <h2 id="np-heading" class="sr-only">Now playing</h2>
    <div class="np-state">${state}</div>${rest}
  </section>`;

  if (label === 'disconnected') return card(`${icon('alert-circle')}<span>Spotify disconnected</span>`);
  if (label === 'paused') return card(`${icon('alert-circle')}<span>Waiting for Spotify until ${time(status.retryAt ?? now)}</span>`);
  if (label === 'stopped') return card(`${icon('alert-circle')}<span>Tracker stopped at ${time(status.lastPollAt ?? now)}. Check the server</span>`);
  if (c === null) {
    const ended =
      latest === null
        ? ''
        : `. Last play ended ${startOfDay(latest.endedAt) === startOfDay(now) ? '' : `${escapeHtml(formatDate(latest.endedAt, prefs, now))} `}at ${time(latest.endedAt)}`;
    return card(`<span class="dot" aria-hidden="true"></span><span>Nothing playing${ended}</span>`);
  }
  const state = c.lastPlaying
    ? '<span class="dot dot--amber" aria-hidden="true"></span><span>Playing</span>'
    : `${icon('pause')}<span>Paused at ${formatClock(c.lastProgressMs)}</span>`;
  return card(
    state,
    `<div class="np-title">${link(trackUrl(c.trackId), c.trackName)}</div>
    <div class="np-meta-row">
      <div class="np-sub">${link(artistUrl(c.artistName), c.artistName)}</div><span class="np-meta-sep" aria-hidden="true">·</span><div class="np-album">${link(albumUrl(c.artistName, c.albumName), c.albumName)}</div>
    </div>
    ${progress(c.lastProgressMs, c.durationMs)}
    <div class="np-times tnum"><span data-np-pos>${formatClock(c.lastProgressMs)}</span><span>${formatClock(c.durationMs)}</span></div>
    <div class="np-counted tnum">Counted <span data-np-counted>${formatClock(c.msPlayed)}</span> of this play</div>`,
  );
}

/** What the phone's floating bar holds while something plays. */
export function nowPlayingDock(status: TrackerStatus, now: number): string {
  const c = status.current;
  if (c === null || trackerLabel(status, now) !== 'live') return '';
  return `<div class="np-dock-body"><span class="dot dot--amber" aria-hidden="true"></span>
      <div class="np-dock-text"><span class="np-dock-title">${escapeHtml(c.trackName)}</span> <span class="np-dock-artist">· ${escapeHtml(c.artistName)}</span></div>
      <span class="np-dock-pos tnum" data-np-pos>${formatClock(c.lastProgressMs)}</span></div>
    ${progress(c.lastProgressMs, c.durationMs)}`;
}

export const NOTHING_PLAYED = '<p class="secondary-text">Nothing played in this range yet</p>';

export function rankedList(rows: TopRow[], kind: 'tracks' | 'artists' | 'albums', prefs: Prefs): string {
  if (rows.length === 0) return NOTHING_PLAYED;
  const most = Math.max(1, rows[0].ms);
  const items = rows
    .map((row, i) => {
      const href =
        kind === 'tracks' ? trackUrl(row.key) : kind === 'artists' ? artistUrl(row.name) : albumUrl(row.artistName, row.albumName);
      return `<a href="${escapeHtml(href)}" class="ranked-row" data-rank-row${i >= 10 ? ' hidden' : ''}>
      <span class="ranked-rank tnum">${i + 1}</span>
      <span class="ranked-main"><span class="ranked-name">${escapeHtml(row.name)}</span><span class="ranked-sub">${escapeHtml(row.secondary)}</span></span>
      <span class="ranked-vals"><span class="ranked-time tnum">${row.estimatedMs > 0 ? '≈' : ''}${escapeHtml(total(row.ms, prefs))}</span><span class="ranked-streams tnum">${countOf(row.streams, 'stream', prefs)}</span></span>
      <span class="ranked-bar" style="width:${Math.max(2, Math.round((row.ms / most) * 100))}%" aria-hidden="true"></span>
    </a>`;
    })
    .join('');
  const more = rows.length > 50 ? 'Show all' : `Show ${rows.length}`;
  const toggle = rows.length > 10 ? `<button type="button" class="btn-quiet" data-expand="${more}" aria-expanded="false">${more}</button>` : '';
  return `<div class="ranked-list" data-ranked-list="${kind}">${items}${toggle}</div>`;
}

const est = (r: PlayRow) => (r.source === 'estimated' ? '≈' : '');

/** `dayMs` is the whole day's time, which can be more than the plays listed here. */
export function recentPlays(rows: PlayRow[], dayMs: Map<number, number>, prefs: Prefs, now: number): string {
  if (rows.length === 0) return NOTHING_PLAYED;
  return [...Map.groupBy(rows, (r) => startOfDay(r.startedAt))]
    .map(([day, plays]) => {
      const items = plays
        .map((r) => {
          const short = r.msPlayed < 30_000;
          const note =
            r.source === 'estimated'
              ? 'estimated'
              : short
                ? `short${r.skipped ? ', skipped' : ''}`
                : r.trackMs
                  ? `of ${formatClock(r.trackMs)}`
                  : '';
          return `<a href="${escapeHtml(trackUrl(r.trackId))}" class="play-row${short ? ' play-row--short' : ''}">
        <span class="play-clock tnum">${escapeHtml(formatTime(r.startedAt, prefs))}</span>
        <span class="play-main"><span class="play-title">${escapeHtml(r.trackName)}</span><span class="play-artist">${escapeHtml(r.artistName)}</span></span>
        <span class="play-dur"><span class="play-ms tnum">${est(r)}${formatClock(r.msPlayed)}</span>${note ? `<span class="play-sub">${note}</span>` : ''}</span>
      </a>`;
        })
        .join('');
      return `<div class="day-group"><h3 class="day-heading"><span>${escapeHtml(dayHeading(day, prefs, now))}</span><span class="meta-text tnum">${escapeHtml(total(dayMs.get(day) ?? 0, prefs))}</span></h3>${items}</div>`;
    })
    .join('');
}

export function statsRow(items: { label: string; value: string }[]): string {
  return `<div class="stats-row">${items
    .map(({ label, value }) => `<div class="stat-item"><div class="stat-val tnum">${escapeHtml(value)}</div><div class="stat-label">${label}</div></div>`)
    .join('')}</div>`;
}

/** One tick per play, placed by time from the first play to today. */
export function playRug(rows: PlayRow[], prefs: Prefs, now: number): string {
  const plays = [...rows].reverse();
  const first = plays[0].startedAt;
  const last = plays[plays.length - 1].startedAt;
  const span = Math.max(1, now - first);
  const text = (r: PlayRow) =>
    escapeHtml(`${formatFullDate(r.startedAt, prefs)}   ${formatTime(r.startedAt, prefs)}   ${est(r)}${formatClock(r.msPlayed)}`);
  const ticks = plays
    .map((r) => `<span class="rug-tick${r.source === 'estimated' ? ' rug-tick--est' : ''}" style="left:${(((r.startedAt - first) / span) * 100).toFixed(2)}%" data-rug-tick data-label="${text(r)}"></span>`)
    .join('');
  return `<div class="rug-wrap" data-chart="rug">
    ${chartReadout()}
    <div class="rug" tabindex="0" role="slider" aria-label="Plays over time" aria-valuemin="0" aria-valuemax="${plays.length - 1}" aria-valuenow="${plays.length - 1}" aria-valuetext="${text(plays[plays.length - 1])}" data-track>${ticks}</div>
    <div class="rug-ends">
      <div class="rug-end"><span class="secondary-text tnum">${escapeHtml(formatFullDate(first, prefs))}</span><span class="meta-text">First played</span></div>
      <div class="rug-end rug-end--right"><span class="secondary-text tnum">${escapeHtml(formatFullDate(last, prefs))}</span><span class="meta-text">Last played</span></div>
    </div>
  </div>`;
}

const SOURCE_NAMES = { live: 'Live', estimated: 'Estimated', import: 'Import' };

export function playLog(rows: PlayRow[], prefs: Prefs): string {
  const cells = rows.map((r) => ({
    date: escapeHtml(formatFullDate(r.startedAt, prefs)),
    time: escapeHtml(formatTime(r.startedAt, prefs)),
    listened: `${est(r)}${formatClock(r.msPlayed)}${r.trackMs ? ` of ${formatClock(r.trackMs)}` : ''}`,
    source: SOURCE_NAMES[r.source],
    flags: (['skipped', 'offline', 'shuffle'] as const).filter((f) => r[f]).join(', '),
  }));
  return `<div class="log-mobile">${cells
    .map(
      (c) => `<div class="log-mobile-row">
      <div class="log-mobile-top tnum"><span>${c.date}</span><span class="meta-text">${c.time}</span></div>
      <div class="log-mobile-bot"><span class="secondary-text tnum">${c.listened}</span><span class="meta-text">${c.source}${c.flags && `, ${c.flags}`}</span></div>
    </div>`,
    )
    .join('')}</div>
  <table class="data-table log-desktop">
    <thead><tr><th>Date</th><th>Time</th><th>Listened</th><th>Source</th><th>Flags</th></tr></thead>
    <tbody>${cells.map((c) => `<tr><td class="tnum">${c.date}</td><td class="tnum">${c.time}</td><td class="tnum">${c.listened}</td><td>${c.source}</td><td class="secondary-text">${c.flags || '—'}</td></tr>`).join('')}</tbody>
  </table>`;
}

/** The button under a list that has more. The browser asks for the page again with more rows. */
export function showMore(next: number, param: 'recent' | 'log'): string {
  return `<button type="button" class="btn-quiet" data-more="${param}" data-next="${next}">Show more</button>`;
}

export function topTile(label: string, href: string, row: TopRow, prefs: Prefs): string {
  return `<a href="${escapeHtml(href)}" class="card top-tile"><span class="meta-text">${label}</span>
    <span class="top-tile-name">${escapeHtml(row.name)}</span>
    <span class="top-tile-val tnum">${row.estimatedMs > 0 ? '≈' : ''}${escapeHtml(total(row.ms, prefs))}</span></a>`;
}
