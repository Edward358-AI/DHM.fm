import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { insertPlay, openDb } from '../src/db.ts';
import {
  albumPage,
  artistPage,
  buckets,
  bucketUnit,
  dayTotals,
  latestPlay,
  pendingMs,
  rangeStart,
  RANGES,
  recentPlays,
  topAlbums,
  topArtists,
  topTracks,
  totals,
  trackPage,
  trackPlays,
} from '../src/stats.ts';

function addPlay(
  db: ReturnType<typeof openDb>,
  o: {
    trackId: string;
    trackName?: string;
    artistName?: string;
    albumName?: string;
    trackMs?: number | null;
    endedAt: number;
    msPlayed: number;
    source?: 'live' | 'backstop' | 'import';
    supersededBy?: number | null;
  },
) {
  insertPlay(db, {
    trackId: o.trackId,
    trackName: o.trackName ?? `Track ${o.trackId}`,
    artistName: o.artistName ?? 'Mira Okafor',
    albumName: o.albumName ?? 'Glass Harbor',
    artistIds: null,
    trackMs: o.trackMs === undefined ? 200_000 : o.trackMs,
    startedAt: o.endedAt - o.msPlayed,
    endedAt: o.endedAt,
    msPlayed: o.msPlayed,
    source: o.source ?? 'live',
    estimated: (o.source ?? 'live') === 'backstop',
    seenUntil: null,
  });
  if (o.supersededBy != null) {
    db.prepare('UPDATE plays SET superseded_by = ? WHERE id = last_insert_rowid()').run(o.supersededBy);
  }
}

test('streams and short plays split at 30 s', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 't1', endedAt: now - 10_000, msPlayed: 29_999 });
  addPlay(db, { trackId: 't2', endedAt: now - 5_000, msPlayed: 30_000 });
  const sum = totals(db, 'today', now);
  assert.equal(sum.streams, 1);
  assert.equal(sum.shortPlays, 1);
  assert.equal(sum.ms, 59_999);
  assert.equal(sum.tracks, 2);
  db.close();
});

test('superseded plays are excluded', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 't1', endedAt: now - 20_000, msPlayed: 60_000, supersededBy: 1 });
  addPlay(db, { trackId: 't1', endedAt: now - 10_000, msPlayed: 45_000, source: 'import' });
  const sum = totals(db, 'today', now);
  assert.equal(sum.ms, 45_000);
  assert.equal(sum.streams, 1);
  db.close();
});

test('bySource maps backstop to estimated', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 't1', endedAt: now - 30_000, msPlayed: 100_000, source: 'live' });
  addPlay(db, { trackId: 't2', endedAt: now - 20_000, msPlayed: 120_000, source: 'backstop' });
  addPlay(db, { trackId: 't3', endedAt: now - 10_000, msPlayed: 80_000, source: 'import' });
  const sum = totals(db, 'all', now);
  assert.deepEqual(sum.bySource, { live: 100_000, estimated: 120_000, import: 80_000 });
  db.close();
});

test('today starts at local midnight', () => {
  const now = Date.parse('2026-12-21T15:00:00Z');
  assert.equal(rangeStart('today', now), Date.parse('2026-12-21T00:00:00Z'));
});

test('bucket counts per range', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 't1', endedAt: Date.parse('2024-03-01T10:00:00Z'), msPlayed: 60_000 });
  assert.equal(buckets(db, 'today', now).length, 24);
  assert.equal(buckets(db, '7d', now).length, 7);
  assert.equal(buckets(db, '30d', now).length, 30);
  assert.equal(buckets(db, '12m', now).length, 12);
  assert.equal(buckets(db, 'all', now).length, 3); // 2024, 2025, 2026
  db.close();
});

test('buckets sum to the range total', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 't1', endedAt: Date.parse('2026-12-21T02:00:00Z'), msPlayed: 111_000 });
  addPlay(db, { trackId: 't2', endedAt: Date.parse('2026-12-14T18:00:00Z'), msPlayed: 222_000 }); // 7d rolling sliver
  addPlay(db, { trackId: 't3', endedAt: Date.parse('2026-11-25T10:00:00Z'), msPlayed: 333_000 });
  addPlay(db, { trackId: 't4', endedAt: Date.parse('2025-12-25T10:00:00Z'), msPlayed: 444_000 }); // 12m rolling sliver
  addPlay(db, { trackId: 't5', endedAt: Date.parse('2023-05-01T10:00:00Z'), msPlayed: 555_000 });

  for (const r of RANGES) {
    const t = totals(db, r, now);
    const b = buckets(db, r, now);
    const sum = b.reduce((acc, row) => acc + row.ms, 0);
    assert.equal(sum, t.ms, `range ${r} buckets sum ${sum} !== totals ${t.ms}`);
  }
  db.close();
});

test('top artists show their top song', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 's1', trackName: 'Quiet Song', artistName: 'Mira', endedAt: now - 10_000, msPlayed: 60_000 });
  addPlay(db, { trackId: 's2', trackName: 'Big Hit', artistName: 'Mira', endedAt: now - 5_000, msPlayed: 180_000 });
  addPlay(db, { trackId: 's3', trackName: 'Solo', artistName: 'Other', endedAt: now - 3_000, msPlayed: 100_000 });

  const artists = topArtists(db, 'all', now);
  assert.equal(artists[0].name, 'Mira');
  assert.equal(artists[0].secondary, 'Big Hit');
  assert.equal(artists[0].ms, 240_000);
  assert.equal(artists[1].name, 'Other');
  assert.equal(artists[1].secondary, 'Solo');
  db.close();
});

test('top lists return up to 50', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  for (let i = 0; i < 60; i++) {
    addPlay(db, {
      trackId: `t${i}`,
      trackName: `Track ${i}`,
      artistName: `Artist ${i}`,
      albumName: `Album ${i}`,
      endedAt: now - i * 1_000,
      msPlayed: 60_000 + i * 100,
    });
  }
  assert.equal(topTracks(db, 'all', now).length, 50);
  assert.equal(topArtists(db, 'all', now).length, 50);
  assert.equal(topAlbums(db, 'all', now).length, 50);
  db.close();
});

test('recent play borrows track length from another play', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, {
    trackId: 't1',
    trackMs: null,
    endedAt: now - 1_000,
    msPlayed: 180_000,
    source: 'import',
  });
  addPlay(db, {
    trackId: 't1',
    trackMs: 271_000,
    endedAt: now - 5_000,
    msPlayed: 200_000,
    source: 'live',
    supersededBy: 1,
  });
  const rows = recentPlays(db);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].trackMs, 271_000);
  assert.equal(latestPlay(db)?.trackMs, 271_000);
  db.close();
});

test('artistPage lists every song and picks top song and album', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 'a', trackName: 'Song A', artistName: 'Mira', albumName: 'Alb1', endedAt: now - 30_000, msPlayed: 100_000 });
  addPlay(db, { trackId: 'b', trackName: 'Song B', artistName: 'Mira', albumName: 'Alb2', endedAt: now - 20_000, msPlayed: 250_000 });
  addPlay(db, { trackId: 'c', trackName: 'Song C', artistName: 'Mira', albumName: 'Alb1', endedAt: now - 10_000, msPlayed: 200_000 });

  const page = artistPage(db, 'Mira');
  assert.ok(page);
  assert.equal(page.summary.ms, 550_000);
  assert.equal(page.topSong?.name, 'Song B');
  assert.equal(page.topAlbum?.name, 'Alb1'); // 100k + 200k = 300k > 250k
  assert.equal(page.songs.length, 3);
  assert.equal(page.albums.length, 2);

  const alb = albumPage(db, 'Mira', 'Alb1');
  assert.ok(alb);
  assert.equal(alb.topSong?.name, 'Song C');
  assert.equal(alb.songs.length, 2);
  db.close();
});

test('trackPage is null for an unknown track', () => {
  const db = openDb(':memory:');
  assert.equal(trackPage(db, 'missing'), null);
  assert.equal(artistPage(db, 'Nobody'), null);
  assert.equal(albumPage(db, 'Nobody', 'Nothing'), null);

  const now = Date.parse('2026-12-21T15:00:00Z');
  addPlay(db, { trackId: 't1', trackName: 'Old Name', endedAt: now - 20_000, msPlayed: 40_000 });
  addPlay(db, { trackId: 't1', trackName: 'New Name', endedAt: now - 10_000, msPlayed: 50_000 });
  const tp = trackPage(db, 't1');
  assert.equal(tp?.trackName, 'New Name');
  assert.equal(tp?.summary.ms, 90_000);
  assert.equal(trackPlays(db, 't1').length, 2);
  db.close();
});

test('ranges start on whole days and months', () => {
  const now = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(rangeStart('7d', now), Date.parse('2026-12-15T00:00:00Z'));
  assert.equal(rangeStart('30d', now), Date.parse('2026-11-22T00:00:00Z'));
  assert.equal(rangeStart('12m', now), Date.parse('2026-01-01T00:00:00Z'));
});

test('every bar holds only plays from its own time', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T12:00:00Z');
  addPlay(db, { trackId: 'old', endedAt: Date.parse('2025-12-25T10:00:00Z'), msPlayed: 444_000 });
  addPlay(db, { trackId: 'cur', endedAt: Date.parse('2026-02-10T10:00:00Z'), msPlayed: 120_000 });
  const t = totals(db, '12m', now);
  const b = buckets(db, '12m', now);
  assert.equal(t.ms, 120_000);
  assert.equal(b.reduce((acc, row) => acc + row.ms, 0), 120_000);
  db.close();
});

test('a custom range covers whole days from the first through the last', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  addPlay(db, { trackId: 'before', endedAt: day('2026-11-01') - 1, msPlayed: 60_000 });
  addPlay(db, { trackId: 'first', endedAt: day('2026-11-01'), msPlayed: 60_000 });
  addPlay(db, { trackId: 'last', endedAt: day('2026-11-04') - 1, msPlayed: 60_000 });
  addPlay(db, { trackId: 'after', endedAt: day('2026-11-04'), msPlayed: 60_000 });
  const range = { from: day('2026-11-01'), to: day('2026-11-03') };
  assert.equal(totals(db, range, now).ms, 120_000);
  assert.deepEqual(buckets(db, range, now).map((b) => b.ms), [60_000, 0, 60_000]);
  assert.deepEqual(topTracks(db, range, now).map((r) => r.key).sort(), ['first', 'last']);
  db.close();
});

test('a custom range is split into hours, days or months by its length', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  const count = (from: string, to: string) => {
    const range = { from: day(from), to: day(to) };
    return [bucketUnit(range), buckets(db, range, now).length];
  };
  assert.deepEqual(count('2026-11-01', '2026-11-01'), ['hour', 24]);
  assert.deepEqual(count('2026-09-01', '2026-11-29'), ['day', 90]);
  assert.deepEqual(count('2026-09-15', '2026-12-14'), ['month', 4]);
  const [first] = buckets(db, { from: day('2026-09-15'), to: day('2026-12-14') }, now);
  assert.equal(first.start, day('2026-09-15'));
  db.close();
});

test('pendingMs is what the current play has that is not saved yet', () => {
  const db = openDb(':memory:');
  const c = {
    trackId: 't1', trackName: 'x', artistName: 'y', albumName: 'z', artistIds: [], durationMs: 200_000,
    startedAt: 1_000_000, endedAt: 1_100_000, lastAt: 1_100_000, lastProgressMs: 100_000, lastPlaying: true, msPlayed: 100_000,
  };
  assert.equal(pendingMs(db, null), 0);
  assert.equal(pendingMs(db, c), 100_000);
  // A "nothing playing" answer mid-song saves the part so far; the song then goes on as the same play.
  addPlay(db, { trackId: 't1', endedAt: 1_060_000, msPlayed: 60_000 });
  assert.equal(pendingMs(db, c), 40_000);
  db.close();
});

test('dayTotals sums whole days, matching the day bars', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  for (let i = 0; i < 30; i++) addPlay(db, { trackId: `t${i}`, endedAt: now - i * 3_600_000, msPlayed: 60_000 });
  const days = buckets(db, '7d', now).slice(-2);
  assert.deepEqual(dayTotals(db, days.map((d) => d.start)), days.map((d) => d.ms));
  db.close();
});
