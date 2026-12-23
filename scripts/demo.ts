// The real app on made-up data: no Spotify, nothing saved. `npm run demo`, then http://127.0.0.1:8787
// HOST=0.0.0.0 shares it with a phone on the same network. Songs play in real time through the real tracker, starting 40 s before the first one ends.
import type { Config } from '../src/config.ts';
import { insertPlay, openDb, setSetting } from '../src/db.ts';
import { startExperiment, stopExperiment } from '../src/experiments.ts';
import { runImport } from '../src/import/importer.ts';
import type { ImportRow } from '../src/import/parse.ts';
import { SpotifyClient } from '../src/spotify.ts';
import type { Sample } from '../src/tracker/plays.ts';
import { Poller } from '../src/tracker/poller.ts';
import { createServer } from '../src/web/server.ts';

type Song = { id: string; name: string; artist: string; album: string; ms: number };

const NAMED: [string, string, string, number][] = [
  ['Lantern Hours', 'Mira Okafor', 'Glass Harbor', 271],
  ['很久很久以後的某一天 (電影原聲帶版)', '林予安', '夜色手札', 258],
  ['夜航', '陳嘉禾', '夜間電台', 235],
  ['Glass Harbor', 'The Quiet Northern', 'Glass Harbor', 245],
  ['Salt & Cedar', 'Salt & Cedar', 'Low Tide Letters', 214],
  ['Side B Loop', 'A/B Tape', 'Reel 04', 198],
  ['Platform 9 Rain', 'Mira Okafor', 'Glass Harbor', 263],
  ['Amber Filament', 'Mira Okafor', 'Night Meters', 228],
  ['Morning Crosstown', 'The Quiet Northern', 'Westward Lines', 249],
  ['Last Ferry Out', 'Nora Lindqvist', 'Salt Fog', 284],
  ['雨の終電', '高橋健太', '東京深夜', 231],
  ['새벽 두 시의 창가', '서지우', '겨울 산책', 244],
];
const MORE_ARTISTS = ['Kieran Hale', 'Sora Watanabe', 'Mina Cho', 'Elliot Vance', 'Clara Solis', 'Tarek Haddad', 'Yuna Park', 'Bram Vermeer', 'Anja Novak', 'Devon Brooks'];
const MORE_TITLES = ['Sodium Glow', 'Cold Engine', 'Tape Splice', 'Bridge Over Gray', 'Quiet Room', 'Second Signal', 'Winter Telemetry', 'Silver Foil', 'Subway Hum', 'Dry Dock', 'Faint Static', 'Hollow Pines', 'Eastbound', 'Late Shift', 'Copper Wire', 'North Pier'];

const songs: Song[] = NAMED.map(([name, artist, album, s], i) => ({ id: `demo${i}`, name, artist, album, ms: s * 1000 }));
MORE_TITLES.forEach((title, i) =>
  ['', ' II', ' (Live)', ' (Demo)', ' III'].forEach((suffix, j) => {
    const artist = MORE_ARTISTS[(i * 3 + j) % MORE_ARTISTS.length];
    songs.push({ id: `more${i}-${j}`, name: title + suffix, artist, album: `${title.split(' ')[0]} Sessions`, ms: (175 + ((i * 37 + j * 11) % 130)) * 1000 });
  }),
);

// Same numbers every run.
let seed = 42;
const random = () => {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
};
// Low indexes come up more, so the named songs lead the lists.
const pick = () => songs[Math.floor(random() ** 1.3 * songs.length)];

const now = Date.now();
const midnight = (daysAgo: number) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysAgo).getTime();
};
const TRACKING_DAYS = 50;
const EXPORT_DAYS_AGO = 7;

const db = openDb(':memory:');
setSetting(db, 'owner_id', 'demo');
setSetting(db, 'refresh_token', 'demo');

const exported: ImportRow[] = [];
db.exec('BEGIN');
for (let daysAgo = 1100; daysAgo >= 0; daysAgo--) {
  let at = midnight(daysAgo) + (7 + random() * 3) * 3_600_000;
  const plays = Math.floor(20 + random() * 45);
  for (let i = 0; i < plays && at < now - 10 * 60_000; i++) {
    const song = pick();
    const roll = random();
    const msPlayed = roll < 0.05 ? Math.floor(4000 + random() * 20_000) : roll < 0.12 ? Math.floor(song.ms * (0.3 + random() * 0.6)) : song.ms;
    const endedAt = at + msPlayed;
    if (daysAgo >= EXPORT_DAYS_AGO) {
      exported.push({
        trackId: song.id, trackName: song.name, artistName: song.artist, albumName: song.album, endedAt, msPlayed,
        skipped: msPlayed < song.ms, offline: random() < 0.03, shuffle: random() < 0.5, platform: 'ios', reasonStart: null, reasonEnd: null,
      });
    }
    // The tracker misses a play now and then, and more on a few bad days.
    const missed = random() < (daysAgo % 17 === 3 ? 0.25 : 0.01);
    if (daysAgo < TRACKING_DAYS && !missed) {
      const estimated = random() < 0.02;
      const counted = estimated ? song.ms : msPlayed;
      insertPlay(db, {
        trackId: song.id, trackName: song.name, artistName: song.artist, albumName: song.album, artistIds: null, trackMs: song.ms,
        startedAt: endedAt - counted, endedAt, msPlayed: counted, source: estimated ? 'backstop' : 'live', estimated, seenUntil: null,
      });
    }
    at = endedAt + (random() < 0.12 ? random() * 3 * 3_600_000 : 1000);
  }
}
const limits = db.prepare('INSERT INTO rate_limit_log (at, endpoint, reason, retry_after_s) VALUES (?, ?, ?, ?)');
for (let i = 0; i < 12; i++) {
  limits.run(now - i * 9 * 3_600_000, i % 3 ? '/me/player/currently-playing' : '/me/player/recently-played', i === 5 ? 'QUOTA_EXCEEDED' : null, 4 + i);
}
startExperiment(db, 'seek', midnight(18) + 14 * 3_600_000);
stopExperiment(db, 'seek', midnight(18) + 14.5 * 3_600_000);
startExperiment(db, 'crossfade', midnight(1) + 20 * 3_600_000);
stopExperiment(db, 'crossfade', midnight(1) + 20.4 * 3_600_000);
db.exec('COMMIT');
const end = exported.at(-1)!.endedAt;
runImport(
  db,
  { rows: exported, fileNames: ['Streaming_History_Audio_2023-2026.json'], spans: [{ start: exported[0].endedAt - exported[0].msPlayed, end }] },
  midnight(EXPORT_DAYS_AGO - 1) + 18 * 3_600_000,
);

/** Plays the named songs in order, for as long as the demo runs. */
function playing(at: number): Sample {
  let into = at - now + NAMED[0][3] * 1000 - 40_000;
  for (let i = 0; ; i = (i + 1) % NAMED.length) {
    const song = songs[i];
    if (into < song.ms) {
      return {
        at, trackId: song.id, trackName: song.name, artistName: song.artist, albumName: song.album, artistIds: [],
        isPlaying: true, progressMs: into, durationMs: song.ms,
      };
    }
    into -= song.ms;
  }
}

const port = Number(process.env.PORT ?? 8787);
const cfg: Config = {
  clientId: 'demo',
  clientSecret: 'demo',
  redirectUri: 'https://your-server.your-tailnet.ts.net:8443/callback',
  port,
  dataDir: '.',
};
const poller = new Poller(db, {
  currentlyPlaying: async () => playing(Date.now()),
  recentlyPlayed: async () => [],
});
poller.start();
const spotify = new SpotifyClient(db, cfg, async () => {
  throw new Error('The demo never talks to Spotify');
});
createServer({ db, cfg, spotify, poller }).listen(port, process.env.HOST ?? '127.0.0.1', () => console.log(`Demo on http://127.0.0.1:${port}`));
