import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { insertPlay, openDb } from '../src/db.ts';
import {
  EXPERIMENTS,
  experimentRows,
  setExperimentNote,
  startExperiment,
  stopExperiment,
} from '../src/experiments.ts';
import { runImport } from '../src/import/importer.ts';

test('experiment goes running -> waiting -> done', () => {
  const db = openDb(':memory:');
  assert.equal(EXPERIMENTS.length, 9);

  let row = experimentRows(db).find((r) => r.key === 'seek')!;
  assert.equal(row.state, 'idle');

  const t0 = Date.parse('2026-12-10T10:00:00Z');
  const t1 = Date.parse('2026-12-10T10:15:00Z');
  startExperiment(db, 'seek', t0);
  setExperimentNote(db, 'seek', 'jumped around');
  row = experimentRows(db).find((r) => r.key === 'seek')!;
  assert.equal(row.state, 'running');
  assert.equal(row.note, 'jumped around');

  stopExperiment(db, 'seek', t1);
  row = experimentRows(db).find((r) => r.key === 'seek')!;
  assert.equal(row.state, 'waiting');

  runImport(
    db,
    {
      fileNames: ['a.json'],
      rows: [
        {
          trackId: 't1',
          trackName: 'Song',
          artistName: 'Mira',
          albumName: 'Glass',
          endedAt: t1 + 30_000,
          msPlayed: 120_000,
          skipped: false,
          offline: false,
          shuffle: false,
          platform: null,
          reasonStart: null,
          reasonEnd: null,
        },
      ],
      spans: [{ start: t1 + 30_000 - 120_000, end: t1 + 30_000 }],
    },
    t1 + 60_000,
  );
  row = experimentRows(db).find((r) => r.key === 'seek')!;
  assert.equal(row.state, 'done');
  assert.equal(row.exportMs, 120_000);
  assert.equal(row.note, 'jumped around');

  // Restarting a finished experiment begins a new running session.
  startExperiment(db, 'seek', t1 + 120_000);
  row = experimentRows(db).find((r) => r.key === 'seek')!;
  assert.equal(row.state, 'running');
  assert.equal(row.stoppedAt, null);
  db.close();
});

test('experiment counts superseded live plays as tracked', () => {
  const db = openDb(':memory:');
  const t0 = Date.parse('2026-12-10T10:00:00Z');
  const t1 = Date.parse('2026-12-10T10:15:00Z');
  startExperiment(db, 'pause', t0);
  stopExperiment(db, 'pause', t1);

  insertPlay(db, {
    trackId: 't1',
    trackName: 'Song',
    artistName: 'Mira',
    albumName: 'Glass',
    artistIds: null,
    trackMs: 200_000,
    startedAt: t0 + 1_000,
    endedAt: t0 + 101_000,
    msPlayed: 100_000,
    source: 'live',
    estimated: false,
    seenUntil: null,
  });

  runImport(
    db,
    {
      fileNames: ['a.json'],
      rows: [
        {
          trackId: 't1',
          trackName: 'Song',
          artistName: 'Mira',
          albumName: 'Glass',
          endedAt: t1,
          msPlayed: 125_000,
          skipped: false,
          offline: false,
          shuffle: false,
          platform: null,
          reasonStart: null,
          reasonEnd: null,
        },
      ],
      spans: [{ start: t1 - 125_000, end: t1 }],
    },
    t1 + 60_000,
  );

  const row = experimentRows(db).find((r) => r.key === 'pause')!;
  assert.equal(row.state, 'done');
  assert.equal(row.trackedMs, 100_000);
  assert.equal(row.exportMs, 125_000);
  assert.equal(row.diffPct, -20);
  db.close();
});

test('unknown experiment key throws', () => {
  const db = openDb(':memory:');
  assert.throws(() => startExperiment(db, 'bogus', 1_000), /Unknown experiment/);
  assert.throws(() => stopExperiment(db, 'bogus', 2_000), /Unknown experiment/);
  assert.throws(() => setExperimentNote(db, 'bogus', 'hi'), /Unknown experiment/);
  db.close();
});
