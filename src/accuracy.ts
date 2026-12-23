import type { DatabaseSync } from 'node:sqlite';

export type DayRow = {
  day: string;
  start: number;
  trackedMs: number;
  exportMs: number;
};

export type AccuracyReport = {
  importId: number;
  importedAt: number;
  days: DayRow[];
  trackedMs: number;
  exportMs: number;
  diffPct: number | null;
};

function localDayKey(ts: number): { day: string; start: number } {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = d.getMonth();
  const date = d.getDate();
  const day = `${y}-${String(m + 1).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
  return { day, start: new Date(y, m, date).getTime() };
}

export function accuracyReport(db: DatabaseSync, importId: number): AccuracyReport {
  const imp = db
    .prepare('SELECT id, created_at FROM imports WHERE id = ?')
    .get(importId) as { id: number; created_at: number } | undefined;
  if (!imp) throw new Error(`Import ${importId} not found`);

  const trackStartRow = db
    .prepare("SELECT MIN(started_at) AS min_t FROM plays WHERE source = 'live'")
    .get() as { min_t: number | null };
  const trackingStart = trackStartRow.min_t;
  if (trackingStart === null) {
    return { importId, importedAt: imp.created_at, days: [], trackedMs: 0, exportMs: 0, diffPct: null };
  }

  const byDay = new Map<string, DayRow>();
  const getDay = (ts: number): DayRow => {
    const { day, start } = localDayKey(ts);
    let entry = byDay.get(day);
    if (!entry) {
      entry = { day, start, trackedMs: 0, exportMs: 0 };
      byDay.set(day, entry);
    }
    return entry;
  };

  const superseded = db
    .prepare('SELECT ended_at, ms_played FROM plays WHERE superseded_by = ? AND ended_at > ?')
    .all(importId, trackingStart) as Array<{ ended_at: number; ms_played: number }>;
  for (const r of superseded) {
    getDay(r.ended_at).trackedMs += r.ms_played;
  }

  const imported = db
    .prepare("SELECT ended_at, ms_played FROM plays WHERE source = 'import' AND import_id = ? AND ended_at > ?")
    .all(importId, trackingStart) as Array<{ ended_at: number; ms_played: number }>;
  for (const r of imported) {
    getDay(r.ended_at).exportMs += r.ms_played;
  }

  const days = [...byDay.values()].sort((a, b) => a.start - b.start);
  let trackedMs = 0;
  let exportMs = 0;
  for (const d of days) {
    trackedMs += d.trackedMs;
    exportMs += d.exportMs;
  }

  return {
    importId,
    importedAt: imp.created_at,
    days,
    trackedMs,
    exportMs,
    diffPct: exportMs === 0 ? null : ((trackedMs - exportMs) / exportMs) * 100,
  };
}

export function latestAccuracy(db: DatabaseSync): AccuracyReport | null {
  const row = db
    .prepare('SELECT id FROM imports WHERE superseded > 0 ORDER BY created_at DESC, id DESC LIMIT 1')
    .get() as { id: number } | undefined;
  return row ? accuracyReport(db, row.id) : null;
}

export function biggestGaps(days: DayRow[], n = 5): DayRow[] {
  return [...days]
    .sort((a, b) => Math.abs(b.exportMs - b.trackedMs) - Math.abs(a.exportMs - a.trackedMs))
    .slice(0, n);
}

export function weekly(days: DayRow[]): DayRow[] {
  const byWeek = new Map<string, DayRow>();
  for (const d of days) {
    const dt = new Date(d.start);
    const offset = (dt.getDay() + 6) % 7; // Monday = 0, Sunday = 6
    const mon = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - offset);
    const { day, start } = localDayKey(mon.getTime());
    let entry = byWeek.get(day);
    if (!entry) {
      entry = { day, start, trackedMs: 0, exportMs: 0 };
      byWeek.set(day, entry);
    }
    entry.trackedMs += d.trackedMs;
    entry.exportMs += d.exportMs;
  }
  return [...byWeek.values()].sort((a, b) => a.start - b.start);
}
