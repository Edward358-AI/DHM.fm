import type { DatabaseSync } from 'node:sqlite';

const SEVEN_DAYS_MS = 7 * 86_400_000;

export function rateLimitSummary(
  db: DatabaseSync,
  now: number = Date.now(),
): {
  count7d: number;
  longestWaitS: number | null;
  rows: { at: number; endpoint: string; reason: string | null; retryAfterS: number | null }[];
} {
  const agg = db
    .prepare(
      `SELECT COUNT(*) AS cnt, MAX(retry_after_s) AS longest
       FROM rate_limit_log
       WHERE at >= ?`,
    )
    .get(now - SEVEN_DAYS_MS) as { cnt: number; longest: number | null };

  const rawRows = db
    .prepare(
      `SELECT at, endpoint, reason, retry_after_s
       FROM rate_limit_log
       ORDER BY at DESC, id DESC
       LIMIT 100`,
    )
    .all() as Array<{
    at: number;
    endpoint: string;
    reason: string | null;
    retry_after_s: number | null;
  }>;

  return {
    count7d: agg.cnt,
    longestWaitS: agg.longest,
    rows: rawRows.map((r) => ({
      at: r.at,
      endpoint: r.endpoint,
      reason: r.reason,
      retryAfterS: r.retry_after_s,
    })),
  };
}
