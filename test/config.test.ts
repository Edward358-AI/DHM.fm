import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readConfig } from '../src/config.ts';

const baseEnv = {
  SPOTIFY_CLIENT_ID: 'cid',
  SPOTIFY_CLIENT_SECRET: 'csec',
  SPOTIFY_REDIRECT_URI: 'https://dhm.ts.net/callback',
};

test('readConfig names every missing variable', () => {
  assert.throws(() => readConfig({}), /SPOTIFY_CLIENT_ID.*SPOTIFY_CLIENT_SECRET.*SPOTIFY_REDIRECT_URI/s);
});

test('readConfig defaults', () => {
  const cfg = readConfig(baseEnv);
  assert.deepEqual(cfg, {
    clientId: 'cid',
    clientSecret: 'csec',
    redirectUri: 'https://dhm.ts.net/callback',
    port: 8787,
    dataDir: './data',
  });
});

test('readConfig accepts PORT and DATA_DIR and rejects invalid PORT', () => {
  const cfg = readConfig({ ...baseEnv, PORT: '9000', DATA_DIR: '/var/dhm' });
  assert.equal(cfg.port, 9000);
  assert.equal(cfg.dataDir, '/var/dhm');
  assert.throws(() => readConfig({ ...baseEnv, PORT: 'abc' }), /PORT/);
});
