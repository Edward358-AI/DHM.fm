import type { DatabaseSync } from 'node:sqlite';
import { biggestGaps, latestAccuracy, weekly, type AccuracyReport, type DayRow } from '../accuracy.ts';
import { experimentRows, type ExperimentRow } from '../experiments.ts';
import { escapeHtml, formatDhm, formatPct } from '../format.ts';
import { chartReadout } from './components.ts';
import { formatDate, formatDateRange, formatFullDate, formatTime } from './dates.ts';
import { icon } from './icons.ts';
import type { Prefs } from './prefs.ts';

const HOUR = 3_600_000;
const MAX_DAYS = 90;

/** The gauge runs from −10% to +10% over a quarter circle. Past that the needle rests on the stop. */
export function needleAngle(pct: number): number {
  return Math.max(-10, Math.min(10, pct)) * 4.5;
}

const total = (ms: number, prefs: Prefs) => formatDhm(ms, prefs.unit, prefs.locale);
const drift = (d: DayRow) => (d.exportMs > 0 ? ((d.trackedMs - d.exportMs) / d.exportMs) * 100 : null);
const pctText = (pct: number | null) => (pct === null ? '—' : formatPct(pct));
const pctClass = (pct: number | null) => (pct === null || formatPct(pct) === '0.0%' ? '' : pct < 0 ? ' pct-neg' : ' pct-pos');

function driftMeter(diffPct: number): string {
  // The needle turns around (160, 144).
  const point = (deg: number, r: number): string => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(160 + r * Math.cos(rad)).toFixed(1)} ${(144 + r * Math.sin(rad)).toFixed(1)}`;
  };
  const arc = (from: number, to: number) => `M ${point(needleAngle(from), 112)} A 112 112 0 0 1 ${point(needleAngle(to), 112)}`;
  const ticks = [-10, -5, -2, -1, 0, 1, 2, 5, 10]
    .map((v) => {
      const major = Math.abs(v) !== 1;
      const [x, y] = point(needleAngle(v), 91).split(' ');
      const text = v === 0 ? '0' : `${v < 0 ? '\u2212' : '+'}${Math.abs(v)}`;
      return (
        `<path d="M ${point(needleAngle(v), 106)} L ${point(needleAngle(v), 118)}" stroke="var(--meter-ink)" stroke-width="${major ? 1.8 : 1}" opacity="${major ? 0.9 : 0.45}"/>` +
        (major
          ? `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" fill="var(--meter-ink)" font-size="11" font-family="var(--font-cond)" font-weight="500">${text}</text>`
          : '')
      );
    })
    .join('');
  return `<svg class="meter-svg" viewBox="0 0 320 172" role="img" aria-label="Drift meter showing ${formatPct(diffPct)}">
    <defs><radialGradient id="meter-bg" cx="50%" cy="68%" r="65%"><stop offset="0%" stop-color="#F6E6BA"/><stop offset="55%" stop-color="#F3DFA6"/><stop offset="100%" stop-color="#E8C778"/></radialGradient></defs>
    <rect x="6" y="6" width="308" height="160" rx="14" fill="var(--housing)"/>
    <rect x="14" y="14" width="292" height="144" rx="8" fill="url(#meter-bg)" stroke="rgb(35 26 8 / 0.25)"/>
    <path d="${arc(-1, 1)}" fill="none" stroke="var(--meter-ink)" stroke-width="10" opacity="0.12"/>
    <path d="${arc(-10, -5)}" fill="none" stroke="var(--meter-red)" stroke-width="8" opacity="0.85"/>
    <path d="${arc(5, 10)}" fill="none" stroke="var(--meter-red)" stroke-width="8" opacity="0.85"/>
    ${ticks}
    <g class="meter-needle" data-meter-needle style="transform:rotate(${needleAngle(diffPct).toFixed(2)}deg)"><line x1="160" y1="144" x2="160" y2="38" stroke="var(--meter-ink)" stroke-width="2" stroke-linecap="round"/></g>
    <circle cx="160" cy="144" r="7" fill="var(--meter-ink)"/>
  </svg>`;
}

function comparisonChart(days: DayRow[], byWeek: boolean, prefs: Prefs, now: number): string {
  const most = Math.max(...days.map((d) => Math.max(d.exportMs, d.trackedMs)));
  // An even number of hours, so the middle line is a whole hour too.
  const topHours = Math.max(2, Math.ceil(most / HOUR / 2) * 2);
  const share = (ms: number) => (ms / (topHours * HOUR)) * 100;
  const name = (d: DayRow) => `${byWeek ? 'Week of ' : ''}${formatDate(d.start, prefs, now)}`;

  const columns = days
    .map((d) => {
      const pct = drift(d);
      const off = d.trackedMs !== d.exportMs;
      // A gap too small to see still gets a sliver.
      const gap = off ? Math.max(share(Math.abs(d.trackedMs - d.exportMs)), 1.4) : 0;
      const matched = Math.min(share(Math.min(d.trackedMs, d.exportMs)), 100 - gap);
      const label = `${name(d)}   Export ${total(d.exportMs, prefs)}   Tracked ${total(d.trackedMs, prefs)}   ${pctText(pct)}`;
      return `<div class="comp-day" data-day data-label="${escapeHtml(label)}"><div class="comp-base${off ? ' comp-base--capped' : ''}" style="height:${matched.toFixed(2)}%"></div>${
        off
          ? `<div class="comp-gap comp-gap--${d.trackedMs < d.exportMs ? 'under' : 'over'}" style="bottom:${matched.toFixed(2)}%;height:${gap.toFixed(2)}%"></div>`
          : ''
      }${pct === null || Math.abs(pct) > 10 ? `<span class="comp-dot" style="bottom:${Math.min(96, matched + gap + 3).toFixed(2)}%"></span>` : ''}</div>`;
    })
    .join('');
  const gridline = (hours: number) =>
    `<div class="comp-grid-line"><span class="comp-grid-label tnum">${hours}h</span><span class="comp-grid-rule"></span></div>`;
  const legend = [['matched', 'Matched'], ['under', 'Undercount'], ['over', 'Overcount']]
    .map(([key, text]) => `<span class="source-legend-item"><span class="comp-swatch comp-swatch--${key}" aria-hidden="true"></span><span>${text}</span></span>`)
    .join('');
  const table = days
    .map((d) => `<tr><td>${escapeHtml(name(d))}</td><td>${total(d.exportMs, prefs)}</td><td>${total(d.trackedMs, prefs)}</td><td>${pctText(drift(d))}</td></tr>`)
    .join('');
  const last = days.length - 1;
  return `<div class="comp-chart-wrap" data-chart="comparison">
    ${chartReadout()}
    <div class="comp-plot">
      <div class="comp-grid" aria-hidden="true">${gridline(topHours)}${gridline(topHours / 2)}${gridline(0)}</div>
      <div class="comp-bars" tabindex="0" role="slider" aria-label="Tracked and exported time" aria-valuemin="0" aria-valuemax="${last}" aria-valuenow="${last}" aria-valuetext="${escapeHtml(name(days[last]))}" data-track>${columns}</div>
    </div>
    <div class="bars-ends tnum"><span>${escapeHtml(formatDate(days[0].start, prefs, now))}</span><span>${escapeHtml(formatDate(days[last].start, prefs, now))}</span></div>
    <div class="comp-legend">${legend}</div>
    <div class="sr-only"><table><caption>Tracked and exported time</caption><thead><tr><th>Date</th><th>Export</th><th>Tracked</th><th>Difference</th></tr></thead><tbody>${table}</tbody></table></div>
  </div>`;
}

function gapRow(d: DayRow, prefs: Prefs, now: number): string {
  const pct = drift(d);
  return `<div class="row-item" data-gap-row>
    <div class="row-item-top"><span class="row-item-title tnum">${escapeHtml(formatDate(d.start, prefs, now))}</span><span class="tnum${pctClass(pct)}">${pctText(pct)}</span></div>
    <div class="row-item-metrics tnum"><span>Export ${total(d.exportMs, prefs)}</span><span>Tracked ${total(d.trackedMs, prefs)}</span></div>
  </div>`;
}

function experimentRow(ex: ExperimentRow, prefs: Prefs, now: number): string {
  const action = `/accuracy/experiments/${ex.key}`;
  const button = (verb: 'start' | 'stop', kind: string) =>
    `<form method="post" action="${action}/${verb}"><button class="btn ${kind}">${verb === 'start' ? 'Start' : 'Stop'}</button></form>`;
  const time = (ts: number) => escapeHtml(formatTime(ts, prefs));
  const date = escapeHtml(formatDate(ex.startedAt ?? now, prefs, now));
  const window = `${time(ex.startedAt ?? now)}–${time(ex.stoppedAt ?? now)}`;
  let right = '';
  let detail = '';
  if (ex.state === 'idle') {
    right = button('start', 'btn-secondary');
  } else if (ex.state === 'running') {
    right = button('stop', 'btn-primary');
    detail = `<div class="meta-text tnum">Started at ${time(ex.startedAt ?? now)}</div>`;
  } else if (ex.state === 'waiting') {
    right = '<span class="meta-text">Waiting for export</span>';
    detail = `<div class="meta-text tnum">${date}, ${window}</div>`;
  } else {
    right = `<span class="meta-text tnum">Logged ${date}</span>`;
    detail = `<div class="row-item-metrics tnum"><span>${window}</span><span>Tracked ${total(ex.trackedMs, prefs)}</span><span>Export ${total(ex.exportMs, prefs)}</span><span class="tnum${pctClass(ex.diffPct)}">${pctText(ex.diffPct)}</span></div>`;
  }
  const name = escapeHtml(ex.name);
  return `<div class="row-item" id="exp-${ex.key}">
    <div class="row-item-top"><span class="row-item-title">${name}</span>${right}</div>
    ${detail}
    <form class="note-form" method="post" action="${action}/note">
      <input class="input" name="note" maxlength="300" placeholder="Note" value="${escapeHtml(ex.note)}" aria-label="Note for ${name}">
      <button class="btn btn-secondary">Save</button>
    </form>
  </div>`;
}

function reportSections(report: AccuracyReport & { diffPct: number }, prefs: Prefs, now: number): string {
  const { days } = report;
  const byWeek = days.length > MAX_DAYS;
  return `<section class="section">
      <h1 class="page-title">Accuracy</h1>
      <div class="meta-text">Latest export: imported ${escapeHtml(formatFullDate(report.importedAt, prefs))}</div>
      <div class="meter-card">
        ${driftMeter(report.diffPct)}
        <div class="big-figure tnum">${formatPct(report.diffPct)}</div>
        <p class="prose">DHM tracked ${total(report.trackedMs, prefs)}. Spotify's export has ${total(report.exportMs, prefs)}.</p>
        <div class="meta-text">${escapeHtml(formatDateRange(days[0].start, days[days.length - 1].start, prefs))}. Negative means DHM counted less.</div>
      </div>
    </section>
    <section class="section" aria-labelledby="byday-heading">
      <h2 id="byday-heading" class="section-title">${byWeek ? 'By week' : 'By day'}</h2>
      ${comparisonChart(byWeek ? weekly(days) : days, byWeek, prefs, now)}
    </section>
    <section class="section" aria-labelledby="gaps-heading">
      <h2 id="gaps-heading" class="section-title">Biggest gaps</h2>
      <div class="row-list">${biggestGaps(days).map((d) => gapRow(d, prefs, now)).join('')}</div>
    </section>`;
}

const EMPTY = `<section class="section">
  <h1 class="page-title">Accuracy</h1>
  <p class="prose">Accuracy needs a Spotify export that overlaps days DHM tracked. Request your Extended streaming history from Spotify, then import it here.</p>
  <div class="actions-row">
    <a href="https://www.spotify.com/account/privacy/" target="_blank" rel="noopener noreferrer" class="btn-quiet">Open Spotify privacy settings ${icon('external-link')}</a>
    <a href="/data" class="btn btn-secondary">Import export</a>
  </div>
</section>`;

export function accuracyPage(db: DatabaseSync, prefs: Prefs, now: number): string {
  const report = latestAccuracy(db);
  const hasReport = (r: AccuracyReport | null): r is AccuracyReport & { diffPct: number } => r !== null && r.diffPct !== null;
  // The experiments show either way: they have to be run before the export that measures them.
  return `<div class="page-single content">
    ${hasReport(report) ? reportSections(report, prefs, now) : EMPTY}
    <section class="section" aria-labelledby="exp-heading">
      <h2 id="exp-heading" class="section-title">Experiments</h2>
      <div class="row-list">${experimentRows(db).map((ex) => experimentRow(ex, prefs, now)).join('')}</div>
    </section>
  </div>`;
}
