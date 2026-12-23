import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import type { DatabaseSync } from 'node:sqlite';
import { addPlay, connectedDb, current, idle, NOW, withServer } from './helpers.ts';

const MIN = 60_000;
const HOUR = 3_600_000;
const h24 = { headers: { cookie: 'dhm_clock=24' } };

/** Runs one page against a database and returns its HTML. */
async function page(path: string, db: DatabaseSync, o: { status?: ReturnType<typeof idle>; cookie?: string } = {}): Promise<string> {
  let html = '';
  await withServer({ db, status: o.status }, async (http) => {
    const res = await http(path, o.cookie ? { headers: { cookie: `dhm_clock=24; ${o.cookie}` } } : h24);
    assert.equal(res.status, 200, path);
    html = await res.text();
  });
  return html;
}

const caption = (html: string) => /class="counter-caption">([^<]*)</.exec(html)?.[1];
const total = (html: string) => Number(/data-counter data-total="(\d+)"/.exec(html)?.[1]);
const count = (html: string, re: RegExp) => html.match(re)?.length ?? 0;

test('home defaults to 30 days', async () => {
  const seeded = () => {
    const db = connectedDb();
    addPlay(db, { endedAt: NOW - HOUR, msPlayed: 4 * MIN });
    addPlay(db, { endedAt: NOW - 100 * 24 * HOUR, msPlayed: 4 * MIN });
    return db;
  };
  for (const path of ['/', '/?range=bogus', '/?range=custom&from=2026-12-02&to=2026-12-01', '/?range=custom&from=2026-02-31&to=2026-12-01']) {
    const html = await page(path, seeded());
    assert.equal(caption(html), 'Last 30 days', path);
    assert.equal(total(html), 4 * MIN);
    assert.equal(count(html, /data-bar /g), 30);
  }
  assert.match(await page('/', seeded()), /1 stream, 0 short plays/);
});

test('home today caption and 24 bars, with only this hour lit', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: NOW - HOUR, msPlayed: 4 * MIN });
  const html = await page('/?range=today', db);
  assert.equal(caption(html), 'Today');
  assert.equal(count(html, /data-bar /g), 24);
  assert.equal(count(html, /bar--current/g), 1);
  assert.match(html, /bar--current"[^>]*data-label="15:00/);
});

test('the range is remembered, and Top keeps its own', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: NOW - HOUR, msPlayed: 4 * MIN });
  addPlay(db, { endedAt: NOW - 100 * 24 * HOUR, msPlayed: 4 * MIN, trackId: 'old', trackName: 'Old Song' });
  const html = await page('/', db, { cookie: 'dhm_range=2026-12-01_2026-12-21; dhm_top_range=all; dhm_top_unit=m' });
  assert.equal(caption(html), 'Dec 1 to Dec 21, 2026');
  assert.equal(total(html), 4 * MIN);
  const top = html.slice(html.indexOf('data-swap="top-tracks"'), html.indexOf('data-swap="top-artists"'));
  assert.match(top, /Old Song/);
  assert.match(html, /value="2026-12-01"[^>]*data-from="overview"/);
});

test('empty home copy', async () => {
  const db = connectedDb();
  db.prepare("INSERT INTO settings (key, value) VALUES ('connected_at', ?)").run(String(Date.parse('2026-12-21T14:02:00Z')));
  const html = await page('/', db);
  assert.match(html, /Counting since 14:02 today\. Import your Spotify history to fill in the years before\./);
  assert.match(html, /<a href="\/data" class="btn btn-secondary">Import history<\/a>/);
  assert.match(html, /Nothing played in this range yet/);
});

test('top lists render 50 with 10 visible', async () => {
  const db = connectedDb();
  for (let i = 0; i < 60; i++) {
    addPlay(db, { trackId: `t${i}`, trackName: `Song ${i}`, artistName: `Artist ${i}`, albumName: `Album ${i}`, endedAt: NOW - i * 5 * MIN, msPlayed: 4 * MIN });
  }
  const html = await page('/', db);
  for (const kind of ['tracks', 'artists', 'albums']) {
    const list = new RegExp(`data-ranked-list="${kind}"[\\s\\S]*?</button>`).exec(html)![0];
    assert.equal(count(list, /data-rank-row/g), 50, kind);
    assert.equal(count(list, /data-rank-row hidden/g), 40, kind);
    assert.match(list, /Show 50/);
  }
});

test('recent plays group by day and mark short and estimated', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: Date.parse('2026-12-21T14:05:42Z'), msPlayed: 222_000 });
  addPlay(db, { endedAt: Date.parse('2026-12-21T13:58:12Z'), msPlayed: 12_000, trackId: 't2' });
  db.exec("UPDATE plays SET skipped = 1 WHERE track_id = 't2'");
  addPlay(db, { endedAt: Date.parse('2026-12-20T12:00:00Z'), msPlayed: 245_000, source: 'backstop', trackId: 't3', trackMs: 245_000 });
  const html = await page('/', db);
  const recent = html.slice(html.indexOf('data-swap="recent"'));
  assert.match(recent, /Today<\/span><span[^>]*>3m</);
  assert.match(recent, /Yesterday<\/span><span[^>]*>4m</);
  assert.match(recent, /14:02[\s\S]*3:42[\s\S]*of 4:31/);
  assert.match(recent, /0:12[\s\S]*short, skipped/);
  assert.match(recent, /≈4:05[\s\S]*estimated/);
});

test('a day heading shows the whole day, even when only part of it is listed', async () => {
  const db = connectedDb();
  for (let i = 0; i < 30; i++) addPlay(db, { endedAt: NOW - (i + 1) * 5 * MIN, msPlayed: 4 * MIN });
  const html = await page('/', db);
  assert.equal(count(html, /class="play-row/g), 20);
  assert.match(html, /Today<\/span><span[^>]*>2h 0m</);
  assert.match(html, /data-more/);
  const more = await (async () => {
    const again = connectedDb();
    for (let i = 0; i < 30; i++) addPlay(again, { endedAt: NOW - (i + 1) * 5 * MIN, msPlayed: 4 * MIN });
    return page('/?recent=70', again);
  })();
  assert.equal(count(more, /class="play-row/g), 30);
  assert.doesNotMatch(more, /data-more/);
});

test('names round-trip and escape', async () => {
  const db = connectedDb();
  const names = ['AC/DC', 'Simon & Garfunkel', '<script>alert(1)</script>', '周杰伦', '100% "Real"?#'];
  names.forEach((name, i) => addPlay(db, { trackId: `t${i}`, trackName: name, artistName: name, albumName: name, endedAt: NOW - i * 5 * MIN, msPlayed: 4 * MIN }));
  await withServer({ db }, async (http) => {
    const html = await (await http('/')).text();
    assert.doesNotMatch(html, /<script>alert/);
    for (const name of names) {
      const a = encodeURIComponent(name).replaceAll("'", '&#39;');
      const escaped = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
      assert.ok(html.includes(`href="/artist/${a}"`), name);
      assert.ok(html.includes(`href="/album/${a}/${a}"`), name);
      for (const path of [`/artist/${a}`, `/album/${a}/${a}`]) {
        const res = await http(path);
        assert.equal(res.status, 200, path);
        const body = await res.text();
        assert.ok(body.includes(`>${escaped}</h1>`), path);
        assert.doesNotMatch(body, /<script>alert/);
      }
    }
  });
});

test('artist page shows the main-artist line, top song and album', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: NOW - HOUR, msPlayed: 4 * MIN });
  addPlay(db, { endedAt: NOW - 2 * HOUR, msPlayed: 9 * MIN, trackId: 't2', trackName: 'Amber Filament', albumName: 'Night Meters' });
  const html = await page('/artist/Mira%20Okafor', db);
  assert.match(html, /Counts plays where Mira Okafor is the main artist/);
  assert.match(html, /Top song<\/span>\s*<span class="top-tile-name">Amber Filament</);
  assert.match(html, /Top album<\/span>\s*<span class="top-tile-name">Night Meters</);
  assert.match(html, /First played/);
});

test('track length dash when unknown', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: NOW - HOUR, msPlayed: 4 * MIN, source: 'import' });
  const html = await page('/track/t1', db);
  assert.match(html, /<div class="stat-val tnum">—<\/div>\s*<div class="stat-label">Length</);
  assert.match(html, /data-rug-tick/);
  assert.match(html, /<td>Import<\/td>/);
});

test('unknown track, artist and album are 404 with a way back', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    for (const path of ['/track/nope', '/artist/nope', '/album/nope/nope', '/artist/%', '/album/only-one', '/nope']) {
      const res = await http(path);
      assert.equal(res.status, 404, path);
      assert.match(await res.text(), /<a href="\/" class="btn btn-secondary">Listening<\/a>/);
    }
  });
});

test('home counts the song playing now, once', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: NOW - HOUR, msPlayed: 4 * MIN });
  const c = current({ msPlayed: 3 * MIN });
  // Part of the same play is already saved, after a "nothing playing" answer mid-song.
  addPlay(db, { trackId: c.trackId, startedAt: c.startedAt, endedAt: c.startedAt + MIN, msPlayed: MIN });
  const html = await page('/', db, { status: { ...idle(), current: c } });
  assert.equal(total(html), 7 * MIN);
  assert.match(html, /data-counter data-total="420000" data-unit="dhm" data-live/);
  assert.match(html, /Playing[\s\S]*Lantern Hours[\s\S]*Counted <span data-np-counted>3:00<\/span> of this play/);
  assert.match(html, /<title>▶ Lantern Hours – DHM\.fm<\/title>/);
  const bars = [...html.matchAll(/data-bar data-ms="(\d+)"/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  assert.equal(bars, 7 * MIN);
});

test('now playing states', async () => {
  const seeded = () => {
    const db = connectedDb();
    addPlay(db, { endedAt: Date.parse('2026-12-21T14:02:00Z'), msPlayed: 4 * MIN });
    return db;
  };
  assert.match(await page('/', seeded()), /Nothing playing\. Last play ended at 14:02/);
  assert.match(await page('/', seeded(), { status: { ...idle(), current: current({ lastPlaying: false }) } }), /Paused at 2:14/);
  assert.match(await page('/', seeded(), { status: { ...idle(), state: 'rate-limited', retryAt: NOW + 6 * MIN } }), /Waiting for Spotify until 15:06/);
  assert.match(await page('/', seeded(), { status: { ...idle(), lastPollAt: NOW - 30 * MIN } }), /Tracker stopped at 14:30\. Check the server/);
});

test('home renders 150k plays under 1 s', async () => {
  const db = connectedDb();
  const add = db.prepare(
    "INSERT INTO plays (track_id, track_name, artist_name, album_name, started_at, ended_at, ms_played, source) VALUES (?, ?, ?, ?, ?, ?, 200000, 'import')",
  );
  db.exec('BEGIN');
  for (let i = 0; i < 150_000; i++) {
    const end = NOW - i * 20 * MIN;
    const t = (i * 7919) % 6000;
    add.run(`t${t}`, `Song ${t}`, `Artist ${t % 900}`, `Album ${t % 2000}`, end - 200_000, end);
  }
  db.exec('COMMIT');
  await withServer({ db }, async (http) => {
    const start = performance.now();
    const res = await http('/?range=all', { headers: { cookie: 'dhm_top_range=all' } });
    assert.equal(res.status, 200);
    await res.text();
    const ms = performance.now() - start;
    assert.ok(ms < 1000, `took ${Math.round(ms)} ms`);
  });
});
