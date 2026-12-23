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
  // The song a "nothing playing" answer cut off, in case it goes on.
  cutOff?: Current | null;
};

// Longest crossfade Spotify offers is 12 s, plus 1 s of polling slack.
export const CROSSFADE_MS = 13_000;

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

function goOn(c: Current, s: TrackSample, added: number): Current {
  return {
    ...c,
    trackName: s.trackName,
    artistName: s.artistName,
    albumName: s.albumName,
    artistIds: s.artistIds,
    durationMs: s.durationMs,
    endedAt: added > 0 ? (s.isPlaying ? s.at : c.lastAt + added) : c.endedAt,
    lastAt: s.at,
    lastProgressMs: s.progressMs,
    lastPlaying: s.isPlaying,
    msPlayed: c.msPlayed + added,
  };
}

export function step(state: TrackerState, s: Sample): { state: TrackerState; finished: Play[] } {
  const { current, lastAt, cutOff } = state;
  const gap = lastAt === null ? 0 : Math.max(0, s.at - lastAt);

  if (s.trackId === null) {
    if (current === null) {
      return { state: { ...state, lastAt: s.at }, finished: [] };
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
    return { state: { current: null, lastAt: s.at, cutOff: current }, finished: [ended] };
  }

  if (current === null) {
    // Spotify says "nothing playing" now and then mid-song, and after a while on pause.
    // A song that comes back is the same play, unless it started over.
    if (cutOff?.trackId === s.trackId) {
      const away = s.at - cutOff.lastAt;
      const left = cutOff.durationMs - cutOff.lastProgressMs;
      const looped = cutOff.lastPlaying && Math.abs(away - left - s.progressMs) <= CROSSFADE_MS;
      const startedOver =
        s.progressMs < cutOff.lastProgressMs - 10_000 && (s.progressMs < gap + 10_000 || looped);
      if (!startedOver) {
        const added = clamp(s.progressMs - cutOff.lastProgressMs, 0, away);
        return { state: { current: goOn(cutOff, s, added), lastAt: s.at }, finished: [] };
      }
    }
    const head = lastAt === null || !s.isPlaying ? 0 : clamp(s.progressMs, 0, gap);
    return {
      state: { current: startPlay(s, head), lastAt: s.at },
      finished: [],
    };
  }

  const sameTrack = current.trackId === s.trackId;
  const remaining = current.durationMs - current.lastProgressMs;
  const wentBack = s.progressMs < current.lastProgressMs - 10_000;
  // On repeat, the song had time to end and start over. After a gap it can already be well into its next play.
  const looped = wentBack && current.lastPlaying && remaining + s.progressMs <= gap + CROSSFADE_MS;
  const beforeSwitch = current.lastPlaying ? clamp(Math.min(remaining, gap - s.progressMs), 0, gap) : 0;
  const head = !s.isPlaying ? 0 : clamp(s.progressMs, 0, gap - beforeSwitch);

  if (sameTrack && !looped) {
    // Spotify's exports keep a song sent back to its start as one play, so only its time is added.
    const fromStart = wentBack && s.progressMs < gap + 10_000;
    const added =
      current.lastPlaying && s.isPlaying && gap <= 20_000
        ? gap
        : fromStart
          ? beforeSwitch + head
          : clamp(s.progressMs - current.lastProgressMs, 0, gap);
    return { state: { current: goOn(current, s, added), lastAt: s.at }, finished: [] };
  }

  // Spotify counts both songs in full while they overlap, so a song that was about to end played to its end.
  const tail =
    current.lastPlaying && remaining - beforeSwitch <= CROSSFADE_MS
      ? Math.max(beforeSwitch, remaining)
      : beforeSwitch;
  const ended = finish({
    ...current,
    endedAt: tail > 0 ? current.lastAt + tail : current.endedAt,
    lastAt: current.lastAt + tail,
    msPlayed: current.msPlayed + tail,
  });
  return {
    state: { current: startPlay(s, head), lastAt: s.at },
    finished: [ended],
  };
}
