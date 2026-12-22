import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleCallback, loginUrl, OwnerMismatch, SCOPES } from '../src/auth.ts';
import type { Config } from '../src/config.ts';
import { getSetting, openDb } from '../src/db.ts';
import { SpotifyClient } from '../src/spotify.ts';

const cfg: Config = {
  clientId: 'cid',
  clientSecret: 'csec',
  redirectUri: 'https://dhm.ts.net:8443/callback',
  port: 8787,
  dataDir: './data',
};

function fakeFetch(responses: Response[]): typeof fetch {
  return async () => {
    const next = responses.shift();
    if (!next) throw new Error('Unexpected fetch');
    return next;
  };
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('loginUrl has client, redirect, scopes, state', () => {
  const url = new URL(loginUrl(cfg, 'st_123'));
  assert.equal(url.origin + url.pathname, 'https://accounts.spotify.com/authorize');
  assert.equal(url.searchParams.get('client_id'), 'cid');
  assert.equal(url.searchParams.get('redirect_uri'), cfg.redirectUri);
  assert.equal(url.searchParams.get('scope'), SCOPES);
  assert.equal(url.searchParams.get('state'), 'st_123');
  assert.equal(url.searchParams.get('response_type'), 'code');
});

test('callback stores owner; other account is refused', async () => {
  const db = openDb(':memory:');
  const client1 = new SpotifyClient(
    db,
    cfg,
    fakeFetch([
      jsonRes({ access_token: 'at1', expires_in: 3600, refresh_token: 'rt_owner' }),
      jsonRes({ id: 'owner_1' }),
    ]),
  );
  await handleCallback(db, client1, 'code1');
  assert.equal(getSetting(db, 'owner_id'), 'owner_1');
  assert.equal(getSetting(db, 'refresh_token'), 'rt_owner');

  const sharedClient = new SpotifyClient(
    db,
    cfg,
    fakeFetch([
      jsonRes({ access_token: 'at2', expires_in: 3600, refresh_token: 'rt_other' }),
      jsonRes({ id: 'other_user' }),
      jsonRes({ access_token: 'at_owner_2', expires_in: 3600 }),
      jsonRes({ id: 'owner_1' }),
    ]),
  );
  await assert.rejects(() => handleCallback(db, sharedClient, 'code2'), OwnerMismatch);
  assert.equal(getSetting(db, 'owner_id'), 'owner_1');
  assert.equal(getSetting(db, 'refresh_token'), 'rt_owner');
  assert.deepEqual(await sharedClient.me(), { id: 'owner_1' });
  db.close();
});
