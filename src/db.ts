import { DatabaseSync } from 'node:sqlite';

export type Play = {
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  artistIds: string[] | null;
  trackMs: number | null;
  startedAt: number;
  endedAt: number;
  msPlayed: number;
  source: 'live' | 'backstop' | 'import';
  estimated: boolean;
  seenUntil: number | null;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY,
  track_id TEXT NOT NULL,
  track_name TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  album_name TEXT NOT NULL,
  artist_ids TEXT,
  track_ms INTEGER,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  ms_played INTEGER NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('live','backstop','import')),
  estimated INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER,
  offline INTEGER,
  shuffle INTEGER,
  platform TEXT,
  reason_start TEXT,
  reason_end TEXT,
  import_id INTEGER,
  superseded_by INTEGER,
  seen_until INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS plays_import_key ON plays(track_id, ended_at, ms_played) WHERE source = 'import';
CREATE INDEX IF NOT EXISTS plays_ended ON plays(ended_at);
CREATE INDEX IF NOT EXISTS plays_started ON plays(started_at);
CREATE INDEX IF NOT EXISTS plays_track ON plays(track_id);
CREATE INDEX IF NOT EXISTS plays_artist ON plays(artist_name, album_name);
CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY,
  created_at INTEGER NOT NULL,
  file_names TEXT NOT NULL,
  plays_added INTEGER NOT NULL DEFAULT 0,
  superseded INTEGER NOT NULL DEFAULT 0,
  range_start INTEGER,
  range_end INTEGER
);
CREATE TABLE IF NOT EXISTS rate_limit_log (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  endpoint TEXT NOT NULL,
  reason TEXT,
  retry_after_s INTEGER
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS experiments (
  key TEXT PRIMARY KEY,
  started_at INTEGER,
  stopped_at INTEGER,
  note TEXT NOT NULL DEFAULT ''
);
`;

export function openDb(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

export function insertPlay(db: DatabaseSync, p: Play): void {
  db.prepare(
    `INSERT INTO plays (
      track_id, track_name, artist_name, album_name, artist_ids, track_ms,
      started_at, ended_at, ms_played, source, estimated, seen_until
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    p.trackId,
    p.trackName,
    p.artistName,
    p.albumName,
    p.artistIds === null ? null : JSON.stringify(p.artistIds),
    p.trackMs,
    p.startedAt,
    p.endedAt,
    p.msPlayed,
    p.source,
    p.estimated ? 1 : 0,
    p.seenUntil,
  );
}

export function getSetting(db: DatabaseSync, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value;
}

export function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  ).run(key, value);
}

export function deleteSetting(db: DatabaseSync, key: string): void {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}
