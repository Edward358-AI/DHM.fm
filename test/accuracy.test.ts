import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { accuracyReport, biggestGaps, latestAccuracy, weekly } from '../src/accuracy.ts';
import { insertPlay, openDb } from '../src/db.ts';
import { runImport } from '../src/import/importer.ts';
import type { ImportRow } from '../src/import/parse.ts';

function impRow(trackId: string, iso: string, msPlayed: number): ImportRow {
  return {
    trackId,
    trackName: trackId,
    artistName: 'Mira',
    albumName: 'Glass',
    endedAt: Date.parse(iso),
    msPlayed,
    skipped: false,
    offline: false,
    shuffle: false,
    platform: null,
    reasonStart: null,
    reasonEnd: null,
  };
}

function addLive(db: ReturnType<typeof openDb>, trackId: string, iso: string, msPlayed: number) {
  const endedAt = Date.parse(iso);
  insertPlay(db, {
    trackId,
    trackName: trackId,
    artistName: 'Mira',
    albumName: 'Glass',
    artistIds: null,
    trackMs: 300_000,
    startedAt: endedAt - msPlayed,
    endedAt,
    msPlayed,
    source: 'live',
    estimated: false,
    seenUntil: null,
  });
}

test('accuracy compares tracked and export per day', () => {
  const db = openDb(':memory:');
  const min = 60_000;
  addLive(db, 'a', '2026-12-01T12:00:00Z', 100 * min);
  addLive(db, 'b', '2026-12-02T12:00:00Z', 50 * min);

  const res = runImport(
    db,
    {
      fileNames: ['a.json'],
      rows: [
        impRow('c', '2026-11-30T12:00:00Z', 200 * min), // before tracking began -> excluded
        impRow('a', '2026-12-01T12:00:00Z', 110 * min),
        impRow('b', '2026-12-02T12:00:00Z', 50 * min),
      ],
      spans: [{ start: Date.parse('2026-11-30T08:00:00Z'), end: Date.parse('2026-12-02T12:00:00Z') }],
    },
    Date.parse('2026-12-10T00:00:00Z'),
  );

  const report = accuracyReport(db, res.importId);
  assert.equal(report.trackedMs, 150 * min);
  assert.equal(report.exportMs, 160 * min);
  assert.equal(report.diffPct, -6.25);
  assert.deepEqual(report.days, [
    {
      day: '2026-12-01',
      start: Date.parse('2026-12-01T00:00:00Z'),
      trackedMs: 100 * min,
      exportMs: 110 * min,
    },
    {
      day: '2026-12-02',
      start: Date.parse('2026-12-02T00:00:00Z'),
      trackedMs: 50 * min,
      exportMs: 50 * min,
    },
  ]);
  db.close();
});

test('latestAccuracy picks the newest import that replaced plays', () => {
  const db = openDb(':memory:');
  assert.equal(latestAccuracy(db), null);

  addLive(db, 'a', '2026-12-01T12:00:00Z', 60_000);
  const r1 = runImport(
    db,
    {
      fileNames: ['1.json'],
      rows: [impRow('a', '2026-12-01T12:00:00Z', 60_000)],
      spans: [{ start: Date.parse('2026-12-01T11:59:00Z'), end: Date.parse('2026-12-01T12:00:00Z') }],
    },
    1_000,
  );
  // Second import covers an older range with no live plays -> superseded = 0
  runImport(
    db,
    {
      fileNames: ['0.json'],
      rows: [impRow('z', '2020-01-01T12:00:00Z', 60_000)],
      spans: [{ start: Date.parse('2020-01-01T11:59:00Z'), end: Date.parse('2020-01-01T12:00:00Z') }],
    },
    2_000,
  );

  const latest = latestAccuracy(db);
  assert.equal(latest?.importId, r1.importId);
  db.close();
});

test('biggest gaps sorted by absolute difference', () => {
  const days = [
    { day: '2026-12-01', start: 1, trackedMs: 100, exportMs: 110 }, // 10
    { day: '2026-12-02', start: 2, trackedMs: 200, exportMs: 150 }, // 50
    { day: '2026-12-03', start: 3, trackedMs: 100, exportMs: 130 }, // 30
  ];
  assert.deepEqual(
    biggestGaps(days, 2).map((d) => d.day),
    ['2026-12-02', '2026-12-03'],
  );
});

test('weekly sums days into Monday weeks', () => {
  // 2026-12-07 is Monday; 2026-12-13 is Sunday; 2026-12-14 is next Monday
  const days = [
    { day: '2026-12-07', start: Date.parse('2026-12-07T00:00:00Z'), trackedMs: 10, exportMs: 12 },
    { day: '2026-12-13', start: Date.parse('2026-12-13T00:00:00Z'), trackedMs: 20, exportMs: 22 },
    { day: '2026-12-14', start: Date.parse('2026-12-14T00:00:00Z'), trackedMs: 30, exportMs: 30 },
  ];
  assert.deepEqual(weekly(days), [
    { day: '2026-12-07', start: Date.parse('2026-12-07T00:00:00Z'), trackedMs: 30, exportMs: 34 },
    { day: '2026-12-14', start: Date.parse('2026-12-14T00:00:00Z'), trackedMs: 30, exportMs: 30 },
  ]);
});

test('a day the tracker missed counts against it', () => {
  const db = openDb(':memory:');
  const min = 60_000;
  const rows: ImportRow[] = [];
  for (let d = 1; d <= 5; d++) {
    const iso = `2026-12-0${d}T12:00:00Z`;
    if (d !== 3) addLive(db, `l${d}`, iso, 10 * min);
    rows.push(impRow(`e${d}`, iso, 10 * min));
  }
  const res = runImport(
    db,
    {
      fileNames: ['a.json'],
      rows,
      spans: [{ start: Date.parse('2026-12-01T11:50:00Z'), end: Date.parse('2026-12-05T12:00:00Z') }],
    },
    Date.parse('2026-12-06T00:00:00Z'),
  );
  const report = accuracyReport(db, res.importId);
  assert.equal(report.days.length, 5);
  assert.equal(report.trackedMs, 40 * min);
  assert.equal(report.exportMs, 50 * min);
  assert.equal(report.diffPct, -20);
  db.close();
});

test('export plays from before tracking began are left out', () => {
  const db = openDb(':memory:');
  const min = 60_000;
  addLive(db, 'l1', '2026-12-05T12:00:00Z', 10 * min);
  const res = runImport(
    db,
    {
      fileNames: ['a.json'],
      rows: [
        impRow('old', '2026-12-01T12:00:00Z', 100 * min),
        impRow('cur', '2026-12-05T12:00:00Z', 10 * min),
      ],
      spans: [{ start: Date.parse('2026-12-01T10:00:00Z'), end: Date.parse('2026-12-05T12:00:00Z') }],
    },
    Date.parse('2026-12-06T00:00:00Z'),
  );
  const report = accuracyReport(db, res.importId);
  assert.equal(report.days.length, 1);
  assert.equal(report.days[0].day, '2026-12-05');
  assert.equal(report.exportMs, 10 * min);
  assert.equal(report.diffPct, 0);
  db.close();
});
