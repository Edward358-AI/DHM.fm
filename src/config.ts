export type Config = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  port: number;
  dataDir: string;
};

const REQUIRED = ['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET', 'SPOTIFY_REDIRECT_URI'] as const;

export function readConfig(env: Record<string, string | undefined>): Config {
  const missing = REQUIRED.filter((k) => !env[k]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const rawPort = env.PORT?.trim();
  const port = rawPort ? Number(rawPort) : 8787;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT: ${env.PORT}`);
  }

  return {
    clientId: env.SPOTIFY_CLIENT_ID!.trim(),
    clientSecret: env.SPOTIFY_CLIENT_SECRET!.trim(),
    redirectUri: env.SPOTIFY_REDIRECT_URI!.trim(),
    port,
    dataDir: env.DATA_DIR?.trim() || './data',
  };
}
