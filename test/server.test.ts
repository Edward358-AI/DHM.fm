import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { getSetting, openDb, setSetting } from '../src/db.ts';
import { connectedDb, idle, NOW, withServer, type Http } from './helpers.ts';

async function startLogin(get: Http): Promise<string> {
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

test('logging in stores the account and checks Spotify right away', async () => {
  let polls = 0;
  await withServer({ onPoll: () => polls++ }, async (get, db) => {
    const res = await get(`/callback?code=c&state=${await startLogin(get)}`);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/');
    assert.equal(getSetting(db, 'refresh_token'), 'r');
    assert.equal(getSetting(db, 'owner_id'), 'me');
    assert.equal(polls, 1);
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

test('the page says when Spotify has not answered for 2 minutes', async () => {
  await withServer({ db: connectedDb(), status: { ...idle(), lastPollAt: NOW - 121_000 } }, async (get) => {
    assert.match(await (await get('/data')).text(), /Tracker stopped at 2:57\sPM\. Check the server/);
  });
});

test('unknown pages are 404', async () => {
  await withServer({}, async (get) => {
    assert.equal((await get('/nope')).status, 404);
  });
});
