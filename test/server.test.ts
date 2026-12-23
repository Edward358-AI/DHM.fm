import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '../src/config.ts';
import { getSetting, insertPlay, openDb, setSetting } from '../src/db.ts';
import { SpotifyClient } from '../src/spotify.ts';
import type { TrackerStatus } from '../src/tracker/poller.ts';
import { createServer } from '../src/web/server.ts';

const cfg: Config = {
  clientId: 'id',
  clientSecret: 'secret',
  redirectUri: 'https://example.test:8443/callback',
  port: 0,
  dataDir: '.',
};
const idle: TrackerStatus = { state: 'ok', quota: false, retryAt: null, current: null, lastPollAt: Date.now() };

type Get = (path: string) => Promise<Response>;

async function withServer(
  o: { db?: DatabaseSync; tokenStatus?: number; status?: TrackerStatus },
  fn: (get: Get, db: DatabaseSync) => Promise<void>,
): Promise<void> {
  const db = o.db ?? openDb(':memory:');
  const fakeFetch = (async (url: string | URL | Request) =>
    String(url).includes('/api/token')
      ? Response.json({ access_token: 'a', expires_in: 3600, refresh_token: 'r' }, { status: o.tokenStatus ?? 200 })
      : Response.json({ id: 'me' })) as typeof fetch;
  const server = createServer({
    db,
    cfg,
    spotify: new SpotifyClient(db, cfg, fakeFetch),
    poller: { status: () => o.status ?? idle },
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await fn((path) => fetch(base + path, { redirect: 'manual' }), db);
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    db.close();
  }
}

async function startLogin(get: Get): Promise<string> {
  const res = await get('/login');
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get('location')!);
  assert.equal(to.origin, 'https://accounts.spotify.com');
  return to.searchParams.get('state')!;
}

test('before connecting, the page offers Connect Spotify and shows the redirect URI', async () => {
  await withServer({}, async (get) => {
    const html = await (await get('/')).text();
    assert.match(html, /href="\/login"/);
    assert.match(html, /https:\/\/example\.test:8443\/callback/);
  });
});

test('logging in stores the account', async () => {
  await withServer({}, async (get, db) => {
    const res = await get(`/callback?code=c&state=${await startLogin(get)}`);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    assert.equal(getSetting(db, 'refresh_token'), 'r');
    assert.equal(getSetting(db, 'owner_id'), 'me');
  });
});

test('a callback without our state is refused, and a state works once', async () => {
  await withServer({}, async (get, db) => {
    assert.equal((await get('/callback?code=c&state=')).status, 400);
    await startLogin(get);
    assert.equal((await get('/callback?code=c&state=wrong')).status, 400);
    assert.equal(getSetting(db, 'refresh_token'), undefined);
    const state = await startLogin(get);
    assert.equal((await get(`/callback?code=c&state=${state}`)).status, 302);
    assert.equal((await get(`/callback?code=c&state=${state}`)).status, 400);
  });
});

test('another Spotify account is refused', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'owner_id', 'someone-else');
  await withServer({ db }, async (get) => {
    assert.equal((await get(`/callback?code=c&state=${await startLogin(get)}`)).status, 403);
    assert.equal(getSetting(db, 'refresh_token'), undefined);
  });
});

test('wrong Spotify keys give a clear message', async () => {
  await withServer({ tokenStatus: 401 }, async (get) => {
    const res = await get(`/callback?code=c&state=${await startLogin(get)}`);
    assert.equal(res.status, 502);
    assert.match(await res.text(), /SPOTIFY_CLIENT_SECRET/);
  });
});

test('once connected, the page shows recent plays with names escaped', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'r');
  const end = Date.now() - 1000;
  insertPlay(db, {
    trackId: 't',
    trackName: '<b>夜航</b>',
    artistName: 'A & B',
    albumName: 'C',
    artistIds: null,
    trackMs: 222_000,
    startedAt: end - 222_000,
    endedAt: end,
    msPlayed: 222_000,
    source: 'live',
    estimated: false,
    seenUntil: end,
  });
  await withServer({ db }, async (get) => {
    const html = await (await get('/')).text();
    assert.match(html, /&lt;b&gt;夜航&lt;\/b&gt;/);
    assert.match(html, /A &amp; B/);
    assert.match(html, /3:42/);
  });
});

test('the page says when Spotify has not answered for 2 minutes', async () => {
  const db = openDb(':memory:');
  setSetting(db, 'refresh_token', 'r');
  await withServer({ db, status: { ...idle, lastPollAt: Date.now() - 121_000 } }, async (get) => {
    assert.match(await (await get('/')).text(), /No answer from Spotify since/);
  });
});

test('unknown pages are 404', async () => {
  await withServer({}, async (get) => {
    assert.equal((await get('/nope')).status, 404);
  });
});
