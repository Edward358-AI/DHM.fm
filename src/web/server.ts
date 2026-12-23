import { randomBytes } from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { handleCallback, loginUrl } from '../auth.ts';
import type { Config } from '../config.ts';
import { getSetting } from '../db.ts';
import { escapeHtml, formatClock, formatDhm } from '../format.ts';
import { OwnerMismatch, type SpotifyClient } from '../spotify.ts';
import { recentPlays, totals } from '../stats.ts';
import type { Poller, TrackerStatus } from '../tracker/poller.ts';

type Deps = {
  db: DatabaseSync;
  cfg: Config;
  spotify: SpotifyClient;
  poller: Pick<Poller, 'status'>;
  now?: () => number;
};

const LOGIN_TTL_MS = 10 * 60_000;
const SILENT_AFTER_MS = 120_000;

function send(res: ServerResponse, status: number, body: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
  });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>DHM.fm</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="refresh" content="15; url=/">
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:0 auto;padding:16px;overflow-wrap:anywhere}</style>
</head><body><h1>DHM.fm</h1>${body}</body></html>`);
}

function redirect(res: ServerResponse, to: string): void {
  res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' });
  res.end();
}

function trackerLine(s: TrackerStatus, now: number): string {
  const time = (t: number) => new Date(t).toLocaleTimeString();
  if (s.state === 'rate-limited') return `Spotify asked DHM.fm to wait. Checking again at ${time(s.retryAt ?? now)}.`;
  if (s.lastPollAt === null) return 'Waiting for the first answer from Spotify.';
  if (now - s.lastPollAt > SILENT_AFTER_MS) return `No answer from Spotify since ${time(s.lastPollAt)}.`;
  const c = s.current;
  if (!c) return 'Tracking. Nothing playing.';
  return `${c.lastPlaying ? 'Playing' : 'Paused'}: ${escapeHtml(c.trackName)}, ${escapeHtml(c.artistName)}. Counted ${formatClock(c.msPlayed)} of this play.`;
}

// shortcut: one plain page, enough to connect Spotify and see that tracking works; build plan Task 8 replaces it.
function page({ db, cfg, poller }: Deps, now: number): string {
  if (!getSetting(db, 'refresh_token')) {
    return `<p><a href="/login">Connect Spotify</a></p><p>Redirect URI in use: ${escapeHtml(cfg.redirectUri)}</p>`;
  }
  const today = totals(db, 'today', now);
  const rows = recentPlays(db, 10).map(
    (p) =>
      `<li>${new Date(p.startedAt).toLocaleString()}: ${escapeHtml(p.trackName)}, ${escapeHtml(p.artistName)}, ${
        p.source === 'estimated' ? '≈' : ''
      }${formatClock(p.msPlayed)}</li>`,
  );
  return `<p>${trackerLine(poller.status(), now)}</p><p>Today: ${formatDhm(today.ms)}, ${today.streams} streams</p>
<h2>Recent plays</h2><ul>${rows.join('') || '<li>Nothing yet</li>'}</ul>`;
}

export function createServer(deps: Deps): http.Server {
  const now = deps.now ?? (() => Date.now());
  let login: { state: string; expiresAt: number } | null = null;

  async function callback(url: URL, res: ServerResponse): Promise<void> {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const valid = login !== null && state === login.state && now() < login.expiresAt;
    login = null;
    if (!valid || !code) {
      return send(res, 400, '<p>That login didn\'t finish. <a href="/login">Try again</a></p>');
    }
    try {
      await handleCallback(deps.db, deps.spotify, code);
    } catch (err) {
      if (err instanceof OwnerMismatch) {
        return send(res, 403, '<p>This DHM.fm belongs to another Spotify account.</p>');
      }
      console.error('Spotify login failed:', err);
      return send(
        res,
        502,
        '<p>Spotify refused the login. Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env, then <a href="/login">try again</a>.</p>',
      );
    }
    redirect(res, '/');
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method !== 'GET') return send(res, 405, '<p>Not allowed.</p>');
    if (url.pathname === '/') return send(res, 200, page(deps, now()));
    if (url.pathname === '/login') {
      login = { state: randomBytes(16).toString('hex'), expiresAt: now() + LOGIN_TTL_MS };
      return redirect(res, loginUrl(deps.cfg, login.state));
    }
    if (url.pathname === '/callback') return callback(url, res);
    send(res, 404, '<p>Nothing here.</p>');
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error('Request failed:', err);
      if (!res.headersSent) send(res, 500, '<p>Something broke. The server log has the details.</p>');
      else res.destroy();
    });
  });
}
