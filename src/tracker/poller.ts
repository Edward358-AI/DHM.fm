import type { DatabaseSync } from 'node:sqlite';
import { deleteSetting, getSetting, insertPlay, setSetting, type Play } from '../db.ts';
import { NotConnected, RateLimited, type RecentItem, type SpotifyClient } from '../spotify.ts';
import { CROSSFADE_MS, finish, step, type Current, type Sample, type TrackerState } from './plays.ts';

const POLL_ACTIVE_MS = 5_000;
const POLL_IDLE_MS = 30_000;
const IDLE_THRESHOLD_MS = 300_000;
const BACKSTOP_INTERVAL_MS = 300_000;
const BACKSTOP_WINDOW_MS = 60_000;
// Spotify's recent plays list leaves out anything shorter.
const MIN_LISTED_MS = 30_000;
// Longer than an update or a reboot takes. After that, too much could have played to call it one play.
const RESUME_MS = 300_000;
// A missed song is found minutes after it ends, or once the same song playing again is over.
const ANSWERS_KEPT_MS = 3_600_000;
// Checks are at most 30 s apart, plus the time an answer takes.
const CHECK_GAP_MS = 40_000;
// Spotify lists a song as it ends. One that turns up later was played offline, where checks can't see it.
const LISTED_LATE_MS = BACKSTOP_INTERVAL_MS + 60_000;
// The listed plays that weren't counted, as JSON. The answers that ruled them out are gone after an hour or a restart.
const NOT_PLAYED_KEY = 'not_played';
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

/** No trackId means the check failed; null means nothing was playing. */
type Answer = { at: number; said: string; trackId?: string | null };

type Previous = {
  id: number;
  source: Play['source'];
  track_id: string;
  ms_played: number;
  ended_at: number;
};

/** Spotify lists a song when it ends, so a tracked part with no entry of its own ended with this one. */
function isSamePlay(previous: Previous, item: RecentItem, items: RecentItem[]): boolean {
  return (
    previous.source === 'live' &&
    previous.track_id === item.trackId &&
    previous.ms_played >= MIN_LISTED_MS &&
    !items.some(
      (o) =>
        o.trackId === item.trackId &&
        o.playedAt >= previous.ended_at - CROSSFADE_MS &&
        o.playedAt < item.playedAt,
    )
  );
}

const itemKey = (item: RecentItem): string => `${item.trackId} ${item.playedAt}`;

/** Whether the tracker was checking all through this time, and every answer was something other than this song. */
function neverPlaying(trackId: string, startedAt: number, endedAt: number, answers: Answer[]): boolean {
  const during = answers.filter((a) => a.at >= startedAt && a.at <= endedAt);
  const times = [startedAt, ...during.map((a) => a.at), endedAt];
  return (
    during.length >= 2 &&
    during.every((a) => a.trackId !== undefined && a.trackId !== trackId) &&
    times.every((at, i) => i === 0 || at - times[i - 1] <= CHECK_GAP_MS)
  );
}

/** Spotify's answers are the only way to tell why live tracking didn't see a song. */
function logAnswers(label: string, item: RecentItem, startedAt: number, answers: Answer[]): void {
  const before = answers.filter((a) => a.at <= item.playedAt);
  if (before.length === 0) return;
  const counts = new Map<string, number>();
  for (const { at, said } of before) if (at >= startedAt) counts.set(said, (counts.get(said) ?? 0) + 1);
  const list = [...counts].map(([said, n]) => `${said} (${n}x)`).join(', ') || 'none';
  console.log(`${label}: ${item.trackName}, ended ${new Date(item.playedAt).toISOString()}. Spotify's answers: ${list}`);
}

export function backstop(
  db: DatabaseSync,
  items: RecentItem[],
  current: Current | null,
  answers: Answer[] = [],
  listedAt: Map<string, number> = new Map(),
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
    `SELECT id, source, track_id, ms_played, ended_at FROM plays
     WHERE superseded_by IS NULL AND ended_at < ? ORDER BY ended_at DESC LIMIT 1`,
  );
  const finishStmt = db.prepare(
    'UPDATE plays SET ms_played = ms_played + ?, ended_at = ?, seen_until = ? WHERE id = ?',
  );
  const notPlayed = new Set<string>(JSON.parse(getSetting(db, NOT_PLAYED_KEY) ?? '[]'));
  let added = 0;
  // Oldest first, so the play before each one is already stored.
  for (const item of items.toSorted((a, b) => a.playedAt - b.playedAt)) {
    if (current && current.trackId === item.trackId && item.playedAt >= current.startedAt - BACKSTOP_WINDOW_MS) {
      continue;
    }
    if (matchStmt.get({ id: item.trackId, playedAt: item.playedAt, fade: CROSSFADE_MS, window: BACKSTOP_WINDOW_MS })) {
      continue;
    }
    const previous = previousStmt.get(item.playedAt) as Previous | undefined;
    const free = previous ? item.playedAt - previous.ended_at : Infinity;
    if (previous && isSamePlay(previous, item, items)) {
      const left = Math.max(0, item.durationMs - previous.ms_played);
      // Checks are at most 30 s apart, so a longer part was only missed if the song played straight on.
      const unseen = left <= POLL_IDLE_MS + POLL_ACTIVE_MS || free <= left + CROSSFADE_MS ? Math.min(left, free) : 0;
      finishStmt.run(unseen, unseen > 0 ? item.playedAt : previous.ended_at, item.playedAt, previous.id);
      continue;
    }
    const msPlayed =
      item.durationMs - free <= CROSSFADE_MS
        ? item.durationMs
        : Math.min(item.durationMs, Math.max(free, MIN_LISTED_MS));
    const startedAt = item.playedAt - msPlayed;
    const key = itemKey(item);
    if (notPlayed.has(key)) continue;
    const onTime = (listedAt.get(key) ?? Infinity) - item.playedAt <= LISTED_LATE_MS;
    if (onTime && neverPlaying(item.trackId, startedAt, item.playedAt, answers)) {
      notPlayed.add(key);
      const listed = new Set(items.map(itemKey));
      setSetting(db, NOT_PLAYED_KEY, JSON.stringify([...notPlayed].filter((k) => listed.has(k))));
      logAnswers('Not counted', item, startedAt, answers);
      continue;
    }
    insertPlay(db, {
      trackId: item.trackId,
      trackName: item.trackName,
      artistName: item.artistName,
      albumName: item.albumName,
      artistIds: item.artistIds,
      trackMs: item.durationMs,
      startedAt,
      endedAt: item.playedAt,
      msPlayed,
      source: 'backstop',
      estimated: true,
      seenUntil: null,
    });
    logAnswers('Missed live', item, startedAt, answers);
    added++;
  }
  return added;
}

/** Time counts by the clock, so a rewind or a stuck position makes a play longer than its song. This tells them apart. */
function logSlowPosition(c: Current | null, s: Sample): void {
  if (!c?.lastPlaying || s.trackId !== c.trackId || !s.isPlaying) return;
  const passed = s.at - c.lastAt;
  if (s.progressMs - c.lastProgressMs >= passed - 3_000) return;
  const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  console.log(`Position went from ${sec(c.lastProgressMs)} to ${sec(s.progressMs)} in ${sec(passed)}: ${c.trackName}`);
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
  private answers: Answer[] = [];
  /** When each play on Spotify's list was first seen there. */
  private listedAt = new Map<string, number>();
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
    if (play.msPlayed <= 0) return;
    // A song that went on after a blank answer keeps its start, so it takes over the part already stored.
    const { changes } = this.db
      .prepare(
        `UPDATE plays SET ended_at = ?, ms_played = ?, seen_until = ?
         WHERE source = 'live' AND superseded_by IS NULL AND track_id = ? AND started_at = ?`,
      )
      .run(play.endedAt, play.msPlayed, play.seenUntil, play.trackId, play.startedAt);
    if (changes === 0) insertPlay(this.db, play);
  }

  private keepAnswer(at: number, said: string, trackId?: string | null): void {
    this.answers = this.answers.filter((a) => a.at > at - ANSWERS_KEPT_MS);
    this.answers.push({ at, said, trackId });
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
        this.keepAnswer(
          t,
          sample.trackId === null ? 'nothing playing' : `${sample.isPlaying ? 'playing' : 'paused on'} ${sample.trackName}`,
          sample.trackId,
        );
        this.lastPollAt = t;
        this.liveRetryAt = null;
        logSlowPosition(this.trackerState.current, sample);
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
        this.keepAnswer(t, err instanceof Error ? err.message : String(err));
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
        this.listedAt = new Map(recent.map((i) => [itemKey(i), this.listedAt.get(itemKey(i)) ?? t]));
        backstop(this.db, recent, this.trackerState.current, this.answers, this.listedAt);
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
