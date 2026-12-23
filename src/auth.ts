import type { DatabaseSync } from 'node:sqlite';
import type { Config } from './config.ts';
import { deleteSetting, getSetting, setSetting } from './db.ts';
import { OwnerMismatch, type SpotifyClient } from './spotify.ts';

export { OwnerMismatch };

export const SCOPES = 'user-read-currently-playing user-read-recently-played';

export function loginUrl(cfg: Config, state: string): string {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    redirect_uri: cfg.redirectUri,
    scope: SCOPES,
    state,
  });
  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export async function handleCallback(
  db: DatabaseSync,
  client: SpotifyClient,
  code: string,
): Promise<void> {
  const prevRefresh = getSetting(db, 'refresh_token');
  await client.exchangeCode(code);
  try {
    const { id } = await client.me();
    const owner = getSetting(db, 'owner_id');
    if (owner && owner !== id) {
      throw new OwnerMismatch('This DHM.fm instance belongs to another Spotify account');
    }
    setSetting(db, 'owner_id', id);
  } catch (err) {
    client.clearAccessToken();
    if (prevRefresh === undefined) deleteSetting(db, 'refresh_token');
    else setSetting(db, 'refresh_token', prevRefresh);
    throw err;
  }
}
