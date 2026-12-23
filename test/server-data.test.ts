import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { deleteSetting } from '../src/db.ts';
import { totals } from '../src/stats.ts';
import { addPlay, connectedDb, exportJson, idle, NOW, withServer, type Http } from './helpers.ts';

function upload(http: Http, name: string, text: string): Promise<Response> {
  const body = new FormData();
  body.append('files', new Blob([text]), name);
  return http('/api/import/preview', { method: 'POST', body });
}

const post = (http: Http, path: string, json: unknown) =>
  http(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) });

test('first run shows the redirect URI on every page', async () => {
  await withServer({}, async (http) => {
    for (const path of ['/', '/data', '/accuracy']) {
      const html = await (await http(path)).text();
      assert.match(html, /Connect Spotify to start counting/);
      assert.match(html, /https:\/\/example\.test:8443\/callback/);
      assert.match(html, /href="\/login"/);
    }
  });
});

test('disconnected banner offers Reconnect', async () => {
  const db = connectedDb();
  deleteSetting(db, 'refresh_token');
  await withServer({ db }, async (http) => {
    const html = await (await http('/data')).text();
    assert.match(html, /Spotify disconnected/);
    assert.match(html, /<a href="\/login"[^>]*>Reconnect<\/a>/);
  });
});

test('rate limit and quota banners say when checking resumes', async () => {
  const prefs = { headers: { cookie: 'dhm_clock=24' } };
  const limited = { ...idle(), state: 'rate-limited' as const, retryAt: Date.parse('2026-12-21T15:06:00Z') };
  await withServer({ db: connectedDb(), status: limited }, async (http) => {
    const html = await (await http('/data', prefs)).text();
    assert.match(html, /Spotify asked DHM\.fm to wait\. Checking again at 15:06\./);
    assert.match(html, /Paused by Spotify/);
  });
  await withServer({ db: connectedDb(), status: { ...limited, quota: true } }, async (http) => {
    assert.match(await (await http('/data', prefs)).text(), /quota is used up for now\. Tracking resumes at 15:06/);
  });
});

test('display preferences set cookies', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    const res = await http('/data/display', { method: 'POST', body: new URLSearchParams({ theme: 'dark', unit: 'hm' }) });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/data#display-heading');
    const cookies = res.headers.getSetCookie();
    assert.match(cookies.join('\n'), /^dhm_theme=dark; Path=\/; Max-Age=31536000; SameSite=Lax$/m);
    assert.match(cookies.join('\n'), /^dhm_unit=hm;/m);
    assert.doesNotMatch(cookies.join('\n'), /dhm_clock/);
    const next = await http('/data', { headers: { cookie: cookies.map((c) => c.split(';')[0]).join('; ') } });
    assert.match(await next.text(), /<html[^>]* data-theme="dark"/);
    const bad = await http('/data/display', { method: 'POST', body: new URLSearchParams({ theme: 'x\r\nSet-Cookie: a=b' }) });
    assert.deepEqual(bad.headers.getSetCookie(), []);
  });
});

test('posts from another site are refused', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    const body = new URLSearchParams({ theme: 'dark' });
    assert.equal((await http('/data/display', { method: 'POST', body, headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 403);
    assert.equal((await http('/data/display', { method: 'POST', body, headers: { Origin: 'https://evil.test' } })).status, 403);
    assert.equal((await http('/data/display', { method: 'POST', body, headers: { 'Sec-Fetch-Site': 'same-origin' } })).status, 303);
  });
});

test('import preview writes nothing, commit imports', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: Date.parse('2026-12-10T10:01:00Z'), msPlayed: 60_000 });
  await withServer({ db }, async (http) => {
    const before = totals(db, 'all', NOW).ms;
    const res = await upload(http, 'Streaming_History_Audio_2026.json', exportJson(10));
    assert.equal(res.status, 200);
    const { id, preview } = await res.json();
    assert.equal(preview.found, 10);
    assert.equal(preview.replacesLive, 1);
    assert.equal(totals(db, 'all', NOW).ms, before);

    const done = await post(http, '/api/import/commit', { id });
    assert.equal(done.status, 200);
    const out = await done.json();
    assert.equal(out.result.playsAdded, 10);
    assert.equal(out.allTimeBefore, 60_000);
    assert.equal(out.allTimeAfter, 600_000);
    assert.equal((await post(http, '/api/import/commit', { id })).status, 404);

    const html = await (await http('/data')).text();
    assert.match(html, /Streaming_History_Audio_2026\.json/);
  });
});

test('account data upload returns the DESIGN.md error', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    const res = await upload(http, 'StreamingHistory_music_0.json', '[]');
    assert.equal(res.status, 400);
    assert.equal(
      (await res.json()).error,
      'This is the Account data package. DHM.fm needs Extended streaming history, the files named Streaming_History_Audio_….json.',
    );
    assert.equal((await http('/api/import/preview', { method: 'POST', body: 'nonsense' })).status, 400);
  });
});

test('large upload is accepted', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    const text = exportJson(90_000);
    assert.ok(text.length > 20_000_000);
    const res = await upload(http, 'Streaming_History_Audio_2020.json', text);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).preview.found, 90_000);
  });
});

test('data page shows rate limit summary', async () => {
  const db = connectedDb();
  const add = db.prepare('INSERT INTO rate_limit_log (at, endpoint, reason, retry_after_s) VALUES (?, ?, ?, ?)');
  for (let i = 0; i < 12; i++) add.run(NOW - i * 3_600_000, '/me/player/currently-playing', i ? null : 'QUOTA_EXCEEDED', 4 + i);
  await withServer({ db }, async (http) => {
    const html = await (await http('/data')).text();
    assert.match(html, /12 rate limits in the last 7 days, longest wait 15 s/);
    assert.match(html, /<td>Quota<\/td>/);
    assert.match(html, /Last check <span data-last-check>2 s<\/span> ago/);
  });
});

test('static files cannot escape public/', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    const css = await http('/css/app.css');
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type')!, /^text\/css/);
    assert.equal((await http('/css/app.css', { headers: { 'If-None-Match': css.headers.get('etag')! } })).status, 304);
    for (const path of ['/css/..%2F..%2Fpackage.json', '/css/..%5C..%5Cpackage.json', '/css/%00', '/css/%', '/css/', '/js/nope.js']) {
      assert.equal((await http(path)).status, 404, path);
    }
  });
});
