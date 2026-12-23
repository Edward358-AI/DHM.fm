import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import type { IncomingMessage } from 'node:http';
import { formatDhm } from '../src/format.ts';
import { dayHeading, formatCount, formatDate, formatTime } from '../src/web/dates.ts';
import { trackerLabel } from '../src/web/layout.ts';
import { readPrefs, type Prefs } from '../src/web/prefs.ts';
import { current, idle, NOW } from './helpers.ts';

const prefs: Prefs = { theme: 'system', clock: '24', locale: 'en-US', unit: 'dhm' };
const at = (iso: string) => Date.parse(iso);

test('day headings', () => {
  assert.equal(dayHeading(at('2026-12-21T00:00:00Z'), prefs, NOW), 'Today');
  assert.equal(dayHeading(at('2026-12-20T23:59:59Z'), prefs, NOW), 'Yesterday');
  assert.equal(dayHeading(at('2026-12-17T12:00:00Z'), prefs, NOW), 'Thursday, Dec 17');
  assert.equal(dayHeading(at('2025-12-17T12:00:00Z'), prefs, NOW), 'Wednesday, Dec 17, 2025');
  assert.equal(formatDate(at('2026-12-17T12:00:00Z'), prefs, NOW), 'Dec 17');
  assert.equal(formatDate(at('2025-12-17T12:00:00Z'), prefs, NOW), 'Dec 17, 2025');
});

test('12-hour and 24-hour clock', () => {
  const t = at('2026-12-21T14:02:00Z');
  assert.equal(formatTime(t, prefs), '14:02');
  assert.equal(formatTime(at('2026-12-21T00:05:00Z'), prefs), '00:05');
  assert.match(formatTime(t, { ...prefs, clock: '12' }), /^2:02\sPM$/);
  assert.match(formatTime(t, { ...prefs, clock: 'locale' }), /^2:02\sPM$/);
  assert.equal(formatTime(t, { ...prefs, clock: 'locale', locale: 'de-DE' }), '14:02');
});

test('counts and totals use thousands separators, and totals follow the unit', () => {
  assert.equal(formatCount(2431, prefs), '2,431');
  assert.equal(formatDhm(187_980_000, 'hm'), '52h 13m');
  assert.equal(formatDhm(187_980_000, 'm'), '3,133m');
  assert.equal(formatDhm(3943 * 3_600_000 + 20 * 60_000, 'hm'), '3,943h 20m');
  assert.equal(formatDhm(30_000, 'm'), '<1m');
});

test('prefs come from cookies, and nonsense falls back', () => {
  const read = (headers: Record<string, string>) => readPrefs({ headers } as unknown as IncomingMessage);
  assert.deepEqual(read({}), { theme: 'system', clock: 'locale', locale: 'en-US', unit: 'dhm' });
  assert.deepEqual(
    read({ cookie: 'dhm_theme=dark; dhm_clock=12; dhm_unit=hm', 'accept-language': 'zh-TW,en;q=0.8' }),
    { theme: 'dark', clock: '12', locale: 'zh-TW', unit: 'hm' },
  );
  assert.deepEqual(read({ cookie: 'dhm_theme="><script>; dhm_unit=%', 'accept-language': '*' }), {
    theme: 'system',
    clock: 'locale',
    locale: 'en-US',
    unit: 'dhm',
  });
});

test('trackerLabel', () => {
  assert.equal(trackerLabel({ ...idle(), current: current() }, NOW), 'live');
  assert.equal(trackerLabel({ ...idle(), current: current({ lastPlaying: false }) }, NOW), 'idle');
  assert.equal(trackerLabel(idle(), NOW), 'idle');
  assert.equal(trackerLabel({ ...idle(), state: 'rate-limited', retryAt: NOW + 5000 }, NOW), 'paused');
  assert.equal(trackerLabel({ ...idle(), lastPollAt: NOW - 121_000, current: current() }, NOW), 'stopped');
  assert.equal(trackerLabel({ ...idle(), state: 'disconnected', lastPollAt: null }, NOW), 'disconnected');
});
