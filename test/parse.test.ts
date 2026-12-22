import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import { ImportError, parseExport } from '../src/import/parse.ts';

function encode(value: unknown): Uint8Array {
  return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value));
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    ts: '2024-01-01T10:00:00Z',
    ms_played: 180_000,
    spotify_track_uri: 'spotify:track:abc',
    master_metadata_track_name: 'Lantern Hours',
    master_metadata_album_artist_name: 'Mira Okafor',
    master_metadata_album_album_name: 'Glass Harbor',
    reason_start: 'trackdone',
    reason_end: 'trackdone',
    skipped: false,
    shuffle: true,
    offline: false,
    platform: 'iOS',
    ...overrides,
  };
}

test('reads audio files from a zip and skips video', () => {
  const zipped = zipSync({
    'Spotify Extended Streaming History/Streaming_History_Audio_2024.json': encode([row()]),
    'Spotify Extended Streaming History/Streaming_History_Video_2024.json': encode([
      { ts: '2024-01-01T11:00:00Z', ms_played: 60_000, spotify_episode_uri: 'spotify:episode:1' },
    ]),
  });
  const parsed = parseExport([{ name: 'export.zip', bytes: zipped }]);
  assert.equal(parsed.rows.length, 1);
  assert.deepEqual(parsed.fileNames, ['Streaming_History_Audio_2024.json']);
});

test('rejects the Account data package', () => {
  assert.throws(
    () => parseExport([{ name: 'StreamingHistory_music_0.json', bytes: encode([]) }]),
    (err: unknown) =>
      err instanceof ImportError &&
      err.message ===
        'This is the Account data package. DHM.fm needs Extended streaming history, the files named Streaming_History_Audio_\u2026.json.',
  );
});

test('video only means no music', () => {
  assert.throws(
    () =>
      parseExport([
        {
          name: 'Streaming_History_Video_2024.json',
          bytes: encode([{ ts: '2024-01-01T11:00:00Z', ms_played: 50_000 }]),
        },
      ]),
    (err: unknown) =>
      err instanceof ImportError &&
      err.message === 'No music plays in these files. DHM.fm imports music only for now.',
  );
});

test('bad JSON names the file', () => {
  assert.throws(
    () => parseExport([{ name: 'Streaming_History_Audio_0.json', bytes: encode('{bad json') }]),
    (err: unknown) =>
      err instanceof ImportError &&
      /Couldn't read Streaming_History_Audio_0\.json as a Spotify export/.test(err.message),
  );
  assert.throws(
    () => parseExport([{ name: 'broken.zip', bytes: encode('not a zip') }]),
    (err: unknown) =>
      err instanceof ImportError && /Couldn't read broken\.zip as a Spotify export/.test(err.message),
  );
});

test('skips podcasts and zero-length plays', () => {
  const parsed = parseExport([
    {
      name: 'Streaming_History_Audio_2024.json',
      bytes: encode([
        row({ spotify_track_uri: null, spotify_episode_uri: 'spotify:episode:ep1' }),
        row({ spotify_track_uri: 'spotify:local:Artist:Album:Track:180' }),
        row({ ms_played: 0 }),
        row({ ms_played: -5 }),
        row({ spotify_track_uri: 'spotify:track:keep' }),
      ]),
    },
  ]);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].trackId, 'keep');
});

test('maps uri and ts', () => {
  const parsed = parseExport([
    {
      name: 'Streaming_History_Audio_2024.json',
      bytes: encode([
        row({
          spotify_track_uri: 'spotify:track:abc',
          ts: '2024-01-01T10:00:00Z',
          master_metadata_track_name: null,
          master_metadata_album_artist_name: null,
          master_metadata_album_album_name: null,
        }),
      ]),
    },
  ]);
  assert.deepEqual(parsed.rows[0], {
    trackId: 'abc',
    trackName: '(unknown)',
    artistName: '(unknown)',
    albumName: '(unknown)',
    endedAt: 1704103200000,
    msPlayed: 180_000,
    skipped: false,
    offline: false,
    shuffle: true,
    platform: 'iOS',
    reasonStart: 'trackdone',
    reasonEnd: 'trackdone',
  });
});

test('one span per audio file', () => {
  const zipped = zipSync({
    'Streaming_History_Audio_2023.json': encode([
      row({ ts: '2023-01-01T10:03:00Z', ms_played: 180_000 }),
      row({ ts: '2023-01-01T10:06:00Z', ms_played: 120_000 }),
    ]),
    'Streaming_History_Audio_2025.json': encode([
      row({ ts: '2025-06-01T12:02:00Z', ms_played: 120_000 }),
    ]),
    'Streaming_History_Video_2025.json': encode([
      { ts: '2025-06-01T15:00:00Z', ms_played: 60_000 },
    ]),
  });
  const parsed = parseExport([{ name: 'export.zip', bytes: zipped }]);
  assert.deepEqual(parsed.spans, [
    {
      start: Date.parse('2023-01-01T10:00:00Z'),
      end: Date.parse('2023-01-01T10:06:00Z'),
    },
    {
      start: Date.parse('2025-06-01T12:00:00Z'),
      end: Date.parse('2025-06-01T12:02:00Z'),
    },
  ]);
});
