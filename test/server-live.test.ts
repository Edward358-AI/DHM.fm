import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.TZ = 'UTC';

import { addPlay, connectedDb, current, idle, NOW, withServer } from './helpers.ts';

test('/api/live shape while playing and when idle', async () => {
  const db = connectedDb();
  addPlay(db, { endedAt: NOW - 3_600_000, msPlayed: 200_000 });
  await withServer({ db, status: { ...idle(), current: current() } }, async (http) => {
    assert.deepEqual(await (await http('/api/live')).json(), {
      label: 'live',
      retryAt: null,
      quota: false,
      lastPollAt: NOW - 2000,
      nowPlaying: {
        trackId: 't-lantern',
        trackName: 'Lantern Hours',
        artistName: 'Mira Okafor',
        albumName: 'Glass Harbor',
        isPlaying: true,
        progressMs: 134_000,
        durationMs: 271_000,
        countedMs: 118_000,
        at: NOW - 2000,
      },
      latestPlayId: 1,
      now: NOW,
      day: '2026-12-21',
    });
  });
  await withServer({ db: connectedDb() }, async (http) => {
    const live = await (await http('/api/live')).json();
    assert.equal(live.label, 'idle');
    assert.equal(live.nowPlaying, null);
    assert.equal(live.latestPlayId, null);
  });
});

test('a page carries the live state it was drawn with', async () => {
  await withServer({ db: connectedDb(), status: { ...idle(), current: current({ trackName: `"It's" <b>` }) } }, async (http) => {
    const html = await (await http('/')).text();
    const attr = /data-live-state="([^"]*)"/.exec(html)![1];
    const live = JSON.parse(attr.replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'));
    assert.deepEqual(live, await (await http('/api/live')).json());
  });
});

test('/api/live has nothing to say before the first login', async () => {
  await withServer({}, async (http) => {
    assert.equal((await http('/api/live')).status, 404);
  });
});
