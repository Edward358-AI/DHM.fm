import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config.ts';
import { openDb } from './db.ts';
import { SpotifyClient } from './spotify.ts';
import { Poller } from './tracker/poller.ts';
import { createServer } from './web/server.ts';

const cfg = readConfig(process.env);
mkdirSync(cfg.dataDir, { recursive: true });
const db = openDb(join(cfg.dataDir, 'dhm.db'));
const spotify = new SpotifyClient(db, cfg);
const poller = new Poller(db, spotify);
const server = createServer({ db, cfg, spotify, poller });

poller.start();
server.listen(cfg.port, () => console.log(`DHM.fm is running on port ${cfg.port}`));

let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections();
  await poller.stop(); // keeps the song in progress for the next start
  db.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
