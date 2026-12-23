// Shared: the browser loads this file, and src/format.ts re-exports it for the server.

/**
 * One play, a track length or a position: `3:42`, `1:02:05`.
 * @param {number} ms
 * @returns {string}
 */
export function formatClock(ms) {
  const totalSec = Math.floor(Math.max(0, ms) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const ss = String(totalSec % 60).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}
