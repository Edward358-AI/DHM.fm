import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deleteSetting, getSetting, insertPlay, openDb, setSetting } from '../src/db.ts';

const dirs: string[] = [];

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dhm-test-'));
  dirs.push(dir);
  return join(dir, 'dhm.db');
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop()!, { recursive: true, force: true });
  }
});

test('openDb is idempotent', () => {
  const path = tempDbPath();
  const db1 = openDb(path);
  db1.close();
  const db2 = openDb(path);
  db2.close();
});

test('insertPlay stores artist ids as JSON and track length', () => {
  const db = openDb(':memory:');
  insertPlay(db, {
    trackId: 't1',
    trackName: 'Lantern Hours',
    artistName: 'Mira Okafor',
    albumName: 'Glass Harbor',
    artistIds: ['x'],
    trackMs: 200_000,
    startedAt: 1_000,
    endedAt: 181_000,
    msPlayed: 180_000,
    source: 'live',
    estimated: false,
    seenUntil: null,
  });
  insertPlay(db, {
    trackId: 't2',
    trackName: 'Other',
    artistName: 'Mira Okafor',
    albumName: 'Glass Harbor',
    artistIds: null,
    trackMs: null,
    startedAt: 200_000,
    endedAt: 300_000,
    msPlayed: 100_000,
    source: 'import',
    estimated: false,
    seenUntil: null,
  });
  const rows = db.prepare('SELECT track_id, artist_ids, track_ms FROM plays ORDER BY id').all() as Array<{
    track_id: string;
    artist_ids: string | null;
    track_ms: number | null;
  }>;
  assert.deepEqual(
    rows.map((r) => ({ ...r })),
    [
      { track_id: 't1', artist_ids: '["x"]', track_ms: 200_000 },
      { track_id: 't2', artist_ids: null, track_ms: null },
    ],
  );
  db.close();
});

test('settings round-trip', () => {
  const db = openDb(':memory:');
  assert.equal(getSetting(db, 'owner_id'), undefined);
  setSetting(db, 'owner_id', 'user1');
  assert.equal(getSetting(db, 'owner_id'), 'user1');
  setSetting(db, 'owner_id', 'user2');
  assert.equal(getSetting(db, 'owner_id'), 'user2');
  deleteSetting(db, 'owner_id');
  assert.equal(getSetting(db, 'owner_id'), undefined);
  db.close();
});
