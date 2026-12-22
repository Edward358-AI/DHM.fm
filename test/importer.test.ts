import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertPlay, openDb } from '../src/db.ts';
import { previewImport, runImport } from '../src/import/importer.ts';
import type { ImportRow, ParsedExport } from '../src/import/parse.ts';

function makeRow(trackId: string, endedAt: number, msPlayed = 180_000): ImportRow {
  return {
    trackId,
    trackName: `Track ${trackId}`,
    artistName: 'Mira Okafor',
    albumName: 'Glass Harbor',
    endedAt,
    msPlayed,
    skipped: false,
    offline: false,
    shuffle: false,
    platform: 'iOS',
    reasonStart: 'trackdone',
    reasonEnd: 'trackdone',
  };
}

test('preview counts new, already imported and replaced, writes nothing', () => {
  const db = openDb(':memory:');
  insertPlay(db, {
    trackId: 'live1',
    trackName: 'Live 1',
    artistName: 'Mira',
    albumName: 'Glass',
    artistIds: null,
    trackMs: 200_000,
    startedAt: 1_900,
    endedAt: 2_000,
    msPlayed: 100,
    source: 'live',
    estimated: false,
  });
  insertPlay(db, {
    trackId: 'est1',
    trackName: 'Est 1',
    artistName: 'Mira',
    albumName: 'Glass',
    artistIds: null,
    trackMs: 200_000,
    startedAt: 2_900,
    endedAt: 3_000,
    msPlayed: 100,
    source: 'backstop',
    estimated: true,
  });

  const first: ParsedExport = {
    fileNames: ['Streaming_History_Audio_0.json'],
    rows: [makeRow('a', 1_000), makeRow('b', 4_000)],
  };
  runImport(db, first, 9_000);

  const second: ParsedExport = {
    fileNames: ['Streaming_History_Audio_1.json'],
    rows: [makeRow('a', 1_000), makeRow('c', 5_000)],
  };
  const preview = previewImport(db, second);
  assert.deepEqual(preview, {
    found: 2,
    rangeStart: 1_000,
    rangeEnd: 5_000,
    newPlays: 1,
    alreadyImported: 1,
    replacesLive: 0,
    replacesEstimated: 0,
  });

  // Reset to a fresh db with live+backstop inside range and test preview writes nothing.
  const db2 = openDb(':memory:');
  insertPlay(db2, {
    trackId: 'live1',
    trackName: 'Live 1',
    artistName: 'Mira',
    albumName: 'Glass',
    artistIds: null,
    trackMs: 200_000,
    startedAt: 1_900,
    endedAt: 2_000,
    msPlayed: 100,
    source: 'live',
    estimated: false,
  });
  insertPlay(db2, {
    trackId: 'est1',
    trackName: 'Est 1',
    artistName: 'Mira',
    albumName: 'Glass',
    artistIds: null,
    trackMs: 200_000,
    startedAt: 2_900,
    endedAt: 3_000,
    msPlayed: 100,
    source: 'backstop',
    estimated: true,
  });
  runImport(db2, { fileNames: ['a.json'], rows: [makeRow('a', 1_000)] }, 9_000);

  const p2 = previewImport(db2, {
    fileNames: ['b.json'],
    rows: [makeRow('a', 1_000), makeRow('b', 4_000)],
  });
  assert.deepEqual(p2, {
    found: 2,
    rangeStart: 1_000,
    rangeEnd: 4_000,
    newPlays: 1,
    alreadyImported: 1,
    replacesLive: 1,
    replacesEstimated: 1,
  });
  assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM plays').get()?.n, 3);
  assert.equal(db2.prepare('SELECT COUNT(*) AS n FROM imports').get()?.n, 1);
  db.close();
  db2.close();
});

test('same import twice adds nothing', () => {
  const db = openDb(':memory:');
  const parsed: ParsedExport = {
    fileNames: ['Streaming_History_Audio_0.json'],
    rows: [makeRow('a', 1_000, 120_000), makeRow('b', 2_000, 240_000)],
  };
  const r1 = runImport(db, parsed, 10_000);
  assert.equal(r1.playsAdded, 2);
  const sum1 = db.prepare('SELECT SUM(ms_played) AS s FROM plays').get()?.s;

  const r2 = runImport(db, parsed, 20_000);
  assert.equal(r2.playsAdded, 0);
  const sum2 = db.prepare('SELECT SUM(ms_played) AS s FROM plays').get()?.s;
  assert.equal(sum2, sum1);
  db.close();
});

test('supersedes live plays inside the range only', () => {
  const db = openDb(':memory:');
  const add = (id: string, endedAt: number, source: 'live' | 'backstop') =>
    insertPlay(db, {
      trackId: id,
      trackName: id,
      artistName: 'Mira',
      albumName: 'Glass',
      artistIds: null,
      trackMs: 200_000,
      startedAt: endedAt - 10_000,
      endedAt,
      msPlayed: 10_000,
      source,
      estimated: source === 'backstop',
    });
  add('before', 900, 'live');
  add('in_live', 2_000, 'live');
  add('in_est', 3_000, 'backstop');
  add('after', 6_000, 'live');

  const res = runImport(
    db,
    { fileNames: ['a.json'], rows: [makeRow('x', 1_000), makeRow('y', 5_000)] },
    10_000,
  );
  assert.equal(res.superseded, 2);
  const rows = db.prepare('SELECT track_id, superseded_by FROM plays WHERE source != ? ORDER BY ended_at').all('import') as Array<{
    track_id: string;
    superseded_by: number | null;
  }>;
  assert.deepEqual(
    rows.map((r) => ({ ...r })),
    [
      { track_id: 'before', superseded_by: null },
      { track_id: 'in_live', superseded_by: res.importId },
      { track_id: 'in_est', superseded_by: res.importId },
      { track_id: 'after', superseded_by: null },
    ],
  );
  db.close();
});

test('imports 150k rows under 10 s', () => {
  const db = openDb(':memory:');
  const rows: ImportRow[] = new Array(150_000);
  const base = 1_700_000_000_000;
  for (let i = 0; i < 150_000; i++) {
    rows[i] = makeRow(`t${i % 5_000}`, base + i * 1_000, 180_000);
  }
  const t0 = performance.now();
  const res = runImport(db, { fileNames: ['big.json'], rows }, base + 200_000_000);
  const elapsedMs = performance.now() - t0;
  assert.equal(res.playsAdded, 150_000);
  assert.ok(elapsedMs < 10_000, `Expected <10s, took ${elapsedMs.toFixed(0)}ms`);
  db.close();
});
