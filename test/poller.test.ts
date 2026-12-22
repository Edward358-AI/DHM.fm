import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.ts';
import { NotConnected, RateLimited, type RecentItem } from '../src/spotify.ts';
import type { Sample, TrackSample } from '../src/tracker/plays.ts';
import { backstop, Poller, type TrackerSource } from '../src/tracker/poller.ts';

function sample(at: number, trackId: string, progressMs: number, isPlaying = true): TrackSample {
  return {
    at,
    trackId,
    trackName: `Track ${trackId}`,
    artistName: `Artist ${trackId}`,
    albumName: `Album ${trackId}`,
    artistIds: [`a_${trackId}`],
    isPlaying,
    progressMs,
    durationMs: 200_000,
  };
}

function recent(trackId: string, playedAt: number, durationMs = 200_000): RecentItem {
  return {
    trackId,
    trackName: `Track ${trackId}`,
    artistName: `Artist ${trackId}`,
    albumName: `Album ${trackId}`,
    artistIds: [`a_${trackId}`],
    durationMs,
    playedAt,
  };
}

test('finished plays are saved as live', async () => {
  const db = openDb(':memory:');
  const samples: Array<Sample | Error> = [
    sample(0, 'x', 0),
    sample(5_000, 'y', 3_000),
  ];
  const source: TrackerSource = {
    async currentlyPlaying() {
      const next = samples.shift();
      if (!next) throw new Error('empty');
      if (next instanceof Error) throw next;
      return next;
    },
    async recentlyPlayed() {
      return [];
    },
  };
  let now = 0;
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  now = 5_000;
  await poller.runOnce();

  const rows = db.prepare('SELECT track_id, source, track_ms, ms_played, estimated FROM plays').all() as Array<{
    track_id: string;
    source: string;
    track_ms: number | null;
    ms_played: number;
    estimated: number;
  }>;
  assert.deepEqual(
    rows.map((r) => ({ ...r })),
    [{ track_id: 'x', source: 'live', track_ms: 200_000, ms_played: 2_000, estimated: 0 }],
  );
  db.close();
});

test('polls every 5 s, slows to 30 s after 5 min idle', async () => {
  const db = openDb(':memory:');
  let now = 1_000_000;
  let nextSample: Sample = sample(now, 'x', 0, true);
  const source: TrackerSource = {
    async currentlyPlaying() {
      return { ...nextSample, at: now };
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);

  assert.equal(await poller.runOnce(), 5_000);
  now += 5_000;
  nextSample = { at: now, trackId: null };
  assert.equal(await poller.runOnce(), 5_000);

  now += 299_999;
  nextSample = { at: now, trackId: null };
  assert.equal(await poller.runOnce(), 5_000);

  now += 1;
  nextSample = { at: now, trackId: null };
  assert.equal(await poller.runOnce(), 30_000);

  now += 30_000;
  nextSample = sample(now, 'y', 0, true);
  assert.equal(await poller.runOnce(), 5_000);

  now += 5_000;
  nextSample = sample(now, 'y', 5_000, false);
  assert.equal(await poller.runOnce(), 5_000);
  now += 300_000;
  nextSample = sample(now, 'y', 5_000, false);
  assert.equal(await poller.runOnce(), 30_000);
  db.close();
});

test('backstop adds unmatched plays once', () => {
  const db = openDb(':memory:');
  const items = [recent('t1', 500_000, 180_000)];
  assert.equal(backstop(db, items, null), 1);
  assert.equal(backstop(db, items, null), 0);

  const row = db
    .prepare('SELECT track_id, source, estimated, ms_played, track_ms, started_at, ended_at FROM plays')
    .get() as {
    track_id: string;
    source: string;
    estimated: number;
    ms_played: number;
    track_ms: number | null;
    started_at: number;
    ended_at: number;
  };
  assert.deepEqual(
    { ...row },
    {
      track_id: 't1',
      source: 'backstop',
      estimated: 1,
      ms_played: 180_000,
      track_ms: 180_000,
      started_at: 320_000,
      ended_at: 500_000,
    },
  );
  db.close();
});

test('backstop ignores the in-progress play', async () => {
  const db = openDb(':memory:');
  let now = 100_000;
  const source: TrackerSource = {
    async currentlyPlaying() {
      return sample(now, 'x', 0, true);
    },
    async recentlyPlayed() {
      return [recent('x', 110_000)];
    },
  };
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plays').get()?.n, 0);
  db.close();
});

test('rate limit waits Retry-After', async () => {
  const db = openDb(':memory:');
  const now = 50_000;
  const source: TrackerSource = {
    async currentlyPlaying() {
      throw new RateLimited(12, false);
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  assert.equal(await poller.runOnce(), 12_000);
  assert.deepEqual(poller.status(), {
    state: 'rate-limited',
    quota: false,
    retryAt: 62_000,
    current: null,
    lastPollAt: 50_000,
  });
  db.close();
});

test('quota sets quota flag', async () => {
  const db = openDb(':memory:');
  const now = 50_000;
  const source: TrackerSource = {
    async currentlyPlaying() {
      throw new RateLimited(120, true);
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  assert.equal(await poller.runOnce(), 120_000);
  assert.equal(poller.status().state, 'rate-limited');
  assert.equal(poller.status().quota, true);
  assert.equal(poller.status().retryAt, 170_000);
  db.close();
});

test('NotConnected sets disconnected', async () => {
  const db = openDb(':memory:');
  const source: TrackerSource = {
    async currentlyPlaying() {
      throw new NotConnected();
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => 10_000);
  assert.equal(await poller.runOnce(), 30_000);
  assert.equal(poller.status().state, 'disconnected');
  db.close();
});

test('stop() saves the in-progress play', async () => {
  const db = openDb(':memory:');
  let now = 0;
  const source: TrackerSource = {
    async currentlyPlaying() {
      return sample(now, 'x', now, true);
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  now = 15_000;
  await poller.runOnce();
  await poller.stop();
  await poller.stop();

  const rows = db.prepare('SELECT track_id, ms_played, ended_at FROM plays').all() as Array<{
    track_id: string;
    ms_played: number;
    ended_at: number;
  }>;
  assert.deepEqual(
    rows.map((r) => ({ ...r })),
    [{ track_id: 'x', ms_played: 15_000, ended_at: 15_000 }],
  );
  db.close();
});
