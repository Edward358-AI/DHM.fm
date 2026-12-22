import type { DatabaseSync } from 'node:sqlite';

export const EXPERIMENTS: { key: string; name: string }[] = [
  { key: 'seek', name: 'Seek forward and back' },
  { key: 'switch', name: 'Switch songs mid-song' },
  { key: 'pause', name: 'Long pause' },
  { key: 'repeat-one', name: 'Repeat one' },
  { key: 'early-skip', name: 'Skip in the first seconds' },
  { key: 'crossfade', name: 'Crossfade' },
  { key: 'offline', name: 'Offline on phone' },
  { key: 'private', name: 'Private session' },
  { key: 'switch-device', name: 'Switch devices mid-song' },
];

export type ExperimentRow = {
  key: string;
  name: string;
  note: string;
  state: 'idle' | 'running' | 'waiting' | 'done';
  startedAt: number | null;
  stoppedAt: number | null;
  trackedMs: number;
  exportMs: number;
  diffPct: number | null;
};

const VALID_KEYS = new Set(EXPERIMENTS.map((e) => e.key));
const WINDOW_PAD_MS = 60_000;

function assertKey(key: string): void {
  if (!VALID_KEYS.has(key)) throw new Error(`Unknown experiment key: ${key}`);
}

export function startExperiment(db: DatabaseSync, key: string, now: number = Date.now()): void {
  assertKey(key);
  db.prepare(
    `INSERT INTO experiments (key, started_at, stopped_at)
     VALUES (?, ?, NULL)
     ON CONFLICT(key) DO UPDATE SET started_at = excluded.started_at, stopped_at = NULL`,
  ).run(key, now);
}

export function stopExperiment(db: DatabaseSync, key: string, now: number = Date.now()): void {
  assertKey(key);
  db.prepare(
    `INSERT INTO experiments (key, stopped_at)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET stopped_at = excluded.stopped_at`,
  ).run(key, now);
}

export function setExperimentNote(db: DatabaseSync, key: string, note: string): void {
  assertKey(key);
  db.prepare(
    `INSERT INTO experiments (key, note)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET note = excluded.note`,
  ).run(key, note);
}

export function experimentRows(db: DatabaseSync): ExperimentRow[] {
  const saved = new Map<
    string,
    { started_at: number | null; stopped_at: number | null; note: string }
  >();
  const rows = db
    .prepare('SELECT key, started_at, stopped_at, note FROM experiments')
    .all() as Array<{
    key: string;
    started_at: number | null;
    stopped_at: number | null;
    note: string;
  }>;
  for (const r of rows) saved.set(r.key, r);

  const cov = db
    .prepare('SELECT MAX(range_end) AS max_end FROM imports')
    .get() as { max_end: number | null };
  const maxEnd = cov.max_end;

  const windowStmt = db.prepare(
    `SELECT
       COALESCE(SUM(CASE WHEN source IN ('live', 'backstop') THEN ms_played ELSE 0 END), 0) AS tracked_ms,
       COALESCE(SUM(CASE WHEN source = 'import' THEN ms_played ELSE 0 END), 0) AS export_ms
     FROM plays
     WHERE ended_at BETWEEN ? AND ?`,
  );

  return EXPERIMENTS.map(({ key, name }) => {
    const row = saved.get(key);
    const note = row?.note ?? '';
    const startedAt = row?.started_at ?? null;
    const stoppedAt = row?.stopped_at ?? null;

    if (startedAt === null) {
      return {
        key,
        name,
        note,
        state: 'idle',
        startedAt: null,
        stoppedAt: null,
        trackedMs: 0,
        exportMs: 0,
        diffPct: null,
      };
    }

    if (stoppedAt === null) {
      return {
        key,
        name,
        note,
        state: 'running',
        startedAt,
        stoppedAt: null,
        trackedMs: 0,
        exportMs: 0,
        diffPct: null,
      };
    }

    const done = maxEnd !== null && maxEnd >= stoppedAt;
    const sums = windowStmt.get(startedAt, stoppedAt + WINDOW_PAD_MS) as {
      tracked_ms: number;
      export_ms: number;
    };
    const trackedMs = sums.tracked_ms;
    const exportMs = sums.export_ms;

    return {
      key,
      name,
      note,
      state: done ? 'done' : 'waiting',
      startedAt,
      stoppedAt,
      trackedMs,
      exportMs,
      diffPct: done && exportMs > 0 ? ((trackedMs - exportMs) / exportMs) * 100 : null,
    };
  });
}
