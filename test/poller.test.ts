import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { insertPlay, openDb, setSetting, type Play } from '../src/db.ts';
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

test('backstop adds every play of a song on repeat', () => {
  const db = openDb(':memory:');
  // Spotify lists the newest first; a 9 s crossfade puts repeats of a 220 s song 211 s apart.
  const items = [3, 2, 1, 0].map((i) => recent('x', 1_000_000 + i * 211_000, 220_000));
  assert.equal(backstop(db, items, null), 4);
  assert.equal(backstop(db, items, null), 0);
  db.close();
});

test('backstop adds a repeat that was restarted partway', () => {
  const db = openDb(':memory:');
  const items = [recent('x', 1_060_000, 220_000), recent('x', 1_000_000, 220_000)];
  assert.equal(backstop(db, items, null), 2);
  assert.equal(backstop(db, items, null), 0);
  db.close();
});

test('backstop adds a missed repeat right before a tracked one', async () => {
  const db = openDb(':memory:');
  let now = 1_000_000;
  let cur: Sample = sample(now, 'x', 0);
  const source: TrackerSource = {
    async currentlyPlaying() {
      return cur;
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  now += 195_000;
  cur = sample(now, 'x', 195_000);
  await poller.runOnce();
  now += 5_000;
  cur = sample(now, 'y', 0);
  await poller.runOnce();

  const items = [recent('x', 1_200_000), recent('x', 1_009_000)];
  assert.equal(backstop(db, items, null), 1);
  const added = db.prepare("SELECT ended_at FROM plays WHERE source = 'backstop'").all();
  assert.deepEqual(added.map((r) => r.ended_at), [1_009_000]);
  db.close();
});

function estimates(db: ReturnType<typeof openDb>): Array<[string, number, number]> {
  const rows = db.prepare("SELECT * FROM plays WHERE source = 'backstop' ORDER BY ended_at").all();
  return rows.map((r) => [String(r.track_id), Number(r.started_at), Number(r.ms_played)]);
}

test('a skipped song is estimated at the time it had, not its full length', () => {
  const db = openDb(':memory:');
  backstop(db, [recent('y', 1_064_000, 350_000), recent('x', 1_000_000, 200_000)], null);
  assert.deepEqual(estimates(db), [['x', 800_000, 200_000], ['y', 1_000_000, 64_000]]);
  db.close();
});

test('a crossfaded song is still estimated in full', () => {
  const db = openDb(':memory:');
  backstop(db, [recent('y', 1_211_000, 220_000), recent('x', 1_000_000, 200_000)], null);
  assert.deepEqual(estimates(db), [['x', 800_000, 200_000], ['y', 991_000, 220_000]]);
  db.close();
});

test('an estimated play is at least 30 s, because Spotify lists nothing shorter', () => {
  const db = openDb(':memory:');
  backstop(db, [recent('y', 1_022_000, 220_000), recent('x', 1_000_000, 200_000)], null);
  assert.deepEqual(estimates(db), [['x', 800_000, 200_000], ['y', 992_000, 30_000]]);
  db.close();
});

test('an estimated play never overlaps the tracked play before it', () => {
  const db = openDb(':memory:');
  const live: Play = {
    trackId: 'x', trackName: 'x', artistName: 'a', albumName: 'b', artistIds: null, trackMs: 200_000,
    startedAt: 1_000_000, endedAt: 1_120_000, msPlayed: 120_000, source: 'live', estimated: false, seenUntil: 1_120_000,
  };
  insertPlay(db, live);
  backstop(db, [recent('y', 1_170_000)], null);
  assert.deepEqual(estimates(db), [['y', 1_120_000, 50_000]]);
  db.close();
});

function livePart(endedAt: number, msPlayed: number): Play {
  return {
    trackId: 'x', trackName: 'x', artistName: 'a', albumName: 'b', artistIds: null, trackMs: 200_000,
    startedAt: endedAt - msPlayed, endedAt, msPlayed, source: 'live', estimated: false, seenUntil: endedAt,
  };
}

test('a song finished after a break adds only the part not counted yet', () => {
  const db = openDb(':memory:');
  insertPlay(db, livePart(1_180_000, 180_000));
  const items = [recent('x', 8_000_000), recent('w', 900_000)];
  backstop(db, items, null);
  assert.deepEqual(livePlays(db).at(-1), ['x', 1_000_000, 8_000_000, 200_000]);
  assert.equal(livePlays(db).length, 2);
  assert.equal(backstop(db, items, null), 0);
  assert.equal(livePlays(db).length, 2);
  db.close();
});

test('the part added after a break is no longer than the time it had', () => {
  const db = openDb(':memory:');
  insertPlay(db, livePart(1_050_000, 50_000));
  backstop(db, [recent('x', 1_150_000)], null);
  assert.deepEqual(livePlays(db), [['x', 1_000_000, 1_150_000, 150_000]]);
  db.close();
});

test('a song left on pause and never finished adds nothing', () => {
  const db = openDb(':memory:');
  insertPlay(db, livePart(1_100_000, 100_000));
  const items = [recent('x', 8_000_000)];
  backstop(db, items, null);
  backstop(db, items, null);
  assert.deepEqual(livePlays(db), [['x', 1_000_000, 1_100_000, 100_000]]);
  db.close();
});

test('a missed play after a short skip of the same song counts in full', () => {
  const db = openDb(':memory:');
  insertPlay(db, livePart(1_010_000, 10_000));
  backstop(db, [recent('x', 8_000_000)], null);
  assert.deepEqual(livePlays(db), [['x', 1_000_000, 1_010_000, 10_000], ['x', 7_800_000, 8_000_000, 200_000]]);
  db.close();
});

test('a song Spotify lists twice is still two plays', () => {
  const db = openDb(':memory:');
  insertPlay(db, livePart(1_100_000, 100_000));
  backstop(db, [recent('x', 8_000_000), recent('x', 1_101_000)], null);
  assert.deepEqual(livePlays(db), [['x', 1_000_000, 1_100_000, 100_000], ['x', 7_800_000, 8_000_000, 200_000]]);
  db.close();
});

test('a full play Spotify lists late, or a rewound one, is not added again', () => {
  // Paused while it faded out, a song is listed once the next one plays on. A rewound one can be longer than the song.
  for (const msPlayed of [200_002, 300_000]) {
    const db = openDb(':memory:');
    insertPlay(db, livePart(1_300_000, msPlayed));
    const items = [recent('x', 1_455_000)];
    assert.equal(backstop(db, items, null), 0);
    assert.equal(backstop(db, items, null), 0);
    assert.deepEqual(livePlays(db), [['x', 1_300_000 - msPlayed, 1_300_000, msPlayed]]);
    db.close();
  }
});

test('a missed repeat after a full play is still added', () => {
  const db = openDb(':memory:');
  insertPlay(db, livePart(1_200_000, 200_000));
  assert.equal(backstop(db, [recent('x', 1_400_000), recent('x', 1_200_400)], null), 1);
  assert.deepEqual(livePlays(db), [['x', 1_000_000, 1_200_000, 200_000], ['x', 1_200_000, 1_400_000, 200_000]]);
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
    lastPollAt: null,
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

/** Runs one poll per sample on a fresh poller, as after a restart, and returns it still running. */
async function pollerWith(db: ReturnType<typeof openDb>, samples: Sample[]): Promise<Poller> {
  let now = samples[0].at;
  let cur = samples[0];
  const poller = new Poller(
    db,
    {
      async currentlyPlaying() {
        return cur;
      },
      async recentlyPlayed() {
        return [];
      },
    },
    () => now,
  );
  for (cur of samples) {
    now = cur.at;
    await poller.runOnce();
  }
  return poller;
}

function livePlays(db: ReturnType<typeof openDb>): Array<[string, number, number, number]> {
  const rows = db.prepare('SELECT * FROM plays ORDER BY ended_at').all();
  return rows.map((r) => [String(r.track_id), Number(r.started_at), Number(r.ended_at), Number(r.ms_played)]);
}

test('a restart mid-song leaves one play with nothing missing', async () => {
  const db = openDb(':memory:');
  const before = await pollerWith(db, [sample(0, 'x', 0), sample(15_000, 'x', 15_000)]);
  await before.stop();
  await before.stop();
  assert.deepEqual(livePlays(db), []);

  await pollerWith(db, [sample(18_000, 'x', 18_000), sample(23_000, 'y', 0)]);
  assert.deepEqual(livePlays(db), [['x', 0, 23_000, 23_000]]);
  db.close();
});

test('a song that ended during a restart counts to its end, and the next one from its start', async () => {
  const db = openDb(':memory:');
  const before = await pollerWith(db, [sample(0, 'x', 0), sample(190_000, 'x', 190_000)]);
  await before.stop();
  const after = await pollerWith(db, [sample(250_000, 'y', 45_000)]);
  assert.deepEqual(livePlays(db), [['x', 0, 200_000, 200_000]]);
  assert.equal(after.status().current?.startedAt, 205_000);
  assert.equal(after.status().current?.msPlayed, 45_000);
  db.close();
});

test('after more than 5 minutes off, the song is saved as it was', async () => {
  const db = openDb(':memory:');
  const before = await pollerWith(db, [sample(0, 'x', 0), sample(15_000, 'x', 15_000)]);
  await before.stop();
  const after = await pollerWith(db, [sample(315_001, 'x', 100_000)]);
  assert.deepEqual(livePlays(db), [['x', 0, 15_000, 15_000]]);
  assert.equal(after.status().current?.msPlayed, 0);
  db.close();
});

test('a song with blank answers in it is stored once, and shows up while it is blank', async () => {
  const db = openDb(':memory:');
  const blank = (at: number): Sample => ({ at, trackId: null });
  const poller = await pollerWith(db, [sample(0, 'x', 0), sample(15_000, 'x', 15_000), blank(20_000), blank(25_000)]);
  assert.deepEqual(livePlays(db), [['x', 0, 20_000, 20_000]]);

  // An update during the blank must not split it either.
  await poller.stop();
  await pollerWith(db, [blank(30_000), sample(35_000, 'x', 33_000), blank(40_000), sample(45_000, 'x', 43_000), sample(50_000, 'y', 0)]);
  assert.deepEqual(livePlays(db), [['x', 0, 50_000, 48_000]]);
  db.close();
});

test('logs when the position falls behind the clock while playing', async (ctx) => {
  const log = ctx.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  await pollerWith(db, [
    sample(0, 'x', 50_000), sample(5_000, 'x', 55_000), sample(10_000, 'x', 55_000), sample(15_000, 'x', 55_000, false), sample(20_000, 'x', 55_000),
  ]);
  assert.deepEqual(log.mock.calls.map((c) => c.arguments), [['Position went from 55.0 s to 55.0 s in 5.0 s: Track x']]);
  db.close();
});

/** Runs one check per answer, the last at 300 s, when Spotify's list has x ending at `playedAt`. Returns the log. */
async function missedLog(ctx: TestContext, answers: Array<[number, Sample | Error]>, playedAt: number): Promise<unknown[]> {
  const log = ctx.mock.method(console, 'log', () => {});
  ctx.mock.method(console, 'error', () => {});
  const db = openDb(':memory:');
  let now = 0;
  let answer: Sample | Error;
  const source: TrackerSource = {
    async currentlyPlaying() {
      if (answer instanceof Error) throw answer;
      return answer;
    },
    async recentlyPlayed() {
      return now >= 300_000 ? [recent('x', playedAt)] : [];
    },
  };
  const poller = new Poller(db, source, () => now);
  for ([now, answer] of answers) await poller.runOnce();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM plays WHERE source = 'backstop'").get()?.n, 1);
  db.close();
  return log.mock.calls.map((c) => c.arguments[0]);
}

test('logs what Spotify answered during a song live tracking missed', async (ctx) => {
  const blank = (at: number): [number, Sample] => [at, { at, trackId: null }];
  const lines = await missedLog(
    ctx,
    [blank(0), blank(100_000), [130_000, new Error('returned 502')], blank(160_000), [190_000, sample(190_000, 'y', 0, false)], blank(300_000)],
    290_000,
  );
  assert.deepEqual(lines, [
    "Missed live: Track x, ended 1970-01-01T00:04:50.000Z. Spotify's answers: nothing playing (2x), returned 502 (1x), paused on Track y (1x)",
  ]);
});

test('logs a missed song that had no checks at all', async (ctx) => {
  const lines = await missedLog(ctx, [[0, { at: 0, trackId: null }], [300_000, { at: 300_000, trackId: null }]], 290_000);
  assert.deepEqual(lines, ["Missed live: Track x, ended 1970-01-01T00:04:50.000Z. Spotify's answers: none"]);
});

test('does not log songs from before the tracker started', async (ctx) => {
  assert.deepEqual(await missedLog(ctx, [[300_000, { at: 300_000, trackId: null }]], 290_000), []);
});

/** Checks as often as the poller asks to, from `from` to `until`. Track y is on pause unless `answer` says otherwise. */
async function watch(
  db: ReturnType<typeof openDb>,
  until: number,
  list: (now: number) => RecentItem[],
  answer: (now: number) => Sample | Error = (now) => sample(now, 'y', 0, false),
  from = 0,
): Promise<void> {
  let now = from;
  const source: TrackerSource = {
    async currentlyPlaying() {
      const a = answer(now);
      if (a instanceof Error) throw a;
      return a;
    },
    async recentlyPlayed() {
      return list(now);
    },
  };
  const poller = new Poller(db, source, () => now);
  while (now <= until) now += Math.max(1, await poller.runOnce());
  await poller.stop();
}

const xEndsAt = (playedAt: number, listedAt = playedAt) => (now: number) => (now >= listedAt ? [recent('x', playedAt)] : []);

test('a listed play is not counted when every check during it said something else', async (ctx) => {
  const log = ctx.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  await watch(db, 7_200_000, xEndsAt(1_190_000));
  assert.deepEqual(livePlays(db), []);
  // Still not after a restart, when the answers from back then are gone.
  await watch(db, 7_800_000, xEndsAt(1_190_000), undefined, 7_230_000);
  assert.deepEqual(livePlays(db), []);
  assert.deepEqual(log.mock.calls.map((c) => c.arguments[0]), [
    "Not counted: Track x, ended 1970-01-01T00:19:50.000Z. Spotify's answers: paused on Track y (7x)",
  ]);
  db.close();
});

test('a play that shows up on the list late is still counted', async (ctx) => {
  ctx.mock.method(console, 'log', () => {});
  const db = openDb(':memory:');
  await watch(db, 3_600_000, xEndsAt(1_190_000, 2_400_000));
  assert.deepEqual(livePlays(db), [['x', 990_000, 1_190_000, 200_000]]);
  db.close();
});

test('a listed play is still counted when a check failed, or the song itself showed up', async (ctx) => {
  ctx.mock.method(console, 'log', () => {});
  ctx.mock.method(console, 'error', () => {});
  const during = (now: number) => now > 1_050_000 && now < 1_100_000;
  for (const odd of [() => new Error('returned 502'), (now: number) => sample(now, 'x', 0, false)]) {
    const db = openDb(':memory:');
    await watch(db, 3_600_000, xEndsAt(1_190_000), (now) => (during(now) ? odd(now) : sample(now, 'y', 0, false)));
    assert.deepEqual(livePlays(db), [['x', 990_000, 1_190_000, 200_000]]);
    db.close();
  }
});

test('the state saved by an older version still loads', async () => {
  const db = openDb(':memory:');
  const { artistIds, trackName, artistName, albumName, durationMs } = sample(0, 'x', 0);
  const current = {
    trackId: 'x', artistIds, trackName, artistName, albumName, durationMs,
    startedAt: 0, endedAt: 15_000, lastAt: 15_000, lastProgressMs: 15_000, lastPlaying: true, msPlayed: 15_000,
  };
  setSetting(db, 'tracker_state', JSON.stringify({ current, lastAt: 15_000 }));
  await pollerWith(db, [{ at: 20_000, trackId: null }, sample(25_000, 'x', 25_000), sample(30_000, 'y', 0)]);
  assert.deepEqual(livePlays(db), [['x', 0, 30_000, 30_000]]);
  db.close();
});

test('opening Spotify on a paused song counts nothing', async () => {
  const db = openDb(':memory:');
  let now = 0;
  const seq: Sample[] = [
    { at: 0, trackId: null },
    { at: 30_100, trackId: null },
    sample(60_200, 'x', 100_000, false),
    sample(65_200, 'x', 100_000, false),
    { at: 70_200, trackId: null },
  ];
  let idx = 0;
  const source: TrackerSource = {
    async currentlyPlaying() {
      return seq[idx++];
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  for (const s of seq) {
    now = s.at;
    await poller.runOnce();
  }
  await poller.stop();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM plays').get()?.n, 0);
  db.close();
});

test('a song paused overnight ends when it was paused', async () => {
  process.env.TZ = 'UTC';
  const { totals } = await import('../src/stats.ts');
  const db = openDb(':memory:');
  const tStart = Date.parse('2026-12-20T23:00:00Z');
  const tPause = Date.parse('2026-12-20T23:03:00Z');
  const tMorning = Date.parse('2026-12-21T08:00:00Z');
  let now = tStart;
  let cur: Sample = sample(tStart, 'x', 0, true);
  const source: TrackerSource = {
    async currentlyPlaying() {
      return cur;
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  now = tPause;
  cur = sample(tPause, 'x', 180_000, false);
  await poller.runOnce();
  now = tMorning - 30_000;
  cur = sample(now, 'x', 180_000, false);
  await poller.runOnce();
  now = tMorning;
  cur = sample(tMorning, 'y', 0, true);
  await poller.runOnce();

  const row = db.prepare('SELECT ended_at, ms_played, seen_until FROM plays WHERE track_id = ?').get('x') as {
    ended_at: number;
    ms_played: number;
    seen_until: number | null;
  };
  assert.deepEqual({ ...row }, { ended_at: tPause, ms_played: 180_000, seen_until: tMorning - 30_000 });
  assert.equal(totals(db, 'today', Date.parse('2026-12-21T09:00:00Z')).ms, 0);
  db.close();
});

test('a song paused overnight is not added again by the backstop', async () => {
  const db = openDb(':memory:');
  const tStart = Date.parse('2026-12-20T23:00:00Z');
  const tPause = Date.parse('2026-12-20T23:03:00Z');
  const tMorning = Date.parse('2026-12-21T08:00:00Z');
  let now = tStart;
  let cur: Sample = sample(tStart, 'x', 0, true);
  const source: TrackerSource = {
    async currentlyPlaying() {
      return cur;
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  now = tPause;
  cur = sample(tPause, 'x', 180_000, false);
  await poller.runOnce();
  now = tMorning - 30_000;
  cur = sample(now, 'x', 180_000, false);
  await poller.runOnce();
  now = tMorning;
  cur = sample(tMorning, 'y', 0, true);
  await poller.runOnce();

  assert.equal(backstop(db, [recent('x', tMorning)], null), 0);
  db.close();
});

test('backstop quota leaves live checks running', async () => {
  const db = openDb(':memory:');
  let now = 10_000;
  let liveCalls = 0;
  let recentCalls = 0;
  const source: TrackerSource = {
    async currentlyPlaying() {
      liveCalls++;
      return sample(now, 'x', 10_000, true);
    },
    async recentlyPlayed() {
      recentCalls++;
      throw new RateLimited(3600, true);
    },
  };
  const poller = new Poller(db, source, () => now);
  assert.equal(await poller.runOnce(), 5_000);
  assert.equal(poller.status().state, 'ok');
  now += 5_000;
  assert.equal(await poller.runOnce(), 5_000);
  assert.equal(liveCalls, 2);
  assert.equal(recentCalls, 1);
  db.close();
});

test('live quota keeps the backstop running', async () => {
  const db = openDb(':memory:');
  let now = 10_000;
  let liveCalls = 0;
  let recentCalls = 0;
  const source: TrackerSource = {
    async currentlyPlaying() {
      liveCalls++;
      throw new RateLimited(3600, true);
    },
    async recentlyPlayed() {
      recentCalls++;
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  assert.equal(await poller.runOnce(), 300_000);
  assert.equal(poller.status().state, 'rate-limited');
  assert.equal(poller.status().quota, true);
  now += 300_000;
  assert.equal(await poller.runOnce(), 300_000);
  assert.equal(liveCalls, 1);
  assert.equal(recentCalls, 2);
  db.close();
});

test('plain rate limit pauses both', async () => {
  const db = openDb(':memory:');
  let now = 10_000;
  let liveCalls = 0;
  let recentCalls = 0;
  const source: TrackerSource = {
    async currentlyPlaying() {
      liveCalls++;
      throw new RateLimited(12, false);
    },
    async recentlyPlayed() {
      recentCalls++;
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  assert.equal(await poller.runOnce(), 12_000);
  assert.equal(liveCalls, 1);
  assert.equal(recentCalls, 0);

  now += 12_000;
  let live2 = 0;
  let recent2 = 0;
  const source2: TrackerSource = {
    async currentlyPlaying() {
      live2++;
      return sample(now, 'x', 0, true);
    },
    async recentlyPlayed() {
      recent2++;
      throw new RateLimited(20, false);
    },
  };
  const p2 = new Poller(db, source2, () => now);
  assert.equal(await p2.runOnce(), 20_000);
  assert.equal(p2.status().state, 'rate-limited');
  assert.equal(p2.status().quota, false);
  now += 5_000;
  assert.equal(await p2.runOnce(), 15_000);
  assert.equal(live2, 1);
  assert.equal(recent2, 1);
  db.close();
});

test('lastPollAt stays at the last answer', async () => {
  const db = openDb(':memory:');
  let now = 10_000;
  let fail = false;
  const source: TrackerSource = {
    async currentlyPlaying() {
      if (fail) throw new Error('network timeout');
      return sample(now, 'x', 0, true);
    },
    async recentlyPlayed() {
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  await poller.runOnce();
  assert.equal(poller.status().lastPollAt, 10_000);

  fail = true;
  for (let i = 0; i < 20; i++) {
    now += 30_000;
    await poller.runOnce();
  }
  assert.equal(poller.status().lastPollAt, 10_000);
  db.close();
});

test('an outage retries every 30 s and catches up as soon as it ends', async () => {
  const db = openDb(':memory:');
  let now = 10_000;
  let fail = true;
  let recentCalls = 0;
  const source: TrackerSource = {
    async currentlyPlaying() {
      if (fail) throw new Error('network down');
      return sample(now, 'x', 0, true);
    },
    async recentlyPlayed() {
      recentCalls++;
      return [];
    },
  };
  const poller = new Poller(db, source, () => now);
  for (let i = 0; i < 20; i++) {
    assert.equal(await poller.runOnce(), 30_000);
    now += 30_000;
  }
  assert.equal(recentCalls, 0);

  fail = false;
  assert.equal(await poller.runOnce(), 5_000);
  assert.equal(recentCalls, 1);
  db.close();
});
