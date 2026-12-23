import { RANGES, type DateRange, type Range } from '../stats.ts';
import { formatDateRange, parseIsoDay } from './dates.ts';
import { oneOf, type Prefs } from './prefs.ts';

export type RangeKey = Range | 'custom';

export const RANGE_LABELS: Record<RangeKey, { label: string; short: string; caption: string; spoken: string }> = {
  today: { label: 'Today', short: 'Today', caption: 'Today', spoken: 'today' },
  '7d': { label: '7 days', short: '7d', caption: 'Last 7 days', spoken: 'in the last 7 days' },
  '30d': { label: '30 days', short: '30d', caption: 'Last 30 days', spoken: 'in the last 30 days' },
  '12m': { label: '12 months', short: '12m', caption: 'Last 12 months', spoken: 'in the last 12 months' },
  all: { label: 'All time', short: 'All', caption: 'All time', spoken: 'all time' },
  custom: { label: 'Custom', short: 'Custom', caption: 'Custom…', spoken: '' },
};

export const RANGE_KEYS = [...RANGES, 'custom'] as RangeKey[];

export function rangeKey(range: Range | DateRange): RangeKey {
  return typeof range === 'string' ? range : 'custom';
}

export function rangeCaption(range: Range | DateRange, prefs: Prefs): string {
  return typeof range === 'string' ? RANGE_LABELS[range].caption : formatDateRange(range.from, range.to, prefs);
}

export function rangeSpoken(range: Range | DateRange, prefs: Prefs): string {
  return typeof range === 'string' ? RANGE_LABELS[range].spoken : rangeCaption(range, prefs);
}

function customRange(from: string | null | undefined, to: string | null | undefined): DateRange | undefined {
  const a = parseIsoDay(from);
  const b = parseIsoDay(to);
  return a !== null && b !== null && a <= b ? { from: a, to: b } : undefined;
}

/** A range as the cookie keeps it: `30d`, or `2026-11-01_2026-12-14`. */
export function savedRange(cookie: string | undefined): Range | DateRange {
  return oneOf(RANGES, cookie) ?? customRange(...((cookie ?? '').split('_') as [string, string?])) ?? '30d';
}

/** `?range=` when the address has one, otherwise the last one picked. */
export function rangeFrom(query: URLSearchParams, cookie: string | undefined): Range | DateRange {
  const key = query.get('range');
  if (key === null) return savedRange(cookie);
  if (key === 'custom') return customRange(query.get('from'), query.get('to')) ?? '30d';
  return oneOf(RANGES, key) ?? '30d';
}
