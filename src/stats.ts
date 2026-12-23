import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { Current } from './tracker/plays.ts';

export type Range = 'today' | '7d' | '30d' | '12m' | 'all';

export const RANGES: Range[] = ['today', '7d', '30d', '12m', 'all'];

/** Whole local days, first through last. Both are local midnights. */
export type DateRange = { from: number; to: number };

export type BucketUnit = 'hour' | 'day' | 'month' | 'year';

export type SourceMs = { live: number; estimated: number; import: number };

export type Summary = {
  ms: number;
  streams: number;
  shortPlays: number;
  bySource: SourceMs;
  firstPlayed: number | null;
  lastPlayed: number | null;
};

export type Bucket = { start: number; end: number; ms: number };

export type TopRow = {
  key: string;
  name: string;
  secondary: string;
  artistName: string;
  albumName: string;
  ms: number;
  streams: number;
  estimatedMs: number;
};

export type PlayRow = {
  id: number;
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  startedAt: number;
  endedAt: number;
  msPlayed: number;
  trackMs: number | null;
  source: 'live' | 'estimated' | 'import';
  skipped: boolean;
  offline: boolean;
  shuffle: boolean;
};

const STREAM_MS = 30_000;

export function rangeStart(range: Range, now: number): number {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = d.getMonth();
  const day = d.getDate();
  if (range === 'today') return new Date(y, m, day).getTime();
  if (range === '7d') return new Date(y, m, day - 6).getTime();
  if (range === '30d') return new Date(y, m, day - 29).getTime();
  if (range === '12m') return new Date(y, m - 11, 1).getTime();
  return 0;
}

/** First and last millisecond of a range. No range goes past `now`. */
function bounds(range: Range | DateRange, now: number): [number, number] {
  if (typeof range === 'string') return [rangeStart(range, now), now];
  return [range.from, Math.min(addDays(range.to, 1) - 1, now)];
}

/** By calendar date, so days with a clock change still count as one. */
function addDays(midnight: number, days: number): number {
  const d = new Date(midnight);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

const daysIn = (r: DateRange) => Math.round((r.to - r.from) / 86_400_000) + 1;

/** What one bar of `buckets` stands for. */
export function bucketUnit(range: Range | DateRange): BucketUnit {
  if (range === 'today') return 'hour';
  if (range === '7d' || range === '30d') return 'day';
  if (range === '12m') return 'month';
  if (range === 'all') return 'year';
  const days = daysIn(range);
  return days === 1 ? 'hour' : days <= 90 ? 'day' : 'month';
}

function querySummary(
  db: DatabaseSync,
  where: string,
  params: SQLInputValue[],
): Summary & { tracks: number } {
  const row = db
    .prepare(
      `SELECT
         COALESCE(SUM(ms_played), 0) AS ms,
         COALESCE(SUM(CASE WHEN ms_played >= ${STREAM_MS} THEN 1 ELSE 0 END), 0) AS streams,
         COALESCE(SUM(CASE WHEN ms_played < ${STREAM_MS} THEN 1 ELSE 0 END), 0) AS short_plays,
         COALESCE(SUM(CASE WHEN source = 'live' THEN ms_played ELSE 0 END), 0) AS live_ms,
         COALESCE(SUM(CASE WHEN source = 'backstop' THEN ms_played ELSE 0 END), 0) AS est_ms,
         COALESCE(SUM(CASE WHEN source = 'import' THEN ms_played ELSE 0 END), 0) AS imp_ms,
         MIN(started_at) AS first_played,
         MAX(ended_at) AS last_played,
         COUNT(DISTINCT track_id) AS tracks
       FROM plays
       WHERE superseded_by IS NULL AND ${where}`,
    )
    .get(...params) as {
    ms: number;
    streams: number;
    short_plays: number;
    live_ms: number;
    est_ms: number;
    imp_ms: number;
    first_played: number | null;
    last_played: number | null;
    tracks: number;
  };
  return {
    ms: row.ms,
    streams: row.streams,
    shortPlays: row.short_plays,
    bySource: { live: row.live_ms, estimated: row.est_ms, import: row.imp_ms },
    firstPlayed: row.first_played,
    lastPlayed: row.last_played,
    tracks: row.tracks,
  };
}

export function totals(
  db: DatabaseSync,
  range: Range | DateRange,
  now: number,
): Summary & { tracks: number } {
  return querySummary(db, 'ended_at BETWEEN ? AND ?', bounds(range, now));
}

/** Time per whole local day, given each day's midnight. */
export function dayTotals(db: DatabaseSync, midnights: number[]): number[] {
  const sum = db.prepare(
    'SELECT COALESCE(SUM(ms_played), 0) AS ms FROM plays WHERE superseded_by IS NULL AND ended_at BETWEEN ? AND ?',
  );
  return midnights.map((start) => (sum.get(start, addDays(start, 1) - 1) as { ms: number }).ms);
}

/**
 * Time counted for the song playing now that no total has yet. Part of it can be saved already:
 * a "nothing playing" answer mid-song saves the play, and the same play then goes on.
 */
export function pendingMs(db: DatabaseSync, current: Current | null): number {
  if (current === null) return 0;
  const saved = db
    .prepare(
      `SELECT ms_played AS ms FROM plays
       WHERE source = 'live' AND superseded_by IS NULL AND track_id = ? AND started_at = ?`,
    )
    .get(current.trackId, current.startedAt) as { ms: number } | undefined;
  return Math.max(0, current.msPlayed - (saved?.ms ?? 0));
}

function customBuckets(range: DateRange): Bucket[] {
  const d = new Date(range.from);
  const unit = bucketUnit(range);
  const at = (i: number): number => {
    if (unit === 'hour') return new Date(d.getFullYear(), d.getMonth(), d.getDate(), i).getTime();
    if (unit === 'day') return addDays(range.from, i);
    return new Date(d.getFullYear(), d.getMonth() + i, 1).getTime();
  };
  const end = addDays(range.to, 1);
  const out: Bucket[] = [];
  for (let i = 0; at(i) < end; i++) {
    out.push({ start: Math.max(at(i), range.from), end: Math.min(at(i + 1), end) - 1, ms: 0 });
  }
  return out;
}

function buildBuckets(db: DatabaseSync, range: Range | DateRange, now: number): Bucket[] {
  if (typeof range !== 'string') return customBuckets(range);
  const d = new Date(now);
  const year = d.getFullYear();
  const month = d.getMonth();
  const day = d.getDate();

  if (range === 'today') {
    const base = new Date(year, month, day).getTime();
    return Array.from({ length: 24 }, (_, h) => {
      const start = new Date(year, month, day, h).getTime();
      const next = new Date(year, month, day, h + 1).getTime();
      return { start: Math.max(start, base), end: next - 1, ms: 0 };
    });
  }

  if (range === '7d' || range === '30d') {
    const count = range === '7d' ? 7 : 30;
    return Array.from({ length: count }, (_, i) => {
      const offset = i - (count - 1);
      const start = new Date(year, month, day + offset).getTime();
      const next = new Date(year, month, day + offset + 1).getTime();
      return { start, end: next - 1, ms: 0 };
    });
  }

  if (range === '12m') {
    return Array.from({ length: 12 }, (_, i) => {
      const offset = i - 11;
      const start = new Date(year, month + offset, 1).getTime();
      const next = new Date(year, month + offset + 1, 1).getTime();
      return { start, end: next - 1, ms: 0 };
    });
  }

  const first = db
    .prepare('SELECT MIN(ended_at) AS min_t FROM plays WHERE superseded_by IS NULL AND ended_at <= ?')
    .get(now) as { min_t: number | null };
  const firstYear = first.min_t === null ? year : new Date(first.min_t).getFullYear();
  const startYear = Math.min(firstYear, year);
  const out: Bucket[] = [];
  for (let y = startYear; y <= year; y++) {
    const start = new Date(y, 0, 1).getTime();
    const next = new Date(y + 1, 0, 1).getTime();
    out.push({ start, end: next - 1, ms: 0 });
  }
  return out;
}

export function buckets(db: DatabaseSync, range: Range | DateRange, now: number): Bucket[] {
  const list = buildBuckets(db, range, now);
  const rows = db
    .prepare(
      'SELECT ended_at, ms_played FROM plays WHERE superseded_by IS NULL AND ended_at BETWEEN ? AND ?',
    )
    .all(...bounds(range, now)) as Array<{ ended_at: number; ms_played: number }>;

  for (const r of rows) {
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid].start <= r.ended_at) lo = mid;
      else hi = mid - 1;
    }
    const b = list[lo];
    if (r.ended_at >= b.start && r.ended_at <= b.end) {
      b.ms += r.ms_played;
    }
  }
  return list;
}

type RawTopRow = {
  key: string;
  name: string;
  secondary: string;
  artist_name: string;
  album_name: string;
  ms: number;
  streams: number;
  est_ms: number;
};

function mapTopRow(r: RawTopRow): TopRow {
  return {
    key: r.key,
    name: r.name,
    secondary: r.secondary,
    artistName: r.artist_name,
    albumName: r.album_name,
    ms: r.ms,
    streams: r.streams,
    estimatedMs: r.est_ms,
  };
}

function queryTopTracks(
  db: DatabaseSync,
  where: string,
  params: SQLInputValue[],
  limit?: number,
): TopRow[] {
  const limitSql = limit === undefined ? '' : 'LIMIT ?';
  const rows = db
    .prepare(
      `SELECT
         track_id AS key,
         (SELECT p2.track_name FROM plays p2
          WHERE p2.superseded_by IS NULL AND p2.track_id = p.track_id AND ${where.replaceAll('ended_at', 'p2.ended_at')}
          ORDER BY p2.ended_at DESC, p2.id DESC LIMIT 1) AS name,
         (SELECT p2.artist_name FROM plays p2
          WHERE p2.superseded_by IS NULL AND p2.track_id = p.track_id AND ${where.replaceAll('ended_at', 'p2.ended_at')}
          ORDER BY p2.ended_at DESC, p2.id DESC LIMIT 1) AS secondary,
         (SELECT p2.artist_name FROM plays p2
          WHERE p2.superseded_by IS NULL AND p2.track_id = p.track_id AND ${where.replaceAll('ended_at', 'p2.ended_at')}
          ORDER BY p2.ended_at DESC, p2.id DESC LIMIT 1) AS artist_name,
         (SELECT p2.album_name FROM plays p2
          WHERE p2.superseded_by IS NULL AND p2.track_id = p.track_id AND ${where.replaceAll('ended_at', 'p2.ended_at')}
          ORDER BY p2.ended_at DESC, p2.id DESC LIMIT 1) AS album_name,
         SUM(ms_played) AS ms,
         SUM(CASE WHEN ms_played >= ${STREAM_MS} THEN 1 ELSE 0 END) AS streams,
         SUM(CASE WHEN source = 'backstop' THEN ms_played ELSE 0 END) AS est_ms
       FROM plays p
       WHERE superseded_by IS NULL AND ${where}
       GROUP BY track_id
       ORDER BY ms DESC, streams DESC, name ASC
       ${limitSql}`,
    )
    .all(...params, ...params, ...params, ...params, ...params, ...(limit === undefined ? [] : [limit])) as RawTopRow[];
  return rows.map(mapTopRow);
}

export function topTracks(db: DatabaseSync, range: Range | DateRange, now: number, limit = 50): TopRow[] {
  return queryTopTracks(db, 'ended_at BETWEEN ? AND ?', bounds(range, now), limit);
}

export function topArtists(db: DatabaseSync, range: Range | DateRange, now: number, limit = 50): TopRow[] {
  const [start, end] = bounds(range, now);
  const rows = db
    .prepare(
      `WITH song_totals AS (
         SELECT
           artist_name,
           track_name,
           SUM(ms_played) AS song_ms,
           SUM(CASE WHEN ms_played >= ${STREAM_MS} THEN 1 ELSE 0 END) AS song_streams
         FROM plays
         WHERE superseded_by IS NULL AND ended_at BETWEEN ? AND ?
         GROUP BY artist_name, track_id
       ),
       ranked_songs AS (
         SELECT
           artist_name,
           track_name,
           ROW_NUMBER() OVER (
             PARTITION BY artist_name
             ORDER BY song_ms DESC, song_streams DESC, track_name ASC
           ) AS rn
         FROM song_totals
       )
       SELECT
         p.artist_name AS key,
         p.artist_name AS name,
         COALESCE(rs.track_name, '') AS secondary,
         p.artist_name AS artist_name,
         '' AS album_name,
         SUM(p.ms_played) AS ms,
         SUM(CASE WHEN p.ms_played >= ${STREAM_MS} THEN 1 ELSE 0 END) AS streams,
         SUM(CASE WHEN p.source = 'backstop' THEN p.ms_played ELSE 0 END) AS est_ms
       FROM plays p
       LEFT JOIN ranked_songs rs ON rs.artist_name = p.artist_name AND rs.rn = 1
       WHERE p.superseded_by IS NULL AND p.ended_at BETWEEN ? AND ?
       GROUP BY p.artist_name
       ORDER BY ms DESC, streams DESC, name ASC
       LIMIT ?`,
    )
    .all(start, end, start, end, limit) as RawTopRow[];
  return rows.map(mapTopRow);
}

function queryTopAlbums(
  db: DatabaseSync,
  where: string,
  params: SQLInputValue[],
  limit?: number,
): TopRow[] {
  const limitSql = limit === undefined ? '' : 'LIMIT ?';
  const rows = db
    .prepare(
      `SELECT
         artist_name || char(0) || album_name AS key,
         album_name AS name,
         artist_name AS secondary,
         artist_name,
         album_name,
         SUM(ms_played) AS ms,
         SUM(CASE WHEN ms_played >= ${STREAM_MS} THEN 1 ELSE 0 END) AS streams,
         SUM(CASE WHEN source = 'backstop' THEN ms_played ELSE 0 END) AS est_ms
       FROM plays
       WHERE superseded_by IS NULL AND ${where}
       GROUP BY artist_name, album_name
       ORDER BY ms DESC, streams DESC, name ASC
       ${limitSql}`,
    )
    .all(...params, ...(limit === undefined ? [] : [limit])) as RawTopRow[];
  return rows.map(mapTopRow);
}

export function topAlbums(db: DatabaseSync, range: Range | DateRange, now: number, limit = 50): TopRow[] {
  return queryTopAlbums(db, 'ended_at BETWEEN ? AND ?', bounds(range, now), limit);
}

type RawPlayRow = {
  id: number;
  track_id: string;
  track_name: string;
  artist_name: string;
  album_name: string;
  started_at: number;
  ended_at: number;
  ms_played: number;
  track_ms: number | null;
  source: 'live' | 'backstop' | 'import';
  skipped: number | null;
  offline: number | null;
  shuffle: number | null;
};

function mapPlayRow(r: RawPlayRow): PlayRow {
  return {
    id: r.id,
    trackId: r.track_id,
    trackName: r.track_name,
    artistName: r.artist_name,
    albumName: r.album_name,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    msPlayed: r.ms_played,
    trackMs: r.track_ms,
    source: r.source === 'backstop' ? 'estimated' : r.source,
    skipped: r.skipped === 1,
    offline: r.offline === 1,
    shuffle: r.shuffle === 1,
  };
}

function queryPlayRows(
  db: DatabaseSync,
  where: string,
  params: SQLInputValue[],
  limit?: number,
  offset = 0,
): PlayRow[] {
  const limitSql = limit === undefined ? '' : 'LIMIT ? OFFSET ?';
  const rows = db
    .prepare(
      `SELECT
         p.id, p.track_id, p.track_name, p.artist_name, p.album_name,
         p.started_at, p.ended_at, p.ms_played,
         COALESCE(p.track_ms, (SELECT MAX(p2.track_ms) FROM plays p2 WHERE p2.track_id = p.track_id)) AS track_ms,
         p.source, p.skipped, p.offline, p.shuffle
       FROM plays p
       WHERE p.superseded_by IS NULL AND ${where}
       ORDER BY p.started_at DESC, p.id DESC
       ${limitSql}`,
    )
    .all(...params, ...(limit === undefined ? [] : [limit, offset])) as RawPlayRow[];
  return rows.map(mapPlayRow);
}

export function recentPlays(db: DatabaseSync, limit = 20, offset = 0): PlayRow[] {
  return queryPlayRows(db, '1 = 1', [], limit, offset);
}

export function latestPlay(db: DatabaseSync): PlayRow | null {
  return recentPlays(db, 1, 0)[0] ?? null;
}

export function trackPage(
  db: DatabaseSync,
  trackId: string,
): { trackName: string; artistName: string; albumName: string; trackMs: number | null; summary: Summary } | null {
  const newest = db
    .prepare(
      `SELECT track_name, artist_name, album_name
       FROM plays
       WHERE superseded_by IS NULL AND track_id = ?
       ORDER BY ended_at DESC, id DESC
       LIMIT 1`,
    )
    .get(trackId) as { track_name: string; artist_name: string; album_name: string } | undefined;
  if (!newest) return null;

  const len = db
    .prepare('SELECT MAX(track_ms) AS track_ms FROM plays WHERE track_id = ?')
    .get(trackId) as { track_ms: number | null };
  const { tracks: _, ...summary } = querySummary(db, 'track_id = ?', [trackId]);

  return {
    trackName: newest.track_name,
    artistName: newest.artist_name,
    albumName: newest.album_name,
    trackMs: len.track_ms,
    summary,
  };
}

export function trackPlays(
  db: DatabaseSync,
  trackId: string,
  limit?: number,
  offset = 0,
): PlayRow[] {
  return queryPlayRows(db, 'p.track_id = ?', [trackId], limit, offset);
}

export function artistPage(
  db: DatabaseSync,
  artistName: string,
): { summary: Summary; topSong: TopRow | null; topAlbum: TopRow | null; songs: TopRow[]; albums: TopRow[] } | null {
  const { tracks, ...summary } = querySummary(db, 'artist_name = ?', [artistName]);
  if (tracks === 0) return null;

  const songs = queryTopTracks(db, 'artist_name = ?', [artistName]);
  const albums = queryTopAlbums(db, 'artist_name = ?', [artistName]);
  return {
    summary,
    topSong: songs[0] ?? null,
    topAlbum: albums[0] ?? null,
    songs,
    albums,
  };
}

export function albumPage(
  db: DatabaseSync,
  artistName: string,
  albumName: string,
): { summary: Summary; topSong: TopRow | null; songs: TopRow[] } | null {
  const { tracks, ...summary } = querySummary(
    db,
    'artist_name = ? AND album_name = ?',
    [artistName, albumName],
  );
  if (tracks === 0) return null;

  const songs = queryTopTracks(db, 'artist_name = ? AND album_name = ?', [artistName, albumName]);
  return {
    summary,
    topSong: songs[0] ?? null,
    songs,
  };
}
