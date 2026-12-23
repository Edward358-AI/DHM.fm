import type { DatabaseSync } from 'node:sqlite';
import { latestPlay } from '../stats.ts';
import type { TrackerStatus } from '../tracker/poller.ts';
import { isoDay } from './dates.ts';
import { trackerLabel } from './layout.ts';

/** What the browser checks every 5 s. Each page also carries the state it was drawn with, to compare against. */
export function liveState(db: DatabaseSync, status: TrackerStatus, now: number) {
  const c = status.current;
  return {
    label: trackerLabel(status, now),
    retryAt: status.retryAt,
    quota: status.quota,
    lastPollAt: status.lastPollAt,
    nowPlaying: c && {
      trackId: c.trackId,
      trackName: c.trackName,
      artistName: c.artistName,
      albumName: c.albumName,
      isPlaying: c.lastPlaying,
      progressMs: c.lastProgressMs,
      durationMs: c.durationMs,
      countedMs: c.msPlayed,
      at: c.lastAt,
    },
    latestPlayId: latestPlay(db)?.id ?? null,
    now,
    day: isoDay(now),
  };
}
