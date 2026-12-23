import { unzipSync } from 'fflate';

export type ImportRow = {
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  endedAt: number;
  msPlayed: number;
  skipped: boolean | null;
  offline: boolean | null;
  shuffle: boolean | null;
  platform: string | null;
  reasonStart: string | null;
  reasonEnd: string | null;
};

export type ParsedExport = {
  rows: ImportRow[];
  fileNames: string[];
  spans: { start: number; end: number }[];
};

export class ImportError extends Error {}

const AUDIO_RE = /^Streaming_History_Audio_.*\.json$/i;
const VIDEO_RE = /^Streaming_History_Video_.*\.json$/i;
const ACCOUNT_RE = /^(?:StreamingHistory(?:_music_)?\d+|Userdata|Identity|Payments)\.json$/i;

function baseName(name: string): string {
  const parts = name.split(/[/\\]/);
  return parts[parts.length - 1] || name;
}

function unreadableError(name: string): ImportError {
  return new ImportError(
    `Couldn't read ${name} as a Spotify export. Pick the .zip Spotify emailed you, or the JSON files inside it.`,
  );
}

function toBoolOrNull(v: unknown): boolean | null {
  return typeof v === 'boolean' ? v : null;
}

function toStringOrNull(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

export function parseExport(files: { name: string; bytes: Uint8Array }[]): ParsedExport {
  if (files.length === 0) throw unreadableError('file');

  const entries: { name: string; bytes: Uint8Array }[] = [];
  for (const f of files) {
    const base = baseName(f.name);
    if (base.toLowerCase().endsWith('.zip')) {
      let unzipped: Record<string, Uint8Array>;
      try {
        unzipped = unzipSync(f.bytes);
      } catch {
        throw unreadableError(base);
      }
      for (const [entryPath, entryBytes] of Object.entries(unzipped)) {
        if (entryPath.endsWith('/') || entryPath.startsWith('__MACOSX/')) continue;
        entries.push({ name: baseName(entryPath), bytes: entryBytes });
      }
    } else {
      entries.push({ name: base, bytes: f.bytes });
    }
  }

  const audio = entries.filter((e) => AUDIO_RE.test(e.name));
  if (audio.length === 0) {
    if (entries.some((e) => ACCOUNT_RE.test(e.name))) {
      throw new ImportError(
        'This is the Account data package. DHM.fm needs Extended streaming history, the files named Streaming_History_Audio_\u2026.json.',
      );
    }
    if (entries.some((e) => VIDEO_RE.test(e.name))) {
      throw new ImportError('No music plays in these files. DHM.fm imports music only for now.');
    }
    throw unreadableError(baseName(files[0].name));
  }

  const decoder = new TextDecoder();
  const rows: ImportRow[] = [];
  const fileNames: string[] = [];
  const spans: { start: number; end: number }[] = [];

  for (const entry of audio) {
    fileNames.push(entry.name);
    let parsed: unknown;
    try {
      parsed = JSON.parse(decoder.decode(entry.bytes));
    } catch {
      throw unreadableError(entry.name);
    }
    if (!Array.isArray(parsed)) throw unreadableError(entry.name);

    let spanStart = Infinity;
    let spanEnd = -Infinity;

    for (const raw of parsed) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const uri = item.spotify_track_uri;
      const msPlayed = item.ms_played;
      if (typeof uri !== 'string' || !uri.startsWith('spotify:track:') || typeof msPlayed !== 'number' || msPlayed <= 0) {
        continue;
      }
      const trackId = uri.split(':')[2];
      if (!trackId) continue;
      const endedAt = typeof item.ts === 'string' ? Date.parse(item.ts) : NaN;
      if (!Number.isFinite(endedAt)) continue;

      const ms = Math.trunc(msPlayed);
      const startedAt = endedAt - ms;
      if (startedAt < spanStart) spanStart = startedAt;
      if (endedAt > spanEnd) spanEnd = endedAt;

      rows.push({
        trackId,
        trackName: toStringOrNull(item.master_metadata_track_name) ?? '(unknown)',
        artistName: toStringOrNull(item.master_metadata_album_artist_name) ?? '(unknown)',
        albumName: toStringOrNull(item.master_metadata_album_album_name) ?? '(unknown)',
        endedAt,
        msPlayed: ms,
        skipped: toBoolOrNull(item.skipped),
        offline: toBoolOrNull(item.offline),
        shuffle: toBoolOrNull(item.shuffle),
        platform: toStringOrNull(item.platform),
        reasonStart: toStringOrNull(item.reason_start),
        reasonEnd: toStringOrNull(item.reason_end),
      });
    }

    if (spanStart <= spanEnd) {
      spans.push({ start: spanStart, end: spanEnd });
    }
  }

  if (rows.length === 0) {
    throw new ImportError('No music plays in these files. DHM.fm imports music only for now.');
  }

  return { rows, fileNames, spans };
}
