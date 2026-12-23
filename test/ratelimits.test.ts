import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { openDb } from '../src/db.ts';
import { rateLimitSummary } from '../src/ratelimits.ts';

test('rate limit summary for the last 7 days', () => {
  const db = openDb(':memory:');
  const now = Date.parse('2026-12-21T15:00:00Z');
  const day = 86_400_000;
  const insert = db.prepare(
    'INSERT INTO rate_limit_log (at, endpoint, reason, retry_after_s) VALUES (?, ?, ?, ?)',
  );

  // Older than 7 days: excluded from count7d & longestWaitS, still in rows (up to 100)
  insert.run(now - 8 * day, '/me/player/currently-playing', 'QUOTA_EXCEEDED', 999);
  insert.run(now - 2 * day, '/me/player/currently-playing', null, 12);
  insert.run(now - 1 * day, '/me/player/recently-played', null, 15);

  const summary = rateLimitSummary(db, now);
  assert.equal(summary.count7d, 2);
  assert.equal(summary.longestWaitS, 15);
  assert.deepEqual(summary.rows, [
    { at: now - 1 * day, endpoint: '/me/player/recently-played', reason: null, retryAfterS: 15 },
    { at: now - 2 * day, endpoint: '/me/player/currently-playing', reason: null, retryAfterS: 12 },
    {
      at: now - 8 * day,
      endpoint: '/me/player/currently-playing',
      reason: 'QUOTA_EXCEEDED',
      retryAfterS: 999,
    },
  ]);

  // Verify 100-row limit
  for (let i = 0; i < 110; i++) {
    insert.run(now + i, '/me/player/currently-playing', null, 5);
  }
  assert.equal(rateLimitSummary(db, now + 110).rows.length, 100);
  db.close();
});
