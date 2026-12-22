import type { Play } from '../db.ts';

export type TrackSample = {
  at: number;
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  artistIds: string[];
  isPlaying: boolean;
  progressMs: number;
  durationMs: number;
};

export type Sample = TrackSample | { at: number; trackId: null };

export type Current = Omit<TrackSample, 'at' | 'isPlaying' | 'progressMs'> & {
  startedAt: number;
  endedAt: number;
  lastAt: number;
  lastProgressMs: number;
  lastPlaying: boolean;
  msPlayed: number;
};

export type TrackerState = {
  current: Current | null;
  lastAt: number | null;
};

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function finish(c: Current): Play {
  return {
    trackId: c.trackId,
    trackName: c.trackName,
    artistName: c.artistName,
    albumName: c.albumName,
    artistIds: c.artistIds,
    trackMs: c.durationMs,
    startedAt: c.startedAt,
    endedAt: c.endedAt,
    msPlayed: c.msPlayed,
    source: 'live',
    estimated: false,
    seenUntil: c.lastAt,
  };
}

function startPlay(s: TrackSample, head: number): Current {
  return {
    trackId: s.trackId,
    trackName: s.trackName,
    artistName: s.artistName,
    albumName: s.albumName,
    artistIds: s.artistIds,
    durationMs: s.durationMs,
    startedAt: s.at - head,
    endedAt: s.at,
    lastAt: s.at,
    lastProgressMs: s.progressMs,
    lastPlaying: s.isPlaying,
    msPlayed: head,
  };
}

export function step(state: TrackerState, s: Sample): { state: TrackerState; finished: Play[] } {
  const { current, lastAt } = state;
  const gap = lastAt === null ? 0 : Math.max(0, s.at - lastAt);

  if (s.trackId === null) {
    if (current === null) {
      return { state: { current: null, lastAt: s.at }, finished: [] };
    }
    const tail = current.lastPlaying
      ? clamp(current.durationMs - current.lastProgressMs, 0, gap)
      : 0;
    const ended = finish({
      ...current,
      endedAt: tail > 0 ? current.lastAt + tail : current.endedAt,
      lastAt: current.lastAt + tail,
      msPlayed: current.msPlayed + tail,
    });
    return { state: { current: null, lastAt: s.at }, finished: [ended] };
  }

  if (current === null) {
    const head = lastAt === null || !s.isPlaying ? 0 : clamp(s.progressMs, 0, gap);
    return {
      state: { current: startPlay(s, head), lastAt: s.at },
      finished: [],
    };
  }

  const sameTrack = current.trackId === s.trackId;
  const restart = sameTrack && s.progressMs < 10_000 && s.progressMs < current.lastProgressMs - 10_000;

  if (sameTrack && !restart) {
    const added =
      current.lastPlaying && s.isPlaying && gap <= 20_000
        ? gap
        : clamp(s.progressMs - current.lastProgressMs, 0, gap);
    const endedAt =
      added > 0 ? (s.isPlaying ? s.at : current.lastAt + added) : current.endedAt;
    return {
      state: {
        current: {
          ...current,
          trackName: s.trackName,
          artistName: s.artistName,
          albumName: s.albumName,
          artistIds: s.artistIds,
          durationMs: s.durationMs,
          endedAt,
          lastAt: s.at,
          lastProgressMs: s.progressMs,
          lastPlaying: s.isPlaying,
          msPlayed: current.msPlayed + added,
        },
        lastAt: s.at,
      },
      finished: [],
    };
  }

  const tail = current.lastPlaying
    ? clamp(Math.min(current.durationMs - current.lastProgressMs, gap - s.progressMs), 0, gap)
    : 0;
  const ended = finish({
    ...current,
    endedAt: tail > 0 ? current.lastAt + tail : current.endedAt,
    lastAt: current.lastAt + tail,
    msPlayed: current.msPlayed + tail,
  });
  const head = !s.isPlaying ? 0 : clamp(s.progressMs, 0, gap - tail);
  return {
    state: { current: startPlay(s, head), lastAt: s.at },
    finished: [ended],
  };
}
