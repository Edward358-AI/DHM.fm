import { escapeHtml } from '../format.ts';
import type { TrackerStatus } from '../tracker/poller.ts';
import { formatTime, is12Hour } from './dates.ts';
import { icon } from './icons.ts';
import type { Prefs } from './prefs.ts';

const SILENT_AFTER_MS = 120_000;

export type TrackerLabel = 'live' | 'idle' | 'paused' | 'stopped' | 'disconnected';

export function trackerLabel(status: TrackerStatus, now: number): TrackerLabel {
  if (status.state === 'disconnected') return 'disconnected';
  if (status.state === 'rate-limited') return 'paused';
  if (status.lastPollAt !== null && now - status.lastPollAt > SILENT_AFTER_MS) return 'stopped';
  return status.current?.lastPlaying ? 'live' : 'idle';
}

const PILL_TEXT: Record<TrackerLabel, string> = {
  live: 'Live',
  idle: 'Idle',
  paused: 'Paused by Spotify',
  stopped: 'Tracker stopped',
  disconnected: 'Disconnected',
};

/** The sentence for a tracker that is waiting on Spotify. Also shown under Data, Tracker. */
export function waitingText(status: TrackerStatus, prefs: Prefs, now: number): string {
  const time = escapeHtml(formatTime(status.retryAt ?? now, prefs));
  return status.quota
    ? `Spotify's quota is used up for now. Tracking resumes at ${time}; plays in between will be filled in from recent plays.`
    : `Spotify asked DHM.fm to wait. Checking again at ${time}.`;
}

function banner(status: TrackerStatus, label: TrackerLabel, prefs: Prefs, now: number): string {
  let text = '';
  let action = '';
  if (label === 'disconnected') {
    text = 'Spotify disconnected.';
    action = '<a href="/login" class="btn btn-secondary">Reconnect</a>';
  } else if (label === 'paused') {
    text = waitingText(status, prefs, now);
  } else {
    return '';
  }
  return `<div class="banner${action ? ' banner--error' : ''}" role="status"><div class="banner-inner">
    ${icon('alert-circle')}<span class="banner-text">${text}</span>${action}
  </div></div>`;
}

const FAVICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#090B10"/><text x="16" y="21" text-anchor="middle" font-family="sans-serif" font-weight="600" font-size="11" fill="#F1E9D8">dhm</text></svg>',
)}`;

function documentHtml(o: { title: string; prefs: Prefs; now: number; body: string; scripts: string[]; live?: unknown }): string {
  const { theme } = o.prefs;
  const themeColor = (scheme: 'dark' | 'light', media: string) =>
    `<meta name="theme-color" content="${scheme === 'dark' ? '#0F1218' : '#F4F5F7'}"${media}>`;
  const themeColors =
    theme === 'system'
      ? themeColor('dark', ' media="(prefers-color-scheme: dark)"') +
        themeColor('light', ' media="(prefers-color-scheme: light)"')
      : themeColor(theme, '');
  return `<!doctype html>
<html lang="en"${theme === 'system' ? '' : ` data-theme="${theme}"`}${is12Hour(o.prefs) ? ' data-clock="12"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${themeColors}
<title>${escapeHtml(o.title)}</title>
<link rel="icon" href="${FAVICON}">
<link rel="stylesheet" href="/css/app.css">
${o.scripts.map((s) => `<script type="module" src="/js/${s}.js"></script>`).join('\n')}
</head>
<body data-rendered-time="${escapeHtml(formatTime(o.now, o.prefs))}"${o.live === undefined ? '' : ` data-live-state="${escapeHtml(JSON.stringify(o.live))}"`}>
${o.body}
</body>
</html>`;
}

const SOURCE_SHEET = `<dialog class="sheet" id="source-sheet" aria-labelledby="source-sheet-title">
  <h2 id="source-sheet-title" class="section-title">Listening sources</h2>
  <div class="sheet-list">
    <div class="sheet-item"><strong>Live</strong><span class="secondary-text">Counted second by second while the song played.</span></div>
    <div class="sheet-item"><strong>Import</strong><span class="secondary-text">From your Spotify export, which replaces anything DHM counted for the same days.</span></div>
    <div class="sheet-item"><strong>Estimated</strong><span class="secondary-text">Found in Spotify's recent plays after live tracking missed it. Counted as the full song length, or less if there wasn't time to play it all.</span></div>
  </div>
  <form method="dialog"><button class="btn btn-secondary">Close</button></form>
</dialog>`;

const NAV = [
  { key: 'listening', label: 'Listening', href: '/', icon: 'audio-lines' },
  { key: 'accuracy', label: 'Accuracy', href: '/accuracy', icon: 'gauge' },
  { key: 'data', label: 'Data', href: '/data', icon: 'database' },
] as const;

export type Layout = {
  title: string;
  tab: 'listening' | 'accuracy' | 'data' | null;
  prefs: Prefs;
  status: TrackerStatus;
  now: number;
  body: string;
  scripts?: string[];
  narrow?: boolean;
  backLink?: boolean;
  /** From `liveState`. */
  live: unknown;
};

export function layout(o: Layout): string {
  const label = trackerLabel(o.status, o.now);
  const current = (key: string) => (o.tab === key ? ' aria-current="page"' : '');
  const links = NAV.map((n) => `<a href="${n.href}"${current(n.key)}>${n.label}</a>`).join('');
  const tabs = NAV.map((n) => `<a href="${n.href}"${current(n.key)}>${icon(n.icon)}<span>${n.label}</span></a>`).join('');
  const dot = label === 'live' ? '<span class="dot dot--amber" aria-hidden="true"></span>' : '';
  return documentHtml({
    title: o.title === 'DHM.fm' ? o.title : `${o.title} – DHM.fm`,
    prefs: o.prefs,
    now: o.now,
    live: o.live,
    scripts: ['live', ...(o.scripts ?? [])],
    body: `<div class="shell">
  <header class="topbar">
    <div class="topbar-inner">
      <a href="/" class="brand">DHM.fm</a>
      <nav class="topnav" aria-label="Primary">${links}</nav>
      <a href="/data#tracker" class="tracker-pill" data-swap="pill">${dot}<span>${PILL_TEXT[label]}</span></a>
    </div>
  </header>
  <div class="banner" role="status" data-offline hidden><div class="banner-inner">${icon('wifi-off')}<span class="banner-text">Offline. Showing data from <span data-offline-time></span>.</span></div></div>
  <div data-swap="banner">${banner(o.status, label, o.prefs, o.now)}</div>
  <main class="main${o.narrow ? ' main--narrow' : ''}">
    ${o.backLink ? `<a href="/" class="back-link">${icon('chevron-left')}<span>Listening</span></a>` : ''}
    ${o.body}
  </main>
  <nav class="tabbar" aria-label="Primary">${tabs}</nav>
</div>
<div class="sr-only" aria-live="polite" data-announce></div>
${SOURCE_SHEET}`,
  });
}

/** A page with no navigation: first run, and login problems. */
export function plainPage(title: string, body: string, prefs: Prefs, now: number): string {
  return documentHtml({
    title: `${title} – DHM.fm`,
    prefs,
    now,
    scripts: [],
    body: `<div class="shell">
  <header class="topbar"><div class="topbar-inner"><a href="/" class="brand">DHM.fm</a></div></header>
  <main class="connect-wrap"><h1 class="page-title">${title}</h1>${body}</main>
</div>`,
  });
}

export function connectPage(redirectUri: string, prefs: Prefs, now: number): string {
  return plainPage(
    'Connect Spotify to start counting',
    `<p class="prose">DHM.fm reads what you play through your own Spotify app. Your listening data stays on this server.</p>
    <a href="/login" class="btn btn-primary">Connect Spotify</a>
    <p class="meta-text break-anywhere">Redirect URI in use: ${escapeHtml(redirectUri)}</p>`,
    prefs,
    now,
  );
}
