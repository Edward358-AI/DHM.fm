import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '../src/config.ts';
import { insertPlay, openDb, setSetting, type Play } from '../src/db.ts';
import { SpotifyClient } from '../src/spotify.ts';
import type { Current } from '../src/tracker/plays.ts';
import type { TrackerStatus } from '../src/tracker/poller.ts';
import { createServer } from '../src/web/server.ts';

export const cfg: Config = {
  clientId: 'id',
  clientSecret: 'secret',
  redirectUri: 'https://example.test:8443/callback',
  port: 0,
  dataDir: '.',
};

export const NOW = Date.parse('2026-12-21T15:00:00Z');

export function idle(now = NOW): TrackerStatus {
  return { state: 'ok', quota: false, retryAt: null, current: null, lastPollAt: now - 2000 };
}

export function current(o: Partial<Current> = {}): Current {
  return {
    trackId: 't-lantern',
    trackName: 'Lantern Hours',
    artistName: 'Mira Okafor',
    albumName: 'Glass Harbor',
    artistIds: ['a1'],
    durationMs: 271_000,
    startedAt: NOW - 134_000,
    endedAt: NOW - 2000,
    lastAt: NOW - 2000,
    lastProgressMs: 134_000,
    lastPlaying: true,
    msPlayed: 118_000,
    ...o,
  };
}

export function connectedDb(): DatabaseSync {
  const db = openDb(':memory:');
  setSetting(db, 'owner_id', 'me');
  setSetting(db, 'refresh_token', 'r');
  return db;
}

export function addPlay(db: DatabaseSync, o: Partial<Play> & { endedAt: number; msPlayed: number }): void {
  const source = o.source ?? 'live';
  insertPlay(db, {
    trackId: 't1',
    trackName: 'Lantern Hours',
    artistName: 'Mira Okafor',
    albumName: 'Glass Harbor',
    artistIds: null,
    trackMs: source === 'import' ? null : 271_000,
    startedAt: o.endedAt - o.msPlayed,
    source,
    estimated: source === 'backstop',
    seenUntil: null,
    ...o,
  });
}

/** One Spotify export file's worth of plays, one minute apart, as JSON text. */
export function exportJson(n: number, firstEnd = Date.parse('2026-12-10T10:00:00Z')): string {
  return JSON.stringify(
    Array.from({ length: n }, (_, i) => ({
      ts: new Date(firstEnd + i * 60_000).toISOString(),
      ms_played: 60_000,
      spotify_track_uri: `spotify:track:x${i % 500}`,
      master_metadata_track_name: `Song ${i % 500}`,
      master_metadata_album_artist_name: 'Mira Okafor',
      master_metadata_album_album_name: 'Glass Harbor',
    })),
  );
}

export type Http = (path: string, init?: RequestInit) => Promise<Response>;

export async function withServer(
  o: { db?: DatabaseSync; tokenStatus?: number; status?: TrackerStatus; now?: number; onPoll?: () => void },
  fn: (http: Http, db: DatabaseSync) => Promise<void>,
): Promise<void> {
  const db = o.db ?? openDb(':memory:');
  const now = o.now ?? NOW;
  const fakeFetch = (async (url: string | URL | Request) =>
    String(url).includes('/api/token')
      ? Response.json({ access_token: 'a', expires_in: 3600, refresh_token: 'r' }, { status: o.tokenStatus ?? 200 })
      : Response.json({ id: 'me' })) as typeof fetch;
  const server = createServer({
    db,
    cfg,
    spotify: new SpotifyClient(db, cfg, fakeFetch),
    poller: {
      status: () => o.status ?? idle(now),
      runOnce: async () => {
        o.onPoll?.();
        return 5000;
      },
    },
    now: () => now,
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn((path, init) => fetch(base + path, { redirect: 'manual', ...init }), db);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    db.close();
  }
}
