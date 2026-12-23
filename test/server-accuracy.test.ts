import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import type { DatabaseSync } from 'node:sqlite';
import { runImport } from '../src/import/importer.ts';
import type { ImportRow } from '../src/import/parse.ts';
import { needleAngle } from '../src/web/accuracy-page.ts';
import { addPlay, connectedDb, NOW, withServer } from './helpers.ts';

const MIN = 60_000;
const DAY = 86_400_000;

/** `days` days ending 2026-12-14, each with one tracked play and one export play. */
function seed(db: DatabaseSync, days: number, trackedMin: number, exportMin: number): void {
  const rows: ImportRow[] = [];
  for (let i = 0; i < days; i++) {
    const endedAt = Date.parse('2026-12-14T12:00:00Z') - i * DAY;
    addPlay(db, { trackId: `t${i}`, endedAt, msPlayed: trackedMin * MIN });
    rows.push({
      trackId: `t${i}`, trackName: 'x', artistName: 'y', albumName: 'z', endedAt, msPlayed: exportMin * MIN,
      skipped: null, offline: null, shuffle: null, platform: null, reasonStart: null, reasonEnd: null,
    });
  }
  const spans = [{ start: rows.at(-1)!.endedAt - DAY, end: rows[0].endedAt }];
  runImport(db, { rows, fileNames: ['a.json'], spans }, Date.parse('2026-12-15T09:00:00Z'));
}

const post = (body: Record<string, string> = {}) => ({ method: 'POST', body: new URLSearchParams(body) });

test('needleAngle', () => {
  assert.equal(needleAngle(0), 0);
  assert.equal(needleAngle(5), 22.5);
  assert.equal(needleAngle(10), 45);
  assert.equal(needleAngle(-20), -45);
});

test('accuracy empty state still lists the experiments', async () => {
  await withServer({ db: connectedDb() }, async (http) => {
    const html = await (await http('/accuracy')).text();
    assert.match(html, /Accuracy needs a Spotify export that overlaps days DHM tracked\./);
    assert.match(html, /href="https:\/\/www\.spotify\.com\/account\/privacy\/"/);
    assert.match(html, /<a href="\/data" class="btn btn-secondary">Import export<\/a>/);
    assert.equal(html.match(/>Start<\/button>/g)?.length, 9);
    assert.doesNotMatch(html, /data-meter-needle/);
  });
});

test('accuracy shows drift and sentence', async () => {
  const db = connectedDb();
  seed(db, 10, 150, 160);
  await withServer({ db }, async (http) => {
    const html = await (await http('/accuracy')).text();
    assert.match(html, /Latest export: imported Dec 15, 2026/);
    assert.match(html, /<div class="big-figure tnum">\u22126\.3%<\/div>/);
    assert.match(html, /DHM tracked 1d 1h 0m\. Spotify's export has 1d 2h 40m\./);
    assert.match(html, /Dec 5 to Dec 14, 2026\. Negative means DHM counted less\./);
    assert.match(html, /data-meter-needle style="transform:rotate\(-28\.13deg\)"/);
    assert.match(html, />By day<\/h2>/);
    assert.equal(html.match(/data-day /g)?.length, 10);
    assert.equal(html.match(/data-gap-row/g)?.length, 5);
    assert.match(html, /comp-gap--under/);
  });
});

test('units apply to the accuracy page', async () => {
  const db = connectedDb();
  seed(db, 10, 150, 160);
  await withServer({ db }, async (http) => {
    const html = await (await http('/accuracy', { headers: { cookie: 'dhm_unit=m' } })).text();
    assert.match(html, /DHM tracked 1,500m\. Spotify's export has 1,600m\./);
  });
});

test('chart switches to weeks past 90 days', async () => {
  for (const [days, heading, bars] of [[90, 'By day', 90], [91, 'By week', 14]] as const) {
    const db = connectedDb();
    seed(db, days, 150, 160);
    await withServer({ db }, async (http) => {
      const html = await (await http('/accuracy')).text();
      assert.match(html, new RegExp(`>${heading}</h2>`));
      assert.equal(html.match(/data-day /g)?.length, bars);
    });
  }
});

test('experiment start and stop, with a note', async () => {
  const db = connectedDb();
  await withServer({ db }, async (http) => {
    const start = await http('/accuracy/experiments/crossfade/start', post());
    assert.equal(start.status, 303);
    assert.equal(start.headers.get('location'), '/accuracy#exp-crossfade');
    let html = await (await http('/accuracy', { headers: { cookie: 'dhm_clock=24' } })).text();
    assert.match(html, />Stop<\/button>/);
    assert.match(html, /Started at 15:00/);
    await http('/accuracy/experiments/crossfade/stop', post());
    await http('/accuracy/experiments/crossfade/note', post({ note: '12 s <fade>' }));
    html = await (await http('/accuracy')).text();
    assert.match(html, /Waiting for export/);
    assert.match(html, /value="12 s &lt;fade&gt;"/);
    assert.equal((await http('/accuracy/experiments/nope/start', post())).status, 404);
    assert.equal((await http('/accuracy/experiments/crossfade/nope', post())).status, 404);
    assert.equal((await http('/accuracy/experiments/crossfade/start')).status, 404);
  });
});

test('a finished experiment shows its result', async () => {
  const db = connectedDb();
  seed(db, 10, 150, 160);
  db.prepare("INSERT INTO experiments (key, started_at, stopped_at) VALUES ('seek', ?, ?)").run(
    Date.parse('2026-12-04T11:00:00Z'),
    Date.parse('2026-12-05T12:30:00Z'),
  );
  await withServer({ db, now: NOW }, async (http) => {
    const html = await (await http('/accuracy')).text();
    const row = html.slice(html.indexOf('id="exp-seek"'), html.indexOf('id="exp-switch"'));
    assert.match(row, /Logged Dec 4/);
    assert.match(row, /Tracked 2h 30m/);
    assert.match(row, /Export 2h 40m/);
    assert.match(row, /pct-neg">\u22126\.3%/);
  });
});
