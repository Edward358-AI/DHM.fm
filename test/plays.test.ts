import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Play } from '../src/db.ts';
import { finish, step, type Sample, type TrackSample, type TrackerState } from '../src/tracker/plays.ts';

function t(
  at: number,
  trackId: string,
  progressMs: number,
  isPlaying: boolean,
  durationMs = 200_000,
): TrackSample {
  return {
    at,
    trackId,
    trackName: `Track ${trackId}`,
    artistName: `Artist ${trackId}`,
    albumName: `Album ${trackId}`,
    artistIds: [`a_${trackId}`],
    isPlaying,
    progressMs,
    durationMs,
  };
}

function run(samples: Sample[]): { state: TrackerState; finished: Play[] } {
  let state: TrackerState = { current: null, lastAt: null };
  const finished: Play[] = [];
  for (const s of samples) {
    const out = step(state, s);
    state = out.state;
    finished.push(...out.finished);
  }
  return { state, finished };
}

test('continuous play counts wall time', () => {
  const { state, finished } = run([t(0, 'x', 0, true), t(5_000, 'x', 5_000, true), t(10_000, 'x', 10_000, true)]);
  assert.equal(finished.length, 0);
  assert.equal(state.current?.msPlayed, 10_000);
});

test('pause stops counting', () => {
  const { state } = run([
    t(0, 'x', 0, true),
    t(5_000, 'x', 3_000, false),
    t(10_000, 'x', 3_000, false),
    t(15_000, 'x', 5_000, true),
  ]);
  assert.equal(state.current?.msPlayed, 5_000);
});

test('seek forward counts wall time', () => {
  const { state } = run([t(0, 'x', 0, true), t(5_000, 'x', 60_000, true)]);
  assert.equal(state.current?.msPlayed, 5_000);
});

test('seek back stays one play', () => {
  const { state, finished } = run([t(0, 'x', 60_000, true), t(5_000, 'x', 30_000, true)]);
  assert.equal(finished.length, 0);
  assert.equal(state.current?.msPlayed, 5_000);
});

test('repeat-one restart splits plays', () => {
  const { state, finished } = run([t(0, 'x', 195_000, true), t(5_000, 'x', 2_000, true)]);
  assert.equal(finished.length, 1);
  // 5 s were left and it restarted by itself, so it played to its end.
  assert.equal(finished[0].msPlayed, 5_000);
  assert.equal(finished[0].endedAt, 5_000);
  assert.equal(state.current?.msPlayed, 2_000);
  assert.equal(state.current?.startedAt, 3_000);
});

test('a song on repeat that started over during a gap is a new play', () => {
  const { state, finished } = run([t(0, 'x', 190_000, true), t(60_000, 'x', 40_000, true)]);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].msPlayed, 10_000);
  assert.equal(state.current?.msPlayed, 40_000);
  assert.equal(state.current?.startedAt, 20_000);
});

test('seeking back during a gap stays one play', () => {
  const { finished } = run([t(0, 'x', 60_000, true), t(60_000, 'x', 30_000, true)]);
  assert.equal(finished.length, 0);
});

test('a crossfaded song counts to its natural end', () => {
  const { state, finished } = run([t(0, 'x', 190_000, true), t(5_000, 'y', 4_000, true)]);
  assert.equal(finished[0].msPlayed, 10_000);
  assert.equal(finished[0].endedAt, 10_000);
  assert.equal(state.current?.msPlayed, 4_000);
  assert.equal(state.current?.startedAt, 1_000);
});

test('a song skipped before its last 13 s counts only what played', () => {
  const { finished } = run([t(0, 'x', 180_000, true), t(5_000, 'y', 4_000, true)]);
  assert.equal(finished[0].msPlayed, 1_000);
  assert.equal(finished[0].endedAt, 1_000);
});

test('track change splits the gap', () => {
  const { state, finished } = run([t(0, 'x', 50_000, true), t(5_000, 'y', 3_000, true)]);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].trackId, 'x');
  assert.equal(finished[0].msPlayed, 2_000);
  assert.equal(finished[0].endedAt, 2_000);
  assert.equal(state.current?.trackId, 'y');
  assert.equal(state.current?.msPlayed, 3_000);
  assert.equal(state.current?.startedAt, 2_000);
});

test('big gap uses progress', () => {
  const r1 = run([t(0, 'x', 10_000, true), t(60_000, 'x', 40_000, true)]);
  assert.equal(r1.state.current?.msPlayed, 30_000);
  const r2 = run([t(0, 'x', 10_000, true), t(60_000, 'x', 70_000, true)]);
  assert.equal(r2.state.current?.msPlayed, 60_000);
});

test('stop finishes the play', () => {
  const { state, finished } = run([t(0, 'x', 100_000, true), { at: 5_000, trackId: null }]);
  assert.equal(state.current, null);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].msPlayed, 5_000);
  assert.equal(finished[0].endedAt, 5_000);
  assert.equal(finished[0].trackMs, 200_000);
  assert.equal(finished[0].source, 'live');
  assert.equal(finished[0].estimated, false);
});

test('first sample after startup starts at 0', () => {
  const { state } = run([t(0, 'x', 120_000, true)]);
  assert.equal(state.current?.msPlayed, 0);
  assert.equal(state.current?.startedAt, 0);
});

test('sample after idle uses progress', () => {
  const { state } = run([{ at: 0, trackId: null }, t(30_000, 'x', 12_000, true)]);
  assert.equal(state.current?.msPlayed, 12_000);
  assert.equal(state.current?.startedAt, 18_000);
});

test('finish converts current play to live Play', () => {
  const { state } = run([t(1_000, 'x', 0, true), t(6_000, 'x', 5_000, true)]);
  const play = finish(state.current!);
  assert.equal(play.source, 'live');
  assert.equal(play.endedAt, 6_000);
  assert.equal(play.trackMs, 200_000);
  assert.equal(play.estimated, false);
  assert.equal(play.msPlayed, 5_000);
  assert.equal(play.seenUntil, 6_000);
});

test('opening Spotify on a paused song counts nothing (pure)', () => {
  const { state, finished } = run([
    { at: 0, trackId: null },
    { at: 30_100, trackId: null },
    t(60_200, 'x', 100_000, false),
    t(65_200, 'x', 100_000, false),
    { at: 70_200, trackId: null },
  ]);
  assert.equal(state.current, null);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].msPlayed, 0);
});

test('a song paused overnight ends when it was paused (pure)', () => {
  const tStart = Date.parse('2026-12-20T23:00:00Z');
  const tPause = Date.parse('2026-12-20T23:03:00Z');
  const tNext = Date.parse('2026-12-21T08:00:00Z');
  const { state, finished } = run([
    t(tStart, 'x', 0, true),
    t(tPause, 'x', 180_000, false),
    t(tNext - 30_000, 'x', 180_000, false),
    t(tNext, 'y', 0, true),
  ]);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].endedAt, tPause);
  assert.equal(finished[0].seenUntil, tNext - 30_000);
  assert.equal(finished[0].msPlayed, 180_000);
  assert.equal(state.current?.trackId, 'y');
});
