import type { DatabaseSync } from 'node:sqlite';
import type { ImportRow, ParsedExport } from './parse.ts';

export type ImportPreview = {
  found: number;
  rangeStart: number;
  rangeEnd: number;
  newPlays: number;
  alreadyImported: number;
  replacesLive: number;
  replacesEstimated: number;
};

export type ImportResult = {
  importId: number;
  playsAdded: number;
  superseded: number;
  rangeStart: number;
  rangeEnd: number;
};

function rangeBounds(rows: ImportRow[]): { rangeStart: number; rangeEnd: number } {
  if (rows.length === 0) return { rangeStart: 0, rangeEnd: 0 };
  let rangeStart = rows[0].endedAt;
  let rangeEnd = rows[0].endedAt;
  for (let i = 1; i < rows.length; i++) {
    const t = rows[i].endedAt;
    if (t < rangeStart) rangeStart = t;
    if (t > rangeEnd) rangeEnd = t;
  }
  return { rangeStart, rangeEnd };
}

function toSqlFlag(v: boolean | null): number | null {
  return v === null ? null : v ? 1 : 0;
}

function spanCondition(spans: { start: number; end: number }[]): { sql: string; params: number[] } {
  if (spans.length === 0) return { sql: '0', params: [] };
  const parts: string[] = [];
  const params: number[] = [];
  for (const s of spans) {
    parts.push('((started_at + ended_at) / 2.0) BETWEEN ? AND ?');
    params.push(s.start, s.end);
  }
  return { sql: `(${parts.join(' OR ')})`, params };
}

export function previewImport(db: DatabaseSync, parsed: ParsedExport): ImportPreview {
  const { rows, spans } = parsed;
  const { rangeStart, rangeEnd } = rangeBounds(rows);
  if (rows.length === 0) {
    return {
      found: 0,
      rangeStart,
      rangeEnd,
      newPlays: 0,
      alreadyImported: 0,
      replacesLive: 0,
      replacesEstimated: 0,
    };
  }

  const existing = new Set<string>();
  const existingRows = db
    .prepare(
      `SELECT track_id, ended_at, ms_played FROM plays
       WHERE source = 'import' AND ended_at BETWEEN ? AND ?`,
    )
    .all(rangeStart, rangeEnd) as Array<{ track_id: string; ended_at: number; ms_played: number }>;
  for (const r of existingRows) {
    existing.add(`${r.track_id}\u0000${r.ended_at}\u0000${r.ms_played}`);
  }

  let newPlays = 0;
  let alreadyImported = 0;
  for (const r of rows) {
    const key = `${r.trackId}\u0000${r.endedAt}\u0000${r.msPlayed}`;
    if (existing.has(key)) {
      alreadyImported++;
    } else {
      existing.add(key);
      newPlays++;
    }
  }

  let replacesLive = 0;
  let replacesEstimated = 0;
  const span = spanCondition(spans);
  if (spans.length > 0) {
    const replaced = db
      .prepare(
        `SELECT source, COUNT(*) AS n FROM plays
         WHERE source IN ('live', 'backstop')
           AND superseded_by IS NULL
           AND ${span.sql}
         GROUP BY source`,
      )
      .all(...span.params) as Array<{ source: string; n: number }>;
    for (const r of replaced) {
      if (r.source === 'live') replacesLive = r.n;
      else if (r.source === 'backstop') replacesEstimated = r.n;
    }
  }

  return {
    found: rows.length,
    rangeStart,
    rangeEnd,
    newPlays,
    alreadyImported,
    replacesLive,
    replacesEstimated,
  };
}

export function runImport(
  db: DatabaseSync,
  parsed: ParsedExport,
  now: number = Date.now(),
): ImportResult {
  const { rows, fileNames, spans } = parsed;
  const { rangeStart, rangeEnd } = rangeBounds(rows);
  const span = spanCondition(spans);

  db.exec('BEGIN');
  try {
    const info = db
      .prepare('INSERT INTO imports (created_at, file_names) VALUES (?, ?)')
      .run(now, JSON.stringify(fileNames));
    const importId = Number(info.lastInsertRowid);

    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO plays (
        track_id, track_name, artist_name, album_name,
        artist_ids, track_ms, started_at, ended_at, ms_played,
        source, estimated, skipped, offline, shuffle, platform, reason_start, reason_end,
        import_id
      ) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, 'import', 0, ?, ?, ?, ?, ?, ?, ?)`,
    );

    let playsAdded = 0;
    for (const r of rows) {
      const res = insertStmt.run(
        r.trackId,
        r.trackName,
        r.artistName,
        r.albumName,
        r.endedAt - r.msPlayed,
        r.endedAt,
        r.msPlayed,
        toSqlFlag(r.skipped),
        toSqlFlag(r.offline),
        toSqlFlag(r.shuffle),
        r.platform,
        r.reasonStart,
        r.reasonEnd,
        importId,
      );
      playsAdded += Number(res.changes);
    }

    let superseded = 0;
    if (spans.length > 0) {
      const supRes = db
        .prepare(
          `UPDATE plays
           SET superseded_by = ?
           WHERE source IN ('live', 'backstop')
             AND superseded_by IS NULL
             AND ${span.sql}`,
        )
        .run(importId, ...span.params);
      superseded = Number(supRes.changes);
    }

    db.prepare(
      `UPDATE imports
       SET plays_added = ?, superseded = ?, range_start = ?, range_end = ?
       WHERE id = ?`,
    ).run(playsAdded, superseded, rangeStart, rangeEnd, importId);

    db.exec('COMMIT');
    return { importId, playsAdded, superseded, rangeStart, rangeEnd };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
