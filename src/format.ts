export { formatClock } from '../public/js/format.js';

/** How totals are written: `2d 4h 13m`, `52h 13m` or `3,133m`. */
export type Unit = 'dhm' | 'hm' | 'm';

export function formatDhm(ms: number, unit: Unit = 'dhm', locale = 'en-US'): string {
  const safe = Math.max(0, ms);
  if (safe === 0) return '0m';
  const totalMin = Math.floor(safe / 60_000);
  if (totalMin === 0) return '<1m';
  const count = (n: number) => n.toLocaleString(locale);
  if (unit === 'm') return `${count(totalMin)}m`;
  const m = totalMin % 60;
  const totalHours = Math.floor(totalMin / 60);
  if (totalHours === 0) return `${m}m`;
  if (unit === 'hm' || totalHours < 24) return `${count(totalHours)}h ${m}m`;
  return `${count(Math.floor(totalHours / 24))}d ${totalHours % 24}h ${m}m`;
}

/** The same total in words, for screen readers. */
export function spokenDhm(ms: number, unit: Unit = 'dhm'): string {
  const totalMin = Math.floor(Math.max(0, ms) / 60_000);
  const say = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (unit === 'm') return say(totalMin, 'minute');
  const minutes = say(totalMin % 60, 'minute');
  const totalHours = Math.floor(totalMin / 60);
  if (unit === 'hm') return `${say(totalHours, 'hour')}, ${minutes}`;
  return `${say(Math.floor(totalHours / 24), 'day')}, ${say(totalHours % 24, 'hour')}, ${minutes}`;
}

export function formatPct(pct: number): string {
  // Round the size, not the signed value, so −6.25 and +6.25 round the same way.
  const size = Math.round(Math.abs(pct) * 10) / 10;
  if (size === 0) return '0.0%';
  return `${pct < 0 ? '\u2212' : '+'}${size.toFixed(1)}%`;
}

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}
