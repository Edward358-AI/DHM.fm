import type { Prefs } from './prefs.ts';

// Making an Intl formatter is slow, and a track page can need thousands of dates.
const formats = new Map<string, Intl.DateTimeFormat>();

export function formatWith(ts: number, locale: string, options: Intl.DateTimeFormatOptions): string {
  const key = locale + JSON.stringify(options);
  let format = formats.get(key);
  if (!format) formats.set(key, (format = new Intl.DateTimeFormat(locale, options)));
  return format.format(ts);
}

export function is12Hour(prefs: Prefs): boolean {
  if (prefs.clock !== 'locale') return prefs.clock === '12';
  return new Intl.DateTimeFormat(prefs.locale, { hour: 'numeric' }).resolvedOptions().hour12 === true;
}

export function formatTime(ts: number, prefs: Prefs): string {
  return formatWith(
    ts,
    prefs.locale,
    is12Hour(prefs)
      ? { hour: 'numeric', minute: '2-digit', hour12: true }
      : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  );
}

const sameYear = (a: number, b: number) => new Date(a).getFullYear() === new Date(b).getFullYear();

export function formatFullDate(ts: number, prefs: Prefs): string {
  return formatWith(ts, prefs.locale, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDate(ts: number, prefs: Prefs, now: number): string {
  if (!sameYear(ts, now)) return formatFullDate(ts, prefs);
  return formatWith(ts, prefs.locale, { month: 'short', day: 'numeric' });
}

/** `Nov 2 to Dec 14, 2026`, `Dec 28, 2025 to Jan 3, 2026`, or one date. */
export function formatDateRange(from: number, to: number, prefs: Prefs): string {
  const end = formatFullDate(to, prefs);
  const start = formatFullDate(from, prefs);
  if (start === end) return end;
  return `${formatDate(from, prefs, to)} to ${end}`;
}

export function startOfDay(ts: number, addDays = 0): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays).getTime();
}

export function dayHeading(ts: number, prefs: Prefs, now: number): string {
  const day = startOfDay(ts);
  if (day === startOfDay(now)) return 'Today';
  if (day === startOfDay(now, -1)) return 'Yesterday';
  return formatWith(ts, prefs.locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    ...(sameYear(ts, now) ? {} : { year: 'numeric' }),
  });
}

export function formatCount(n: number, prefs: Prefs): string {
  return n.toLocaleString(prefs.locale);
}

/** `1 stream`, `2,431 streams` */
export function countOf(n: number, word: string, prefs: Prefs): string {
  return `${formatCount(n, prefs)} ${word}${n === 1 ? '' : 's'}`;
}

/** `2026-12-21`, the form date inputs and `?from=` use. */
export function isoDay(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Local midnight of an `isoDay`, or null if there is no such day. Spotify started in 2006. */
export function parseIsoDay(text: string | null | undefined): number | null {
  const m = /^(20\d\d)-(\d\d)-(\d\d)$/.exec(text ?? '');
  if (!m) return null;
  const ts = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return isoDay(ts) === m[0] ? ts : null;
}
