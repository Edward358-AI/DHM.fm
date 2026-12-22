import type { DatabaseSync } from 'node:sqlite';
import { insertPlay } from '../db.ts';
import { NotConnected, RateLimited, type RecentItem, type SpotifyClient } from '../spotify.ts';
import { finish, step, type Current, type TrackerState } from './plays.ts';

const POLL_ACTIVE_MS = 5_000;
const POLL_IDLE_MS = 30_000;
const IDLE_THRESHOLD_MS = 300_000;
const BACKSTOP_INTERVAL_MS = 300_000;
const BACKSTOP_WINDOW_MS = 60_000;

export type TrackerSource = Pick<SpotifyClient, 'currentlyPlaying' | 'recentlyPlayed'>;

export type TrackerStatus = {
  state: 'ok' | 'disconnected' | 'rate-limited';
  quota: boolean;
  retryAt: number | null;
  current: Current | null;
  lastPollAt: number | null;
};

export function backstop(
  db: DatabaseSync,
  items: RecentItem[],
  current: Current | null,
): number {
  const matchStmt = db.prepare(
    `SELECT 1 FROM plays
     WHERE superseded_by IS NULL AND track_id = ?
       AND ? BETWEEN started_at - ? AND ended_at + ?
     LIMIT 1`,
  );
  let added = 0;
  for (const item of items) {
    if (current && current.trackId === item.trackId && item.playedAt >= current.startedAt - BACKSTOP_WINDOW_MS) {
      continue;
    }
    if (matchStmt.get(item.trackId, item.playedAt, BACKSTOP_WINDOW_MS, BACKSTOP_WINDOW_MS)) {
      continue;
    }
    insertPlay(db, {
      trackId: item.trackId,
      trackName: item.trackName,
      artistName: item.artistName,
      albumName: item.albumName,
      artistIds: item.artistIds,
      trackMs: item.durationMs,
      startedAt: item.playedAt - item.durationMs,
      endedAt: item.playedAt,
      msPlayed: item.durationMs,
      source: 'backstop',
      estimated: true,
    });
    added++;
  }
  return added;
}

export class Poller {
  private db: DatabaseSync;
  private source: TrackerSource;
  private now: () => number;
  private trackerState: TrackerState = { current: null, lastAt: null };
  private state: TrackerStatus['state'] = 'ok';
  private quota = false;
  private retryAt: number | null = null;
  private lastPollAt: number | null = null;
  private lastBackstopAt: number | null = null;
  private idleSince: number | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<number> | null = null;

  constructor(db: DatabaseSync, source: TrackerSource, now: () => number = () => Date.now()) {
    this.db = db;
    this.source = source;
    this.now = now;
  }

  status(): TrackerStatus {
    return {
      state: this.state,
      quota: this.quota,
      retryAt: this.retryAt,
      current: this.trackerState.current,
      lastPollAt: this.lastPollAt,
    };
  }

  async runOnce(): Promise<number> {
    if (this.inFlight) return this.inFlight;
    const p = this.poll();
    this.inFlight = p;
    try {
      return await p;
    } finally {
      this.inFlight = null;
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = async () => {
      if (!this.running) return;
      const delay = await this.runOnce();
      if (!this.running) return;
      this.timer = setTimeout(loop, delay);
    };
    this.timer = setTimeout(loop, 0);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) await this.inFlight;
    if (this.trackerState.current) {
      insertPlay(this.db, finish(this.trackerState.current));
      this.trackerState = { ...this.trackerState, current: null };
    }
  }

  private async poll(): Promise<number> {
    const t = this.now();
    this.lastPollAt = t;
    try {
      const sample = await this.source.currentlyPlaying();
      const next = step(this.trackerState, sample);
      this.trackerState = next.state;
      for (const play of next.finished) {
        insertPlay(this.db, play);
      }

      if (this.lastBackstopAt === null || t - this.lastBackstopAt >= BACKSTOP_INTERVAL_MS) {
        const recent = await this.source.recentlyPlayed();
        backstop(this.db, recent, this.trackerState.current);
        this.lastBackstopAt = t;
      }

      this.state = 'ok';
      this.quota = false;
      this.retryAt = null;

      if (this.trackerState.current?.lastPlaying) {
        this.idleSince = null;
        return POLL_ACTIVE_MS;
      }
      if (this.idleSince === null) this.idleSince = t;
      return t - this.idleSince >= IDLE_THRESHOLD_MS ? POLL_IDLE_MS : POLL_ACTIVE_MS;
    } catch (err) {
      if (err instanceof RateLimited) {
        this.state = 'rate-limited';
        this.quota = err.quota;
        this.retryAt = t + err.retryAfterS * 1000;
        return err.retryAfterS * 1000;
      }
      if (err instanceof NotConnected) {
        this.state = 'disconnected';
        this.quota = false;
        this.retryAt = null;
        return POLL_IDLE_MS;
      }
      console.error('Tracker poll error:', err);
      return POLL_IDLE_MS;
    }
  }
}
