import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, formatClock, formatDhm, formatPct } from '../src/format.ts';

test('formatDhm', () => {
  assert.equal(formatDhm(0), '0m');
  assert.equal(formatDhm(59_999), '<1m');
  assert.equal(formatDhm(60_000), '1m');
  assert.equal(formatDhm(3_600_000), '1h 0m');
  assert.equal(formatDhm(3_660_000), '1h 1m');
  assert.equal(formatDhm(86_400_000 + 13 * 60_000), '1d 0h 13m');
  assert.equal(formatDhm(187_980_000), '2d 4h 13m');
});

test('formatClock', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(222_000), '3:42');
  assert.equal(formatClock(3_725_000), '1:02:05');
});

test('formatPct uses a true minus and one decimal', () => {
  assert.equal(formatPct(-0.8), '\u22120.8%');
  assert.equal(formatPct(1.24), '+1.2%');
  assert.equal(formatPct(0), '0.0%');
  assert.equal(formatPct(-0.04), '0.0%');
  assert.equal(formatPct(-6.25), '\u22126.3%');
  assert.equal(formatPct(6.25), '+6.3%');
  assert.equal(formatPct(-0.01), '0.0%');
});

test('escapeHtml', () => {
  assert.equal(escapeHtml(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
});
