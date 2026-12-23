import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '../config.ts';
import { escapeHtml } from '../format.ts';
import { rateLimitSummary } from '../ratelimits.ts';
import type { TrackerStatus } from '../tracker/poller.ts';
import { countOf, formatCount, formatDate, formatFullDate, formatTime } from './dates.ts';
import { icon } from './icons.ts';
import { trackerLabel, waitingText } from './layout.ts';
import type { Prefs } from './prefs.ts';

type ImportRecord = {
  created_at: number;
  file_names: string;
  plays_added: number;
  superseded: number;
  range_start: number | null;
  range_end: number | null;
};

function importHistory(db: DatabaseSync, prefs: Prefs): string {
  const rows = db
    .prepare(
      'SELECT created_at, file_names, plays_added, superseded, range_start, range_end FROM imports ORDER BY created_at DESC, id DESC',
    )
    .all() as ImportRecord[];
  if (rows.length === 0) return '';
  const cells = rows.map((r) => {
    const names = JSON.parse(r.file_names) as string[];
    const range =
      r.range_start === null || r.range_end === null
        ? ''
        : `${formatFullDate(r.range_start, prefs)} – ${formatFullDate(r.range_end, prefs)}`;
    return {
      file: escapeHtml(names.length > 1 ? `${names[0]} and ${names.length - 1} more` : (names[0] ?? '')),
      date: escapeHtml(formatFullDate(r.created_at, prefs)),
      added: formatCount(r.plays_added, prefs),
      range: escapeHtml(range),
      replaced: formatCount(r.superseded, prefs),
    };
  });
  return `<div class="log-mobile">${cells
    .map(
      (c) => `<div class="log-mobile-row">
      <div class="log-mobile-top"><strong class="break-anywhere">${c.file}</strong><span class="meta-text tnum">${c.date}</span></div>
      <div class="log-mobile-bot secondary-text tnum"><span>${c.added} added</span><span>${c.range}</span><span>${c.replaced} replaced</span></div>
    </div>`,
    )
    .join('')}</div>
  <table class="data-table log-desktop">
    <thead><tr><th>File</th><th>Imported</th><th class="num">Plays added</th><th>Range covered</th><th class="num">Replaced</th></tr></thead>
    <tbody>${cells
      .map(
        (c) => `<tr><td class="break-anywhere">${c.file}</td><td class="tnum">${c.date}</td><td class="num tnum">${c.added}</td><td class="tnum">${c.range}</td><td class="num tnum">${c.replaced}</td></tr>`,
      )
      .join('')}</tbody>
  </table>`;
}

function trackerText(status: TrackerStatus, prefs: Prefs, now: number): string {
  const label = trackerLabel(status, now);
  if (label === 'disconnected') return 'Spotify disconnected. Reconnect to go on counting.';
  if (label === 'paused') return waitingText(status, prefs, now);
  if (status.lastPollAt === null) return 'Waiting for the first answer from Spotify.';
  if (label === 'stopped') {
    return `Tracker stopped at ${escapeHtml(formatTime(status.lastPollAt, prefs))}. Check the server.`;
  }
  const ago = Math.max(0, Math.round((now - status.lastPollAt) / 1000));
  return `Checking Spotify every 5 s while you play, every 30 s when idle. Last check <span data-last-check>${ago} s</span> ago.`;
}

function rateLimits(db: DatabaseSync, prefs: Prefs, now: number): string {
  const { count7d, longestWaitS, rows } = rateLimitSummary(db, now);
  const summary =
    count7d === 0
      ? 'No rate limits in the last 7 days'
      : `${countOf(count7d, 'rate limit', prefs)} in the last 7 days, longest wait ${formatCount(longestWaitS ?? 0, prefs)} s`;
  if (rows.length === 0) return `<p class="prose">${summary}</p>`;
  return `<p class="prose">${summary}</p>
  <table class="data-table">
    <thead><tr><th>Time</th><th>Endpoint</th><th>Reason</th><th class="num">Wait</th></tr></thead>
    <tbody>${rows
      .map(
        (r) => `<tr><td class="tnum">${escapeHtml(`${formatDate(r.at, prefs, now)} ${formatTime(r.at, prefs)}`)}</td><td class="break-anywhere">${escapeHtml(r.endpoint)}</td><td>${r.reason === 'QUOTA_EXCEEDED' ? 'Quota' : 'Rate limit'}</td><td class="num tnum">${r.retryAfterS === null ? '—' : `${formatCount(r.retryAfterS, prefs)} s`}</td></tr>`,
      )
      .join('')}</tbody>
  </table>`;
}

const DISPLAY = [
  { name: 'theme', label: 'Theme', options: [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']] },
  { name: 'clock', label: 'Clock', options: [['locale', 'Locale'], ['24', '24-hour'], ['12', '12-hour']] },
  { name: 'unit', label: 'Units', options: [['dhm', 'd h m'], ['hm', 'h m'], ['m', 'm']] },
] as const;

/** Buttons that each save one setting from 600px up; dropdowns, saved on change, on phones. */
function display(prefs: Prefs): string {
  const selects = DISPLAY.map(
    ({ name, label, options }) => `<label class="display-field"><span class="meta-text">${label}</span>
      <select class="select" name="${name}">${options
        .map(([value, text]) => `<option value="${value}"${prefs[name] === value ? ' selected' : ''}>${text}</option>`)
        .join('')}</select></label>`,
  ).join('');
  const buttons = DISPLAY.map(
    ({ name, label, options }) => `<div class="kv-row"><span>${label}</span>
      <div class="radio-group" role="group" aria-label="${label}">${options
        .map(([value, text]) => {
          const on = prefs[name] === value;
          return `<button name="${name}" value="${value}" aria-pressed="${on}" class="btn ${on ? 'btn-primary' : 'btn-secondary'}">${text}</button>`;
        })
        .join('')}</div></div>`,
  ).join('');
  return `<form method="post" action="/data/display" class="display-mobile mobile-only" data-autosave>${selects}</form>
    <form method="post" action="/data/display" class="desktop-only"><div class="kv-list">${buttons}</div></form>`;
}

export function dataPage(o: { db: DatabaseSync; cfg: Config; prefs: Prefs; status: TrackerStatus; now: number }): string {
  const { db, cfg, prefs, status, now } = o;
  const connected = status.state !== 'disconnected';
  return `<div class="page-single content">
    <h1 class="page-title">Data</h1>

    <section class="section" aria-labelledby="import-heading">
      <h2 id="import-heading" class="section-title">Import</h2>
      <div data-import-flow>
        <div class="drop-zone" role="button" tabindex="0" data-drop-zone>
          ${icon('upload')}
          <div class="drop-title">Drop your Spotify export here</div>
          <div class="secondary-text">The .zip, or Streaming_History_Audio_*.json files</div>
          <span class="btn btn-secondary">Choose files</span>
          <div class="zone-banner" role="alert" hidden data-zone-error></div>
        </div>
        <input type="file" hidden multiple accept=".zip,.json" data-file-input>
        <div data-import-step hidden></div>
      </div>
      <div data-swap="imports">${importHistory(db, prefs)}</div>
    </section>

    <section id="tracker" class="section" aria-labelledby="tracker-heading">
      <h2 id="tracker-heading" class="section-title">Tracker</h2>
      <p class="prose" data-swap="tracker">${trackerText(status, prefs, now)}</p>
    </section>

    <section class="section" aria-labelledby="spotify-heading">
      <h2 id="spotify-heading" class="section-title">Spotify</h2>
      <div class="kv-list">
        <div class="kv-row"><span class="secondary-text">${connected ? 'Connected' : 'Disconnected'}</span><a href="/login" class="btn btn-secondary">Reconnect</a></div>
        <div class="meta-text">Redirect URI</div>
        <div class="mono-box">${escapeHtml(cfg.redirectUri)}</div>
      </div>
    </section>

    <section class="section" aria-labelledby="rl-heading">
      <h2 id="rl-heading" class="section-title">Rate limits</h2>
      ${rateLimits(db, prefs, now)}
    </section>

    <section class="section" aria-labelledby="display-heading">
      <h2 id="display-heading" class="section-title">Display</h2>
      ${display(prefs)}
    </section>
  </div>`;
}
