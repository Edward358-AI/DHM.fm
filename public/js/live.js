import { formatClock } from './format.js';
import { drawnState, onSwap, refresh, setOffline } from './page.js';

const POLL_MS = 5000;

/**
 * Where the song is by now, going by the last check.
 * @param {{ isPlaying: boolean, progressMs: number, durationMs: number, at: number }} np
 * @param {number} now server time
 */
export function interpolateProgress(np, now) {
  const elapsed = np.isPlaying ? Math.max(0, now - np.at) : 0;
  return Math.min(np.durationMs, np.progressMs + elapsed);
}

/** Whether the total on the page has gained a whole minute since it was drawn. */
export function minuteCompleted(totalMs, countedThen, countedNow) {
  return Math.floor((totalMs + countedNow - countedThen) / 60_000) > Math.floor(totalMs / 60_000);
}

let live;
let clockOffset = 0;

function paint() {
  if (document.body.classList.contains('is-offline')) return;
  const now = Date.now() + clockOffset;
  const check = document.querySelector('[data-last-check]');
  if (check && live.lastPollAt !== null) {
    check.textContent = `${Math.max(0, Math.round((now - live.lastPollAt) / 1000))} s`;
  }
  const np = live.nowPlaying;
  if (!np) return;
  const position = interpolateProgress(np, now);
  for (const el of document.querySelectorAll('[data-np-pos]')) el.textContent = formatClock(position);
  for (const el of document.querySelectorAll('[data-np-fill]')) {
    el.style.transform = `scaleX(${position / Math.max(1, np.durationMs)})`;
  }
  const counted = document.querySelector('[data-np-counted]');
  if (counted) counted.textContent = formatClock(np.countedMs + position - np.progressMs);
}

function markFavicon() {
  const link = document.querySelector('link[rel="icon"]');
  const end = encodeURIComponent('</svg>');
  const dot = encodeURIComponent('<circle cx="26" cy="6" r="5" fill="#F2A53A"/>');
  link.href = link.href.replace(dot, '').replace(end, (live.label === 'live' ? dot : '') + end);
}

/** The parts of the state that change how a page looks. Progress isn't one: `paint` handles it. */
const look = (s) =>
  JSON.stringify([s.label, s.retryAt, s.quota, s.latestPlayId, s.day, s.nowPlaying?.trackId, s.nowPlaying?.isPlaying]);

async function check() {
  const res = await fetch('/api/live', { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${res.status} from /api/live`);
  live = await res.json();
  clockOffset = live.now - Date.now();
  setOffline(false);

  const drawn = drawnState();
  const counter = document.querySelector('[data-counter][data-live]');
  const rolled =
    counter && minuteCompleted(Number(counter.dataset.total), drawn.nowPlaying.countedMs, live.nowPlaying?.countedMs ?? 0);
  if (rolled || look(drawn) !== look(live)) {
    await refresh({ quiet: true, rollMs: 480, songEnded: live.latestPlayId !== drawn.latestPlayId });
    if (live.nowPlaying && live.nowPlaying.trackId !== drawn.nowPlaying?.trackId && document.querySelector('.np-title')) {
      document.querySelector('[data-announce]').textContent = live.nowPlaying.trackName;
    }
  }
  markFavicon();
  paint();
}

let timer;
async function loop() {
  clearTimeout(timer);
  try {
    await check();
  } catch {
    setOffline(true);
  }
  clearTimeout(timer);
  timer = setTimeout(loop, POLL_MS);
}

function start() {
  live = drawnState();
  clockOffset = live.now - Date.now();
  markFavicon();
  paint();
  onSwap(paint);
  setInterval(paint, 1000);
  timer = setTimeout(loop, POLL_MS);
  // A phone stops timers in the background: catch up as soon as the page is looked at again.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loop();
  });
}

if (typeof document !== 'undefined') start();
