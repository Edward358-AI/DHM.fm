import type { DatabaseSync } from 'node:sqlite';
import { deleteSetting, getSetting, insertPlay, setSetting, type Play } from '../db.ts';
import { NotConnected, RateLimited, type RecentItem, type SpotifyClient } from '../spotify.ts';
import { CROSSFADE_MS, finish, step, type Current, type TrackerState } from './plays.ts';

const POLL_ACTIVE_MS = 5_000;
const POLL_IDLE_MS = 30_000;
const IDLE_THRESHOLD_MS = 300_000;
const BACKSTOP_INTERVAL_MS = 300_000;
const BACKSTOP_WINDOW_MS = 60_000;
// Spotify's recent plays list leaves out anything shorter.
const MIN_LISTED_MS = 30_000;
// Longer than an update or a reboot takes. After that, too much could have played to call it one play.
const RESUME_MS = 300_000;
// Holds a TrackerState as JSON. If that type changes, handle the old shape here: updates are when this is read.
const STATE_KEY = 'tracker_state';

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
  // played_at is when a play ended. On repeat, the previous play ends as this one starts, so a match must be nearer the end.
  const matchStmt = db.prepare(
    `SELECT 1 FROM plays
     WHERE superseded_by IS NULL AND track_id = $id AND CASE source
       WHEN 'backstop' THEN ABS(ended_at - $playedAt) <= $fade
       ELSE $playedAt BETWEEN MIN(started_at + $fade, ended_at - $fade) AND COALESCE(seen_until, ended_at) + $window
     END
     LIMIT 1`,
  );
  const previousStmt = db.prepare(
    'SELECT ended_at FROM plays WHERE superseded_by IS NULL AND ended_at < ? ORDER BY ended_at DESC LIMIT 1',
  );
  let added = 0;
  // Oldest first, so the play before each one is already stored.
  for (const item of items.toSorted((a, b) => a.playedAt - b.playedAt)) {
    if (current && current.trackId === item.trackId && item.playedAt >= current.startedAt - BACKSTOP_WINDOW_MS) {
      continue;
    }
    if (matchStmt.get({ id: item.trackId, playedAt: item.playedAt, fade: CROSSFADE_MS, window: BACKSTOP_WINDOW_MS })) {
      continue;
    }
    const previousEnd = previousStmt.get(item.playedAt)?.ended_at;
    const free = previousEnd == null ? Infinity : item.playedAt - Number(previousEnd);
    const msPlayed =
      item.durationMs - free <= CROSSFADE_MS
        ? item.durationMs
        : Math.min(item.durationMs, Math.max(free, MIN_LISTED_MS));
    insertPlay(db, {
      trackId: item.trackId,
      trackName: item.trackName,
      artistName: item.artistName,
      albumName: item.albumName,
      artistIds: item.artistIds,
      trackMs: item.durationMs,
      startedAt: item.playedAt - msPlayed,
      endedAt: item.playedAt,
      msPlayed,
      source: 'backstop',
      estimated: true,
      seenUntil: null,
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
  private liveRetryAt: number | null = null;
  private nextBackstopAt = 0;
  private idleSince: number | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<number> | null = null;

  constructor(db: DatabaseSync, source: TrackerSource, now: () => number = () => Date.now()) {
    this.db = db;
    this.source = source;
    this.now = now;
    this.resume();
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
    if (this.trackerState.lastAt !== null) {
      setSetting(this.db, STATE_KEY, JSON.stringify(this.trackerState));
      this.trackerState = { current: null, lastAt: null };
    }
  }

  private resume(): void {
    const saved = getSetting(this.db, STATE_KEY);
    if (saved === undefined) return;
    const state = JSON.parse(saved) as TrackerState;
    if (this.now() - (state.lastAt ?? 0) <= RESUME_MS) this.trackerState = state;
    else if (state.current) this.savePlay(finish(state.current));
    deleteSetting(this.db, STATE_KEY);
  }

  private savePlay(play: Play): void {
    if (play.msPlayed > 0) insertPlay(this.db, play);
  }

  private async poll(): Promise<number> {
    const t = this.now();
    let liveDelay = POLL_IDLE_MS;
    let skipBackstop = false;

    if (this.liveRetryAt !== null && t < this.liveRetryAt) {
      liveDelay = this.liveRetryAt - t;
    } else {
      try {
        const sample = await this.source.currentlyPlaying();
        this.lastPollAt = t;
        this.liveRetryAt = null;
        const next = step(this.trackerState, sample);
        this.trackerState = next.state;
        for (const play of next.finished) this.savePlay(play);
        this.state = 'ok';
        this.quota = false;
        this.retryAt = null;

        if (this.trackerState.current?.lastPlaying) {
          this.idleSince = null;
          liveDelay = POLL_ACTIVE_MS;
        } else {
          if (this.idleSince === null) this.idleSince = t;
          liveDelay = t - this.idleSince >= IDLE_THRESHOLD_MS ? POLL_IDLE_MS : POLL_ACTIVE_MS;
        }
      } catch (err) {
        if (err instanceof RateLimited) {
          const waitMs = err.retryAfterS * 1000;
          this.state = 'rate-limited';
          this.quota = err.quota;
          this.retryAt = t + waitMs;
          this.liveRetryAt = t + waitMs;
          liveDelay = waitMs;
          if (!err.quota) {
            this.nextBackstopAt = Math.max(this.nextBackstopAt, t + waitMs);
            skipBackstop = true;
          }
        } else if (err instanceof NotConnected) {
          this.state = 'disconnected';
          this.quota = false;
          this.retryAt = null;
          this.liveRetryAt = null;
          liveDelay = POLL_IDLE_MS;
          this.nextBackstopAt = Math.max(this.nextBackstopAt, t + POLL_IDLE_MS);
          skipBackstop = true;
        } else {
          console.error('Tracker poll error:', err);
          liveDelay = POLL_IDLE_MS;
          this.nextBackstopAt = Math.max(this.nextBackstopAt, t + POLL_IDLE_MS);
          skipBackstop = true;
        }
      }
    }

    if (!skipBackstop && t >= this.nextBackstopAt) {
      try {
        const recent = await this.source.recentlyPlayed();
        backstop(this.db, recent, this.trackerState.current);
        this.nextBackstopAt = t + BACKSTOP_INTERVAL_MS;
      } catch (err) {
        if (err instanceof RateLimited) {
          const waitMs = err.retryAfterS * 1000;
          this.nextBackstopAt = t + waitMs;
          if (!err.quota) {
            this.state = 'rate-limited';
            this.quota = false;
            this.retryAt = t + waitMs;
            this.liveRetryAt = Math.max(this.liveRetryAt ?? 0, t + waitMs);
            liveDelay = Math.max(liveDelay, waitMs);
          }
        } else if (err instanceof NotConnected) {
          this.state = 'disconnected';
          this.quota = false;
          this.retryAt = null;
          this.nextBackstopAt = t + POLL_IDLE_MS;
        } else {
          console.error('Backstop poll error:', err);
          this.nextBackstopAt = t + BACKSTOP_INTERVAL_MS;
        }
      }
    }

    const backstopDelay = Math.max(0, this.nextBackstopAt - t);
    return Math.min(liveDelay, backstopDelay);
  }
}
