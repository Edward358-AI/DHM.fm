import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Config } from '../src/config.ts';
import { getSetting, openDb, setSetting } from '../src/db.ts';
import {
  NotConnected,
  RateLimited,
  SpotifyClient,
  toRecentItem,
  toSample,
} from '../src/spotify.ts';

const cfg: Config = {
  clientId: 'cid',
  clientSecret: 'csec',
  redirectUri: 'https://dhm.ts.net/callback',
  port: 8787,
  dataDir: './data',
};

type Call = { url: string; init?: RequestInit };

function fakeFetch(responses: Response[]): { fetchFn: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init });
    const next = responses.shift();
    if (!next) throw new Error(`Unexpected fetch: ${url}`);
    return next;
  };
  return { fetchFn, calls };
}

function jsonRes(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function trackPayload(overrides: Record<string, unknown> = {}) {
  return {
    currently_playing_type: 'track',
    is_playing: true,
    progress_ms: 12_000,
    item: {
      id: 't1',
      name: 'Lantern Hours',
      duration_ms: 200_000,
      is_local: false,
      artists: [
        { id: 'a1', name: 'Mira Okafor' },
        { id: 'a2', name: 'Guest' },
      ],
      album: { name: 'Glass Harbor' },
    },
    ...overrides,
  };
}

test('204 means nothing playing', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600 }),
    new Response(null, { status: 204 }),
  ]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 1_000);
  assert.deepEqual(await client.currentlyPlaying(), { at: 1_000, trackId: null });
  db.close();
});

test('episodes and local files are ignored', () => {
  assert.deepEqual(
    toSample({ currently_playing_type: 'episode', is_playing: true, progress_ms: 1000, item: { id: 'ep1' } }, 500),
    { at: 500, trackId: null },
  );
  assert.deepEqual(toSample(trackPayload({ item: { id: 'loc', is_local: true } }), 500), {
    at: 500,
    trackId: null,
  });
  assert.deepEqual(toSample(null, 500), { at: 500, trackId: null });
  assert.equal(
    toRecentItem({
      played_at: '2026-12-20T10:00:00Z',
      track: { id: 'loc', is_local: true, name: 'x', duration_ms: 1000, artists: [{ id: 'a', name: 'A' }], album: { name: 'B' } },
    }),
    null,
  );
});

test('token is refreshed once and cached', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn, calls } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600 }),
    jsonRes(trackPayload()),
    jsonRes(trackPayload({ progress_ms: 17_000 })),
  ]);
  let now = 10_000;
  const client = new SpotifyClient(db, cfg, fetchFn, () => now);
  await client.currentlyPlaying();
  now += 5_000;
  await client.currentlyPlaying();
  const tokenCalls = calls.filter((c) => c.url === 'https://accounts.spotify.com/api/token');
  assert.equal(tokenCalls.length, 1);
  assert.equal(calls.length, 3);
  db.close();
});

test('rotated refresh token is stored', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600, refresh_token: 'rt2' }),
    new Response(null, { status: 204 }),
  ]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 1_000);
  await client.currentlyPlaying();
  assert.equal(getSetting(db, 'refresh_token'), 'rt2');
  db.close();
});

test('401 refreshes and retries once', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn, calls } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600 }),
    new Response(null, { status: 401 }),
    jsonRes({ access_token: 'at2', expires_in: 3600 }),
    jsonRes(trackPayload()),
  ]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 1_000);
  const sample = await client.currentlyPlaying();
  assert.equal(sample.trackId, 't1');
  assert.equal(calls.length, 4);
  const lastAuth = (calls[3].init?.headers as Record<string, string>).Authorization;
  assert.equal(lastAuth, 'Bearer at2');
  db.close();
});

test('invalid_grant clears token', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn } = fakeFetch([jsonRes({ error: 'invalid_grant' }, 400)]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 1_000);
  await assert.rejects(() => client.currentlyPlaying(), NotConnected);
  assert.equal(getSetting(db, 'refresh_token'), undefined);
  db.close();
});

test('429 quota is logged', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600 }),
    jsonRes({ reason: 'QUOTA_EXCEEDED' }, 429, { 'Retry-After': '120' }),
  ]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 50_000);
  await assert.rejects(
    () => client.currentlyPlaying(),
    (err: unknown) => err instanceof RateLimited && err.retryAfterS === 120 && err.quota === true,
  );
  const rows = db.prepare('SELECT at, endpoint, reason, retry_after_s FROM rate_limit_log').all() as Array<{
    at: number;
    endpoint: string;
    reason: string | null;
    retry_after_s: number | null;
  }>;
  assert.deepEqual(
    rows.map((r) => ({ ...r })),
    [{ at: 50_000, endpoint: '/me/player/currently-playing', reason: 'QUOTA_EXCEEDED', retry_after_s: 120 }],
  );
  db.close();
});

test('429 rate limit has no reason', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600 }),
    new Response('Too many requests', { status: 429, headers: { 'Retry-After': '12' } }),
  ]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 60_000);
  await assert.rejects(
    () => client.recentlyPlayed(),
    (err: unknown) => err instanceof RateLimited && err.retryAfterS === 12 && err.quota === false,
  );
  const row = db.prepare('SELECT endpoint, reason, retry_after_s FROM rate_limit_log').get() as {
    endpoint: string;
    reason: string | null;
    retry_after_s: number | null;
  };
  assert.deepEqual({ ...row }, { endpoint: '/me/player/recently-played', reason: null, retry_after_s: 12 });
  db.close();
});

test('recentlyPlayed maps items and skips local files', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const { fetchFn } = fakeFetch([
    jsonRes({ access_token: 'at1', expires_in: 3600 }),
    jsonRes({
      items: [
        {
          played_at: '2026-12-20T12:00:00Z',
          track: {
            id: 't1',
            name: 'Lantern Hours',
            duration_ms: 271_000,
            is_local: false,
            artists: [{ id: 'a1', name: 'Mira Okafor' }],
            album: { name: 'Glass Harbor' },
          },
        },
        {
          played_at: '2026-12-20T11:55:00Z',
          track: {
            id: 'loc',
            name: 'Local',
            duration_ms: 100_000,
            is_local: true,
            artists: [{ id: 'a2', name: 'X' }],
            album: { name: 'Y' },
          },
        },
      ],
    }),
  ]);
  const client = new SpotifyClient(db, cfg, fetchFn, () => 1_000);
  const items = await client.recentlyPlayed();
  assert.deepEqual(items, [
    {
      trackId: 't1',
      trackName: 'Lantern Hours',
      artistName: 'Mira Okafor',
      albumName: 'Glass Harbor',
      artistIds: ['a1'],
      durationMs: 271_000,
      playedAt: Date.parse('2026-12-20T12:00:00Z'),
    },
  ]);
  db.close();
});

test('a request with no answer times out', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'rt1');
  const fetchFn: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('aborted')));
    });
  const client = new SpotifyClient(db, cfg, fetchFn, () => 1_000, 50);
  await assert.rejects(() => client.currentlyPlaying());
  db.close();
});
