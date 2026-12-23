import { randomBytes } from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { handleCallback, loginUrl } from '../auth.ts';
import type { Config } from '../config.ts';
import { getSetting, setSetting } from '../db.ts';
import { EXPERIMENTS, setExperimentNote, startExperiment, stopExperiment } from '../experiments.ts';
import { previewImport, runImport } from '../import/importer.ts';
import { ImportError, parseExport, type ParsedExport } from '../import/parse.ts';
import { OwnerMismatch, type SpotifyClient } from '../spotify.ts';
import { totals } from '../stats.ts';
import type { Poller, TrackerStatus } from '../tracker/poller.ts';
import { accuracyPage } from './accuracy-page.ts';
import { importDone, importPreview } from './components.ts';
import { dataPage } from './data-page.ts';
import { albumPage, artistPage, homePage, trackPage } from './listening.ts';
import { liveState } from './live.ts';
import { connectPage, layout, plainPage, type Layout } from './layout.ts';
import { CLOCKS, oneOf, readCookies, readPrefs, THEMES, UNITS, type Prefs } from './prefs.ts';
import { sendStatic } from './static.ts';

type Deps = {
  db: DatabaseSync;
  cfg: Config;
  spotify: SpotifyClient;
  // runOnce lets a login take effect right away instead of at the next check.
  poller: Pick<Poller, 'status'> & Partial<Pick<Poller, 'runOnce'>>;
  now?: () => number;
};

const LOGIN_TTL_MS = 10 * 60_000;
const IMPORT_TTL_MS = 30 * 60_000;
const MAX_UPLOAD_BYTES = 500_000_000;
const MAX_FORM_BYTES = 100_000;
const COOKIE_AGE_S = 365 * 86_400;

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function sendHtml(res: ServerResponse, status: number, html: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  res.end(html);
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function redirect(res: ServerResponse, to: string, headers: http.OutgoingHttpHeaders = {}, status = 302): void {
  res.writeHead(status, { Location: to, 'Cache-Control': 'no-store', ...headers });
  res.end();
}

/** There is no password, so another website open in the same browser must not be able to post here. */
function fromOwnPages(req: IncomingMessage): boolean {
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined) return site === 'same-origin' || site === 'none';
  const { origin, host } = req.headers;
  return origin === undefined || (URL.canParse(origin) && new URL(origin).host === host);
}

class TooLarge extends Error {}

/** Parses a posted form or JSON body with the platform's own parser. */
function bodyOf(req: IncomingMessage, maxBytes: number): Request {
  if (Number(req.headers['content-length'] ?? Infinity) > maxBytes) throw new TooLarge();
  return new Request('http://localhost/', {
    method: 'POST',
    headers: { 'Content-Type': req.headers['content-type'] ?? '' },
    body: Readable.toWeb(req) as ReadableStream<Uint8Array> as BodyInit,
    duplex: 'half',
  } as RequestInit);
}

export function createServer(deps: Deps): http.Server {
  const { db, cfg } = deps;
  const now = deps.now ?? (() => Date.now());
  let login: { state: string; expiresAt: number } | null = null;
  let pending: { id: string; parsed: ParsedExport; expiresAt: number } | null = null;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;

  function status(): TrackerStatus {
    const s = deps.poller.status();
    return getSetting(db, 'refresh_token') === undefined ? { ...s, state: 'disconnected' } : s;
  }

  function sendPage(
    res: ServerResponse,
    prefs: Prefs,
    page: Omit<Layout, 'prefs' | 'status' | 'now' | 'live'>,
    code = 200,
  ): void {
    const s = status();
    const t = now();
    sendHtml(res, code, layout({ ...page, prefs, status: s, now: t, live: liveState(db, s, t) }));
  }

  const notFound = (res: ServerResponse, prefs: Prefs): void =>
    sendPage(
      res,
      prefs,
      { title: 'Not found', tab: null, narrow: true, body: '<div class="page-single stack"><h1 class="page-title">Nothing here</h1><p><a href="/" class="btn btn-secondary">Listening</a></p></div>' },
      404,
    );

  async function callback(url: URL, res: ServerResponse, prefs: Prefs): Promise<void> {
    const fail = (code: number, title: string, html: string) =>
      sendHtml(res, code, plainPage(title, `<p class="prose">${html}</p><a href="/login" class="btn btn-primary">Try again</a>`, prefs, now()));
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const valid = login !== null && state === login.state && now() < login.expiresAt;
    login = null;
    if (!valid || !code) return fail(400, "Login didn't finish", "Spotify didn't confirm the login. Start it again from here.");
    try {
      await handleCallback(db, deps.spotify, code);
    } catch (err) {
      if (err instanceof OwnerMismatch) {
        return fail(403, 'Another Spotify account', 'This DHM.fm belongs to another Spotify account. Log in with the one it was set up with.');
      }
      console.error('Spotify login failed:', err);
      return fail(502, 'Spotify refused the login', 'Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env, then try again.');
    }
    if (getSetting(db, 'connected_at') === undefined) setSetting(db, 'connected_at', String(now()));
    await deps.poller.runOnce?.();
    redirect(res, '/');
  }

  async function saveDisplay(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const form = await bodyOf(req, MAX_FORM_BYTES).formData();
    const text = (name: string) => form.get(name)?.toString();
    const saved = [
      ['dhm_theme', oneOf(THEMES, text('theme'))],
      ['dhm_clock', oneOf(CLOCKS, text('clock'))],
      ['dhm_unit', oneOf(UNITS, text('unit'))],
    ].filter((pair) => pair[1] !== undefined);
    const cookies = saved.map(([name, value]) => `${name}=${value}; Path=/; Max-Age=${COOKIE_AGE_S}; SameSite=Lax`);
    // Units set here apply everywhere, so lists that had their own go back to following it.
    if (form.has('unit')) {
      for (const name of ['dhm_top_unit', 'dhm_recent_unit']) cookies.push(`${name}=; Path=/; Max-Age=0; SameSite=Lax`);
    }
    redirect(res, '/data#display-heading', cookies.length ? { 'Set-Cookie': cookies } : {}, 303);
  }

  /** `/accuracy/experiments/<key>/<start|stop|note>`. False when that isn't one. */
  async function experiment(req: IncomingMessage, res: ServerResponse, key: string, verb: string): Promise<boolean> {
    if (!EXPERIMENTS.some((e) => e.key === key)) return false;
    if (verb === 'start') startExperiment(db, key, now());
    else if (verb === 'stop') stopExperiment(db, key, now());
    else if (verb === 'note') {
      const form = await bodyOf(req, MAX_FORM_BYTES).formData();
      setExperimentNote(db, key, (form.get('note')?.toString() ?? '').trim().slice(0, 300));
    } else return false;
    redirect(res, `/accuracy#exp-${key}`, {}, 303);
    return true;
  }

  async function importPreviewApi(req: IncomingMessage, res: ServerResponse, prefs: Prefs): Promise<void> {
    let files: { name: string; bytes: Uint8Array }[];
    try {
      const form = await bodyOf(req, MAX_UPLOAD_BYTES).formData();
      const uploads = form.getAll('files').filter((f) => typeof f !== 'string');
      files = await Promise.all(uploads.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    } catch (err) {
      if (err instanceof TooLarge) throw err;
      return sendJson(res, 400, { error: "The upload didn't arrive whole. Try again." });
    }
    try {
      const parsed = parseExport(files);
      const preview = previewImport(db, parsed);
      pending = { id: randomBytes(16).toString('hex'), parsed, expiresAt: now() + IMPORT_TTL_MS };
      // A lifetime of plays is big; don't keep it in memory if nobody confirms.
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => (pending = null), IMPORT_TTL_MS).unref();
      sendJson(res, 200, { id: pending.id, preview, html: importPreview(preview, prefs) });
    } catch (err) {
      if (!(err instanceof ImportError)) throw err;
      sendJson(res, 400, { error: err.message });
    }
  }

  async function importCommitApi(req: IncomingMessage, res: ServerResponse, prefs: Prefs): Promise<void> {
    const body = (await bodyOf(req, MAX_FORM_BYTES).json().catch(() => null)) as { id?: unknown } | null;
    if (pending === null || body?.id !== pending.id || now() >= pending.expiresAt) {
      return sendJson(res, 404, { error: 'That import expired. Choose the files again.' });
    }
    const { parsed } = pending;
    pending = null;
    clearTimeout(pendingTimer);
    const allTimeBefore = totals(db, 'all', now()).ms;
    const result = runImport(db, parsed, now());
    const allTimeAfter = totals(db, 'all', now()).ms;
    sendJson(res, 200, { result, allTimeBefore, allTimeAfter, html: importDone(result, allTimeBefore, allTimeAfter, prefs) });
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const cookies = readCookies(req);
    const prefs = readPrefs(req, cookies);
    let parts: string[];
    try {
      // Split before decoding: a name like "AC/DC" has an encoded slash in it.
      parts = url.pathname.slice(1).split('/').map(decodeURIComponent);
    } catch {
      return notFound(res, prefs);
    }
    const [section] = parts;

    if (req.method === 'POST') {
      if (!fromOwnPages(req)) return sendJson(res, 403, { error: 'Not allowed from another site' });
      if (getSetting(db, 'owner_id') === undefined) return redirect(res, '/', {}, 303);
      if (url.pathname === '/data/display') return saveDisplay(req, res);
      if (url.pathname === '/api/import/preview') return importPreviewApi(req, res, prefs);
      if (url.pathname === '/api/import/commit') return importCommitApi(req, res, prefs);
      if (section === 'accuracy' && parts[1] === 'experiments' && parts.length === 4) {
        if (await experiment(req, res, parts[2], parts[3])) return;
      }
      return notFound(res, prefs);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Not allowed' });

    if (['css', 'fonts', 'js', 'icons'].includes(section)) {
      if (parts.length !== 2 || !(await sendStatic(req, res, parts.join('/')))) notFound(res, prefs);
      return;
    }
    if (url.pathname === '/login') {
      login = { state: randomBytes(16).toString('hex'), expiresAt: now() + LOGIN_TTL_MS };
      return redirect(res, loginUrl(cfg, login.state));
    }
    if (url.pathname === '/callback') return callback(url, res, prefs);

    if (getSetting(db, 'owner_id') === undefined) {
      if (!['', 'data', 'accuracy', 'track', 'artist', 'album'].includes(section)) return notFound(res, prefs);
      return sendHtml(res, 200, connectPage(cfg.redirectUri, prefs, now()));
    }
    if (url.pathname === '/api/live') return sendJson(res, 200, liveState(db, status(), now()));
    const context = { db, prefs, status: status(), now: now(), query: url.searchParams, cookies };
    const page =
      url.pathname === '/'
        ? homePage(context)
        : section === 'track' && parts.length === 2
          ? trackPage(context, parts[1])
          : section === 'artist' && parts.length === 2
            ? artistPage(context, parts[1])
            : section === 'album' && parts.length === 3
              ? albumPage(context, parts[1], parts[2])
              : null;
    if (page) return sendPage(res, prefs, { ...page, tab: 'listening' });
    if (url.pathname === '/accuracy') {
      const body = accuracyPage(db, prefs, now());
      return sendPage(res, prefs, { title: 'Accuracy', tab: 'accuracy', narrow: true, body, scripts: ['bars', 'accuracy'] });
    }
    if (url.pathname === '/data') {
      const body = dataPage({ db, cfg, prefs, status: status(), now: now() });
      return sendPage(res, prefs, { title: 'Data', tab: 'data', narrow: true, body, scripts: ['import'] });
    }
    notFound(res, prefs);
  }

  return http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (err instanceof TooLarge) {
        sendJson(res, 413, { error: 'That upload is too large.' });
        return;
      }
      console.error('Request failed:', err);
      if (res.headersSent) return res.destroy();
      if (req.url?.startsWith('/api/')) return sendJson(res, 500, { error: 'Something broke. The server log has the details.' });
      sendHtml(res, 500, plainPage('Something broke', '<p class="prose">The server log has the details.</p>', readPrefs(req), now()));
    });
  });
}
