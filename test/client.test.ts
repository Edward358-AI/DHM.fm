import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpolateProgress, minuteCompleted } from '../public/js/live.js';

const np = { isPlaying: true, progressMs: 100_000, durationMs: 200_000, at: 1_000_000, countedMs: 90_000 };

test('interpolateProgress caps at duration and holds when paused', () => {
  assert.equal(interpolateProgress(np, 1_003_000), 103_000);
  assert.equal(interpolateProgress(np, 1_500_000), 200_000);
  assert.equal(interpolateProgress(np, 999_000), 100_000);
  assert.equal(interpolateProgress({ ...np, isPlaying: false }, 1_003_000), 100_000);
});

test('minuteCompleted compares what was counted since the page was drawn', () => {
  assert.equal(minuteCompleted(3_595_000, 90_000, 94_000), false);
  assert.equal(minuteCompleted(3_595_000, 90_000, 95_000), true);
  assert.equal(minuteCompleted(3_600_000, 90_000, 90_000), false);
});
