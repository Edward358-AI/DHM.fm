import type { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.ts';
import { deleteSetting, getSetting, setSetting } from './db.ts';
import type { Sample } from './tracker/plays.ts';

const API_BASE = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

export class RateLimited extends Error {
  retryAfterS: number;
  quota: boolean;

  constructor(retryAfterS: number, quota: boolean) {
    super(quota ? `Spotify quota exceeded (${retryAfterS}s)` : `Spotify rate limited (${retryAfterS}s)`);
    this.retryAfterS = retryAfterS;
    this.quota = quota;
  }
}

export class NotConnected extends Error {}
export class OwnerMismatch extends Error {}

export type RecentItem = {
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  artistIds: string[];
  durationMs: number;
  playedAt: number;
};

type SpotifyTrack = {
  id?: string | null;
  name?: string;
  duration_ms?: number;
  is_local?: boolean;
  artists?: Array<{ id?: string | null; name?: string }>;
  album?: { name?: string };
};

export function toSample(json: unknown | null, at: number): Sample {
  if (!json || typeof json !== 'object') return { at, trackId: null };
  const data = json as {
    currently_playing_type?: string;
    is_playing?: boolean;
    progress_ms?: number | null;
    item?: SpotifyTrack | null;
  };
  const item = data.item;
  if (data.currently_playing_type !== 'track' || !item || item.is_local || !item.id) {
    return { at, trackId: null };
  }
  const artists = item.artists ?? [];
  return {
    at,
    trackId: item.id,
    trackName: item.name ?? '(unknown)',
    artistName: artists[0]?.name ?? '(unknown)',
    albumName: item.album?.name ?? '(unknown)',
    artistIds: artists.flatMap((a) => (a.id ? [a.id] : [])),
    isPlaying: Boolean(data.is_playing),
    progressMs: data.progress_ms ?? 0,
    durationMs: item.duration_ms ?? 0,
  };
}

export function toRecentItem(json: unknown): RecentItem | null {
  if (!json || typeof json !== 'object') return null;
  const entry = json as { played_at?: string; track?: SpotifyTrack | null };
  const track = entry.track;
  if (!track || track.is_local || !track.id || !entry.played_at) return null;
  const playedAt = Date.parse(entry.played_at);
  if (!Number.isFinite(playedAt)) return null;
  const artists = track.artists ?? [];
  return {
    trackId: track.id,
    trackName: track.name ?? '(unknown)',
    artistName: artists[0]?.name ?? '(unknown)',
    albumName: track.album?.name ?? '(unknown)',
    artistIds: artists.flatMap((a) => (a.id ? [a.id] : [])),
    durationMs: track.duration_ms ?? 0,
    playedAt,
  };
}

export class SpotifyClient {
  private db: DatabaseSync;
  private cfg: Config;
  private fetchFn: typeof fetch;
  private now: () => number;
  private timeoutMs: number;
  private accessToken: string | null = null;
  private expiresAt = 0;

  constructor(
    db: DatabaseSync,
    cfg: Config,
    fetchFn: typeof fetch = fetch,
    now: () => number = () => Date.now(),
    timeoutMs = 10_000,
  ) {
    this.db = db;
    this.cfg = cfg;
    this.fetchFn = fetchFn;
    this.now = now;
    this.timeoutMs = timeoutMs;
  }

  async currentlyPlaying(): Promise<Sample> {
    const res = await this.api('/me/player/currently-playing');
    if (res.status === 204) return { at: this.now(), trackId: null };
    return toSample(await res.json(), this.now());
  }

  async recentlyPlayed(): Promise<RecentItem[]> {
    const res = await this.api('/me/player/recently-played?limit=50');
    const data = (await res.json()) as { items?: unknown[] };
    return (data.items ?? []).flatMap((item) => {
      const parsed = toRecentItem(item);
      return parsed ? [parsed] : [];
    });
  }

  async me(): Promise<{ id: string }> {
    const res = await this.api('/me');
    const data = (await res.json()) as { id: string };
    return { id: data.id };
  }

  async exchangeCode(code: string): Promise<void> {
    await this.tokenRequest(
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.cfg.redirectUri,
      }),
    );
  }

  clearAccessToken(): void {
    this.accessToken = null;
    this.expiresAt = 0;
  }

  private async getToken(): Promise<string> {
    if (this.accessToken && this.now() < this.expiresAt) {
      return this.accessToken;
    }
    return this.refreshToken();
  }

  private async refreshToken(): Promise<string> {
    const refresh = getSetting(this.db, 'refresh_token');
    if (!refresh) throw new NotConnected('No Spotify refresh token');
    return this.tokenRequest(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refresh,
      }),
      true,
    );
  }

  private async tokenRequest(body: URLSearchParams, isRefresh = false): Promise<string> {
    const creds = Buffer.from(`${this.cfg.clientId}:${this.cfg.clientSecret}`).toString('base64');
    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${creds}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      // Non-JSON error body handled below.
    }
    if (!res.ok) {
      if (isRefresh && res.status === 400 && json.error === 'invalid_grant') {
        deleteSetting(this.db, 'refresh_token');
        this.accessToken = null;
        this.expiresAt = 0;
        throw new NotConnected('Spotify refresh token revoked');
      }
      throw new Error(`Spotify token error ${res.status}: ${text}`);
    }
    this.accessToken = String(json.access_token);
    const expiresIn = Number(json.expires_in ?? 3600);
    this.expiresAt = this.now() + Math.max(0, expiresIn - 60) * 1000;
    if (typeof json.refresh_token === 'string' && json.refresh_token) {
      setSetting(this.db, 'refresh_token', json.refresh_token);
    }
    return this.accessToken;
  }

  private async api(path: string, retried = false): Promise<Response> {
    const token = await this.getToken();
    const res = await this.fetchFn(`${API_BASE}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (res.status === 401 && !retried) {
      this.accessToken = null;
      this.expiresAt = 0;
      await this.refreshToken();
      return this.api(path, true);
    }

    if (res.status === 429) {
      const rawRetry = Number(res.headers.get('Retry-After'));
      const retryAfterS = Number.isFinite(rawRetry) && rawRetry > 0 ? Math.ceil(rawRetry) : 5;
      let reason: string | null = null;
      try {
        const body = (await res.json()) as { reason?: unknown };
        if (typeof body?.reason === 'string') reason = body.reason;
      } catch {
        // Plain-text 429 body has no JSON reason.
      }
      const endpoint = path.split('?')[0];
      this.db
        .prepare('INSERT INTO rate_limit_log (at, endpoint, reason, retry_after_s) VALUES (?, ?, ?, ?)')
        .run(this.now(), endpoint, reason, retryAfterS);
      throw new RateLimited(retryAfterS, reason === 'QUOTA_EXCEEDED');
    }

    if (!res.ok && res.status !== 204) {
      throw new Error(`Spotify API ${path} returned ${res.status}`);
    }
    return res;
  }
}
