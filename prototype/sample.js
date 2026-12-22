const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

export const NOW = Date.parse('2026-12-21T14:02:00Z');
export const REDIRECT_URI = 'https://your-server.ts.net:8443/callback';
export const DEFAULT_CUSTOM = { from: '2026-11-01', to: '2026-12-14' };

export const EXPERIMENTS = [
  { key: 'seek', name: 'Seek forward and back' },
  { key: 'switch', name: 'Switch songs mid-song' },
  { key: 'pause', name: 'Long pause' },
  { key: 'repeat-one', name: 'Repeat one' },
  { key: 'early-skip', name: 'Skip in the first seconds' },
  { key: 'crossfade', name: 'Crossfade' },
  { key: 'offline', name: 'Offline on phone' },
  { key: 'private', name: 'Private session' },
  { key: 'switch-device', name: 'Switch devices mid-song' },
];

const CATALOG = [
  { id: 't-lantern', track: 'Lantern Hours', artist: 'Mira Okafor', album: 'Glass Harbor', trackMs: 271_000 },
  { id: 't-longday', track: '很久很久以後的某一天 (電影原聲帶版)', artist: '林予安', album: '夜色手札', trackMs: 258_000 },
  { id: 't-night', track: '夜航', artist: '陳嘉禾', album: '夜間電台', trackMs: 235_000 },
  { id: 't-harbor', track: 'Glass Harbor', artist: 'The Quiet Northern', album: 'Glass Harbor', trackMs: 245_000 },
  { id: 't-cedar', track: 'Salt & Cedar', artist: 'Salt & Cedar', album: 'Low Tide Letters', trackMs: 214_000 },
  { id: 't-ab', track: 'Side B Loop', artist: 'A/B Tape', album: 'Reel 04', trackMs: 198_000 },
  { id: 't-rain', track: 'Platform 9 Rain', artist: 'Mira Okafor', album: 'Glass Harbor', trackMs: 263_000 },
  { id: 't-static', track: 'Amber Filament', artist: 'Mira Okafor', album: 'Night Meters', trackMs: 228_000 },
  { id: 't-dawn', track: 'Morning Crosstown', artist: 'The Quiet Northern', album: 'Westward Lines', trackMs: 249_000 },
  { id: 't-ferry', track: 'Last Ferry Out', artist: 'Nora Lindqvist', album: 'Salt Fog', trackMs: 284_000 },
  { id: 't-koto', track: '雨の終電', artist: '高橋健太', album: '東京深夜', trackMs: 231_000 },
  { id: 't-seoul', track: '새벽 두 시의 창가', artist: '서지우', album: '겨울 산책', trackMs: 244_000 },
];

const EXTRA_ARTISTS = [
  'Kieran Hale', 'Sora Watanabe', 'Mina Cho', 'Elliot Vance', 'Clara Solis',
  'Tarek Haddad', 'Yuna Park', 'Bram Vermeer', 'Anja Novak', 'Devon Brooks',
  'Hana Fujimoto', 'Lukas Lind', 'Nadia Osei', 'Theo Mercer', 'Rina Takahashi',
  'Owen Holloway', 'Mei-Ling Zhou', 'Samir Patel', 'Freja Holm', 'Jonah Weiss',
];

const EXTRA_TITLES = [
  'Sodium Glow', 'Cold Engine', 'Tape Splice', 'Bridge Over Gray', 'Quiet Room',
  'Second Signal', 'Winter Telemetry', 'Paper Lantern', 'Silver Foil', 'Subway Hum',
  'Dry Dock', 'Faint Static', 'Hollow Pines', 'Eastbound', 'Late Shift',
  'Copper Wire', 'Glass Tube', 'North Pier', 'Soft Relay', 'Idle Needle',
];

function buildCatalog50() {
  const tracks = [...CATALOG];
  for (let i = tracks.length; i < 50; i++) {
    const artist = EXTRA_ARTISTS[i % EXTRA_ARTISTS.length];
    const title = EXTRA_TITLES[i % EXTRA_TITLES.length] + (i >= 32 ? ` II` : '');
    const album = `${title.split(' ')[0]} Sessions`;
    tracks.push({
      id: `t-${i + 1}`,
      track: title,
      artist,
      album,
      trackMs: (175 + (i * 11) % 130) * 1000,
    });
  }
  return tracks;
}

export const ALL_TRACKS = buildCatalog50();

function makeBuckets(count, startMs, stepMs, weights, totalMs) {
  const sumW = weights.reduce((a, b) => a + b, 0);
  let assigned = 0;
  const rows = weights.map((w, i) => {
    const isLast = i === count - 1;
    const ms = isLast
      ? totalMs - assigned
      : Math.floor((totalMs * w) / sumW / MIN) * MIN;
    assigned += ms;
    return { start: startMs + i * stepMs, end: startMs + (i + 1) * stepMs, ms };
  });
  return rows;
}

const DAY_START = Date.UTC(2026, 11, 21, 0, 0, 0);
const TODAY_WEIGHTS = [0, 0, 0, 0, 0, 0, 0, 1, 3, 2, 1, 4, 5, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const WEEK_WEIGHTS = [16, 22, 14, 28, 19, 25, 11];
const MONTH_WEIGHTS = [
  14, 18, 9, 21, 16, 12, 8, 22, 24, 15,
  11, 19, 26, 17, 13, 20, 23, 14, 10, 18,
  21, 25, 16, 12, 19, 22, 27, 15, 18, 11,
];
const YEAR_WEIGHTS = [18, 21, 24, 19, 22, 17, 25, 28, 23, 26, 29, 20];
const ALL_WEIGHTS = [14, 22, 27, 31, 35, 29];

function buildRanges() {
  const defs = {
    today: {
      ms: (1 * 60 + 42) * MIN,
      streams: 24,
      shortPlays: 2,
      estimated: 4 * MIN,
      importMs: 0,
      buckets: makeBuckets(24, DAY_START, HOUR, TODAY_WEIGHTS, (1 * 60 + 42) * MIN),
    },
    '7d': {
      ms: ((1 * 24 + 14) * 60 + 28) * MIN,
      streams: 548,
      shortPlays: 14,
      estimated: 8 * MIN,
      importMs: 0,
      buckets: makeBuckets(7, DAY_START - 6 * DAY, DAY, WEEK_WEIGHTS, ((1 * 24 + 14) * 60 + 28) * MIN),
    },
    '30d': {
      ms: ((6 * 24 + 4) * 60 + 13) * MIN,
      streams: 2431,
      shortPlays: 64,
      estimated: 15 * MIN,
      importMs: 0,
      buckets: makeBuckets(30, DAY_START - 29 * DAY, DAY, MONTH_WEIGHTS, ((6 * 24 + 4) * 60 + 13) * MIN),
    },
    '12m': {
      ms: ((48 * 24 + 11) * 60 + 5) * MIN,
      streams: 18420,
      shortPlays: 492,
      estimated: 15 * MIN,
      importMs: ((42 * 24 + 6) * 60 + 52) * MIN,
      buckets: makeBuckets(12, Date.UTC(2026, 0, 1), 30 * DAY, YEAR_WEIGHTS, ((48 * 24 + 11) * 60 + 5) * MIN),
    },
    all: {
      ms: ((164 * 24 + 7) * 60 + 20) * MIN,
      streams: 61804,
      shortPlays: 1815,
      estimated: 15 * MIN,
      importMs: ((158 * 24 + 3) * 60 + 7) * MIN,
      buckets: makeBuckets(6, Date.UTC(2021, 0, 1), 365 * DAY, ALL_WEIGHTS, ((164 * 24 + 7) * 60 + 20) * MIN),
    },
  };

  for (const r of Object.values(defs)) {
    const sumB = r.buckets.reduce((s, b) => s + b.ms, 0);
    r.ms = sumB;
    r.bySource = {
      import: r.importMs,
      live: r.ms - r.importMs - r.estimated,
      estimated: r.estimated,
    };
  }
  return defs;
}

export const RANGES_DATA = buildRanges();

function parseIsoDay(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const t = Date.UTC(y, mo, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo || dt.getUTCDate() !== d) return null;
  return t;
}

export function getCustomRangeData(fromIso, toIso) {
  const fromStart = parseIsoDay(fromIso);
  const toStart = parseIsoDay(toIso);
  if (fromStart === null || toStart === null || fromStart > toStart) return null;
  const nDays = Math.round((toStart - fromStart) / DAY) + 1;
  const LIVE_CUTOFF = Date.UTC(2026, 10, 22);

  let bucketMode;
  let buckets;
  if (nDays === 1) {
    bucketMode = 'hour';
    const seed = Math.floor(fromStart / DAY);
    const totalMs = (120 + (Math.abs(seed * 37) % 130)) * MIN;
    const weights = TODAY_WEIGHTS.map((w, i) => w + ((seed + i) % 3 === 0 ? 1 : 0));
    buckets = makeBuckets(24, fromStart, HOUR, weights, totalMs);
  } else if (nDays <= 90) {
    bucketMode = 'day';
    buckets = [];
    for (let i = 0; i < nDays; i++) {
      const start = fromStart + i * DAY;
      const dayNum = Math.floor(start / DAY);
      const mins = 150 + (Math.abs(dayNum * 79 + i * 17) % 240);
      buckets.push({ start, end: start + DAY, ms: mins * MIN });
    }
  } else {
    bucketMode = 'month';
    buckets = [];
    const d0 = new Date(fromStart);
    const d1 = new Date(toStart);
    let y = d0.getUTCFullYear();
    let mo = d0.getUTCMonth();
    const endY = d1.getUTCFullYear();
    const endMo = d1.getUTCMonth();
    while (y < endY || (y === endY && mo <= endMo)) {
      const mStart = Date.UTC(y, mo, 1);
      const mEnd = Date.UTC(y, mo + 1, 1);
      const overlapStart = Math.max(mStart, fromStart);
      const overlapEnd = Math.min(mEnd, toStart + DAY);
      const daysInSlice = Math.max(1, Math.round((overlapEnd - overlapStart) / DAY));
      const mins = daysInSlice * (180 + (Math.abs((y * 12 + mo) * 41) % 140));
      buckets.push({ start: mStart, end: mEnd, ms: mins * MIN });
      mo++;
      if (mo > 11) { mo = 0; y++; }
    }
  }

  const ms = buckets.reduce((s, b) => s + b.ms, 0);
  let importMs = 0;
  let liveRaw = 0;
  for (const b of buckets) {
    if (b.end <= LIVE_CUTOFF) importMs += b.ms;
    else if (b.start >= LIVE_CUTOFF) liveRaw += b.ms;
    else {
      const frac = (LIVE_CUTOFF - b.start) / Math.max(1, b.end - b.start);
      const imp = Math.floor((b.ms * frac) / MIN) * MIN;
      importMs += imp;
      liveRaw += b.ms - imp;
    }
  }
  const estimated = liveRaw > 20 * MIN ? Math.min(15 * MIN, Math.max(MIN, Math.floor((liveRaw * 0.015) / MIN) * MIN)) : 0;
  const live = liveRaw - estimated;
  const streams = ms > 0 ? Math.max(1, Math.round(ms / 220_000)) : 0;
  const shortPlays = Math.round(streams * 0.026);

  return {
    ms,
    streams,
    shortPlays,
    bySource: { import: importMs, live, estimated },
    buckets,
    bucketMode,
    fromStart,
    toStart,
    nDays,
  };
}

function scaleTopRows(range, customMs) {
  const factor = range === 'custom'
    ? Math.max(0.03, (customMs || RANGES_DATA['30d'].ms) / RANGES_DATA['30d'].ms)
    : { today: 0.04, '7d': 0.25, '30d': 1, '12m': 7.4, all: 22 }[range];
  const tracks = ALL_TRACKS.map((t, i) => {
    const baseMin = Math.max(4, Math.round(372 * Math.pow(0.935, i) * factor));
    const streams = Math.max(1, Math.round((baseMin * 60) / (t.trackMs / 1000)));
    return {
      key: t.id,
      name: t.track,
      secondary: t.artist,
      artistName: t.artist,
      albumName: t.album,
      ms: baseMin * MIN,
      streams,
      estimatedMs: i === 3 ? 4 * MIN : 0,
    };
  });

  const artistMap = new Map();
  for (const row of tracks) {
    const cur = artistMap.get(row.artistName);
    if (!cur) {
      artistMap.set(row.artistName, {
        key: row.artistName,
        name: row.artistName,
        secondary: row.name,
        artistName: row.artistName,
        albumName: row.albumName,
        ms: row.ms,
        streams: row.streams,
        estimatedMs: row.estimatedMs,
        topSongMs: row.ms,
      });
    } else {
      cur.ms += row.ms;
      cur.streams += row.streams;
      cur.estimatedMs += row.estimatedMs;
      if (row.ms > cur.topSongMs) {
        cur.topSongMs = row.ms;
        cur.secondary = row.name;
      }
    }
  }
  while (artistMap.size < 50) {
    const idx = artistMap.size;
    const name = `${EXTRA_ARTISTS[idx % EXTRA_ARTISTS.length]} (${Math.floor(idx / 20) + 1})`;
    const ms = Math.max(2, Math.round(28 * Math.pow(0.94, idx) * factor)) * MIN;
    artistMap.set(name, {
      key: name,
      name,
      secondary: EXTRA_TITLES[idx % EXTRA_TITLES.length],
      artistName: name,
      albumName: 'Single',
      ms,
      streams: Math.max(1, Math.round(ms / 210_000)),
      estimatedMs: 0,
    });
  }
  const artists = [...artistMap.values()].sort((a, b) => b.ms - a.ms).slice(0, 50);

  const albumMap = new Map();
  for (const row of tracks) {
    const k = `${row.artistName}\u0000${row.albumName}`;
    const cur = albumMap.get(k);
    if (!cur) {
      albumMap.set(k, {
        key: k,
        name: row.albumName,
        secondary: row.artistName,
        artistName: row.artistName,
        albumName: row.albumName,
        ms: row.ms,
        streams: row.streams,
        estimatedMs: row.estimatedMs,
      });
    } else {
      cur.ms += row.ms;
      cur.streams += row.streams;
      cur.estimatedMs += row.estimatedMs;
    }
  }
  while (albumMap.size < 50) {
    const idx = albumMap.size;
    const artistName = artists[idx % artists.length].name;
    const albumName = `Archive Vol. ${idx + 1}`;
    const ms = Math.max(2, Math.round(26 * Math.pow(0.94, idx) * factor)) * MIN;
    albumMap.set(`${artistName}\u0000${albumName}`, {
      key: `${artistName}\u0000${albumName}`,
      name: albumName,
      secondary: artistName,
      artistName,
      albumName,
      ms,
      streams: Math.max(1, Math.round(ms / 210_000)),
      estimatedMs: 0,
    });
  }
  const albums = [...albumMap.values()].sort((a, b) => b.ms - a.ms).slice(0, 50);

  return { tracks, artists, albums };
}

export function getTopLists(range, customMs) {
  return scaleTopRows(range, customMs);
}

export const RECENT_PLAYS = (() => {
  const rows = [
    {
      id: 901, trackId: 't-lantern', trackName: 'Lantern Hours', artistName: 'Mira Okafor', albumName: 'Glass Harbor',
      startedAt: Date.parse('2026-12-21T14:02:00Z'), endedAt: Date.parse('2026-12-21T14:05:42Z'),
      msPlayed: 222_000, trackMs: 271_000, source: 'live', skipped: false, offline: false, shuffle: false,
    },
    {
      id: 900, trackId: 't-night', trackName: '夜航', artistName: '陳嘉禾', albumName: '夜間電台',
      startedAt: Date.parse('2026-12-21T13:58:00Z'), endedAt: Date.parse('2026-12-21T13:58:12Z'),
      msPlayed: 12_000, trackMs: 235_000, source: 'live', skipped: true, offline: false, shuffle: false,
    },
    {
      id: 899, trackId: 't-harbor', trackName: 'Glass Harbor', artistName: 'The Quiet Northern', albumName: 'Glass Harbor',
      startedAt: Date.parse('2026-12-21T13:41:00Z'), endedAt: Date.parse('2026-12-21T13:45:05Z'),
      msPlayed: 245_000, trackMs: 245_000, source: 'estimated', skipped: false, offline: false, shuffle: false,
    },
    {
      id: 898, trackId: 't-longday', trackName: '很久很久以後的某一天 (電影原聲帶版)', artistName: '林予安', albumName: '夜色手札',
      startedAt: Date.parse('2026-12-21T12:18:00Z'), endedAt: Date.parse('2026-12-21T12:22:18Z'),
      msPlayed: 258_000, trackMs: 258_000, source: 'live', skipped: false, offline: false, shuffle: true,
    },
    {
      id: 897, trackId: 't-cedar', trackName: 'Salt & Cedar', artistName: 'Salt & Cedar', albumName: 'Low Tide Letters',
      startedAt: Date.parse('2026-12-21T11:44:00Z'), endedAt: Date.parse('2026-12-21T11:47:34Z'),
      msPlayed: 214_000, trackMs: 214_000, source: 'live', skipped: false, offline: false, shuffle: false,
    },
    {
      id: 896, trackId: 't-ab', trackName: 'Side B Loop', artistName: 'A/B Tape', albumName: 'Reel 04',
      startedAt: Date.parse('2026-12-21T09:12:00Z'), endedAt: Date.parse('2026-12-21T09:12:21Z'),
      msPlayed: 21_000, trackMs: 198_000, source: 'live', skipped: false, offline: false, shuffle: false,
    },
  ];

  // Yesterday + earlier days up to 60 rows
  let ts = Date.parse('2026-12-20T22:14:00Z');
  for (let i = 0; i < 54; i++) {
    const t = ALL_TRACKS[(i * 3) % ALL_TRACKS.length];
    const isShort = i % 11 === 4;
    const isEst = i % 15 === 7;
    const isImport = i >= 26;
    const msPlayed = isShort ? 17_000 : isEst ? t.trackMs : Math.max(45_000, t.trackMs - (i % 4) * 14_000);
    rows.push({
      id: 895 - i,
      trackId: t.id,
      trackName: t.track,
      artistName: t.artist,
      albumName: t.album,
      startedAt: ts,
      endedAt: ts + msPlayed,
      msPlayed,
      trackMs: isImport && i % 2 === 0 ? null : t.trackMs,
      source: isImport ? 'import' : isEst ? 'estimated' : 'live',
      skipped: isShort,
      offline: isImport && i % 9 === 0,
      shuffle: i % 5 === 0,
    });
    ts -= (i % 4 === 3 ? 11 * HOUR : 18 * MIN);
  }
  return rows;
})();

export function getRecentPlaysForRange(range, fromIso, toIso) {
  if (range === 'all') return RECENT_PLAYS;
  if (range === 'today') return RECENT_PLAYS.filter((r) => r.startedAt >= DAY_START);
  if (range === '7d') return RECENT_PLAYS.filter((r) => r.startedAt >= NOW - 7 * DAY);
  if (range === '30d') return RECENT_PLAYS.filter((r) => r.startedAt >= NOW - 30 * DAY);
  if (range === '12m') return RECENT_PLAYS.filter((r) => r.startedAt >= NOW - 365 * DAY);
  const fromStart = parseIsoDay(fromIso);
  const toStart = parseIsoDay(toIso);
  if (fromStart === null || toStart === null || fromStart > toStart) return [];
  const inRange = RECENT_PLAYS.filter((r) => r.startedAt >= fromStart && r.startedAt < toStart + DAY);
  if (inRange.length) return inRange;
  const nDays = Math.round((toStart - fromStart) / DAY) + 1;
  const span = Math.max(HOUR, nDays * DAY - 2 * HOUR);
  const count = Math.min(24, Math.max(6, nDays * 3));
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = ALL_TRACKS[(i * 5 + nDays) % ALL_TRACKS.length];
    const startedAt = toStart + 21 * HOUR - Math.round((i / Math.max(1, count - 1)) * span);
    const isShort = i % 9 === 4;
    const msPlayed = isShort ? 19_000 : Math.max(60_000, t.trackMs - (i % 3) * 12_000);
    const src = startedAt < Date.UTC(2026, 10, 22) ? 'import' : 'live';
    out.push({
      id: 2000 - i,
      trackId: t.id,
      trackName: t.track,
      artistName: t.artist,
      albumName: t.album,
      startedAt,
      endedAt: startedAt + msPlayed,
      msPlayed,
      trackMs: src === 'import' && i % 2 === 0 ? null : t.trackMs,
      source: src,
      skipped: isShort,
      offline: false,
      shuffle: i % 4 === 0,
    });
  }
  return out;
}

export function getNowPlayingState(stateName) {
  const base = {
    trackId: 't-lantern',
    trackName: 'Lantern Hours',
    artistName: 'Mira Okafor',
    albumName: 'Glass Harbor',
    progressMs: 134_000,
    durationMs: 271_000,
    countedMs: 118_000,
    lastEndAt: Date.parse('2026-12-21T14:02:00Z'),
    retryAt: Date.parse('2026-12-21T14:06:00Z'),
    stoppedAt: Date.parse('2026-12-21T13:10:00Z'),
  };
  return { state: stateName, ...base };
}

export function getTrackData(id) {
  const found = ALL_TRACKS.find((t) => t.id === id) || CATALOG[0];
  const isFeatured = found.id === 't-lantern';
  const totalMs = isFeatured ? (14 * 60 + 9) * MIN : Math.max(12, Math.round(found.trackMs / 4000)) * MIN;
  const est = isFeatured ? 9 * MIN : 0;
  const imp = Math.floor(Math.floor((totalMs - est) / MIN) * 0.65) * MIN;
  const live = totalMs - est - imp;
  const firstPlayed = Date.parse('2021-03-03T19:15:00Z');
  const lastPlayed = Date.parse('2026-12-20T14:02:00Z');

  const plays = [];
  const totalPlays = isFeatured ? 68 : 28;
  for (let i = 0; i < totalPlays; i++) {
    const ratio = i / Math.max(1, totalPlays - 1);
    // Cluster slightly toward recent plays while spanning 2021..2026
    const t = Math.round(lastPlayed - Math.pow(ratio, 1.35) * (lastPlayed - firstPlayed));
    const source = i === 2 ? 'estimated' : i < 16 ? 'live' : 'import';
    const msPlayed = source === 'estimated'
      ? found.trackMs
      : i === 5
        ? 18_000
        : Math.max(45_000, found.trackMs - (i % 5) * 11_000);
    plays.push({
      id: 5000 - i,
      trackId: found.id,
      trackName: found.track,
      artistName: found.artist,
      albumName: found.album,
      startedAt: t,
      endedAt: t + msPlayed,
      msPlayed,
      trackMs: source === 'import' && !isFeatured ? null : found.trackMs,
      source,
      skipped: i === 5,
      offline: i % 9 === 0 && source === 'import',
      shuffle: i % 4 === 0,
    });
  }

  return {
    trackId: found.id,
    trackName: found.track,
    artistName: found.artist,
    albumName: found.album,
    trackMs: found.trackMs,
    summary: {
      ms: totalMs,
      streams: isFeatured ? 231 : Math.max(8, Math.round(totalMs / found.trackMs)),
      shortPlays: isFeatured ? 12 : 2,
      bySource: { import: imp, live, estimated: est },
      firstPlayed,
      lastPlayed,
    },
    plays,
  };
}

export function getArtistData(name) {
  const artistName = name || 'Mira Okafor';
  const matching = ALL_TRACKS.filter((t) => t.artist === artistName);
  const tracks = matching.length ? matching : [
    { id: `t-gen-${artistName}`, track: 'Opening Track', artist: artistName, album: 'Collected Works', trackMs: 224_000 },
  ];
  const songs = tracks.map((t, i) => ({
    key: t.id,
    name: t.track,
    secondary: t.album,
    artistName: t.artist,
    albumName: t.album,
    ms: (i === 0 ? 849 : 340 - i * 60) * MIN,
    streams: i === 0 ? 231 : 84 - i * 15,
    estimatedMs: i === 0 ? 9 * MIN : 0,
  }));
  const albumMap = new Map();
  for (const s of songs) {
    const cur = albumMap.get(s.albumName);
    if (!cur) {
      albumMap.set(s.albumName, {
        key: `${artistName}\u0000${s.albumName}`,
        name: s.albumName,
        secondary: artistName,
        artistName,
        albumName: s.albumName,
        ms: s.ms,
        streams: s.streams,
        estimatedMs: s.estimatedMs,
      });
    } else {
      cur.ms += s.ms;
      cur.streams += s.streams;
      cur.estimatedMs += s.estimatedMs;
    }
  }
  const albums = [...albumMap.values()].sort((a, b) => b.ms - a.ms);
  const totalMs = songs.reduce((s, r) => s + r.ms, 0);
  const est = songs.reduce((s, r) => s + r.estimatedMs, 0);
  const imp = Math.floor(Math.floor((totalMs - est) / MIN) * 0.72) * MIN;
  const live = totalMs - est - imp;
  return {
    artistName,
    summary: {
      ms: totalMs,
      streams: songs.reduce((s, r) => s + r.streams, 0),
      shortPlays: 19,
      bySource: { import: imp, live, estimated: est },
      firstPlayed: Date.parse('2021-03-03T19:15:00Z'),
      lastPlayed: Date.parse('2026-12-21T14:02:00Z'),
    },
    topSong: songs[0],
    topAlbum: albums[0],
    songs,
    albums,
  };
}

export function getAlbumData(artist, album) {
  const artistName = artist || 'Mira Okafor';
  const albumName = album || 'Glass Harbor';
  const matching = ALL_TRACKS.filter((t) => t.artist === artistName && t.album === albumName);
  const tracks = matching.length ? matching : [
    { id: `t-alb-${albumName}`, track: `${albumName} (Title Track)`, artist: artistName, album: albumName, trackMs: 245_000 },
  ];
  const songs = tracks.map((t, i) => ({
    key: t.id,
    name: t.track,
    secondary: artistName,
    artistName,
    albumName,
    ms: (i === 0 ? 849 : 412 - i * 80) * MIN,
    streams: i === 0 ? 231 : 104 - i * 20,
    estimatedMs: i === 0 ? 9 * MIN : 0,
  }));
  const totalMs = songs.reduce((s, r) => s + r.ms, 0);
  const est = songs.reduce((s, r) => s + r.estimatedMs, 0);
  const imp = Math.floor(Math.floor((totalMs - est) / MIN) * 0.68) * MIN;
  const live = totalMs - est - imp;
  return {
    artistName,
    albumName,
    summary: {
      ms: totalMs,
      streams: songs.reduce((s, r) => s + r.streams, 0),
      shortPlays: 14,
      bySource: { import: imp, live, estimated: est },
      firstPlayed: Date.parse('2021-03-03T19:15:00Z'),
      lastPlayed: Date.parse('2026-12-21T14:02:00Z'),
    },
    topSong: songs[0],
    songs,
  };
}

// Accuracy: Nov 2 to Dec 14, 2026 (43 days)
// Export total = 415h 31m = 24931 min; Tracked total = 412h 10m = 24730 min (-0.8%)
export const ACCURACY_DATA = (() => {
  const start = Date.UTC(2026, 10, 2);
  const days = [];
  const totalExportMin = 415 * 60 + 31;
  const totalTrackedMin = 412 * 60 + 10;

  // Hand-set 5 notable gap days, distribute the remainder smoothly
  const special = new Map([
    ['2026-12-03', { exportMin: 192, trackedMin: 161 }], // -16.1% (Export 3h 12m, Tracked 2h 41m)
    ['2026-11-19', { exportMin: 615, trackedMin: 538 }], // -12.5%
    ['2026-11-08', { exportMin: 540, trackedMin: 602 }], // +11.5%
    ['2026-11-27', { exportMin: 480, trackedMin: 432 }], // -10.0%
    ['2026-12-10', { exportMin: 590, trackedMin: 552 }], // -6.4%
  ]);

  let specExp = 0;
  let specTrk = 0;
  for (const v of special.values()) {
    specExp += v.exportMin;
    specTrk += v.trackedMin;
  }
  const remIdxs = [];
  const rawExp = new Array(43).fill(0);
  const rawTrk = new Array(43).fill(0);
  const deltaPattern = [-14, 12, -8, 0, 9, -18, 6, -11, 15, -5];

  for (let i = 0; i < 43; i++) {
    const iso = new Date(start + i * DAY).toISOString().slice(0, 10);
    if (special.has(iso)) {
      const s = special.get(iso);
      rawExp[i] = s.exportMin;
      rawTrk[i] = s.trackedMin;
    } else {
      const k = remIdxs.length;
      remIdxs.push(i);
      const wave = ((k * 73) % 160) - 80;
      rawExp[i] = 592 + wave;
      rawTrk[i] = rawExp[i] + deltaPattern[k % deltaPattern.length];
    }
  }

  let expDiff = totalExportMin - rawExp.reduce((a, b) => a + b, 0);
  let trkDiff = totalTrackedMin - rawTrk.reduce((a, b) => a + b, 0);
  for (let j = 0; expDiff !== 0; j++) {
    const idx = remIdxs[j % remIdxs.length];
    const step = expDiff > 0 ? 1 : -1;
    rawExp[idx] += step;
    expDiff -= step;
  }
  for (let j = 0; trkDiff !== 0; j++) {
    const idx = remIdxs[j % remIdxs.length];
    const step = trkDiff > 0 ? 1 : -1;
    rawTrk[idx] += step;
    trkDiff -= step;
  }

  for (let i = 0; i < 43; i++) {
    const t = start + i * DAY;
    const iso = new Date(t).toISOString().slice(0, 10);
    days.push({
      day: iso,
      start: t,
      exportMs: rawExp[i] * MIN,
      trackedMs: rawTrk[i] * MIN,
    });
  }

  // Re-normalize any wave rounding edge: exact totals guaranteed by construction
  const trackedMs = days.reduce((s, d) => s + d.trackedMs, 0);
  const exportMs = days.reduce((s, d) => s + d.exportMs, 0);
  const diffPct = ((trackedMs - exportMs) / exportMs) * 100;

  return {
    importedAt: Date.parse('2026-12-15T09:14:00Z'),
    days,
    trackedMs,
    exportMs,
    diffPct,
    experiments: [
      { key: 'seek', name: 'Seek forward and back', note: 'Jumped 3 times in chorus', state: 'done', startedAt: Date.parse('2026-12-04T14:10:00Z'), stoppedAt: Date.parse('2026-12-04T14:25:00Z'), trackedMs: 15 * MIN, exportMs: 15 * MIN, diffPct: 0 },
      { key: 'switch', name: 'Switch songs mid-song', note: '', state: 'done', startedAt: Date.parse('2026-12-05T19:02:00Z'), stoppedAt: Date.parse('2026-12-05T19:14:00Z'), trackedMs: 11 * MIN, exportMs: 12 * MIN, diffPct: -8.3 },
      { key: 'pause', name: 'Long pause', note: '', state: 'idle', startedAt: null, stoppedAt: null, trackedMs: 0, exportMs: 0, diffPct: null },
      { key: 'repeat-one', name: 'Repeat one', note: '', state: 'idle', startedAt: null, stoppedAt: null, trackedMs: 0, exportMs: 0, diffPct: null },
      { key: 'early-skip', name: 'Skip in the first seconds', note: '', state: 'idle', startedAt: null, stoppedAt: null, trackedMs: 0, exportMs: 0, diffPct: null },
      { key: 'crossfade', name: 'Crossfade', note: '6 s overlap in desktop app', state: 'waiting', startedAt: Date.parse('2026-12-18T20:10:00Z'), stoppedAt: Date.parse('2026-12-18T20:30:00Z'), trackedMs: 20 * MIN, exportMs: 0, diffPct: null },
      { key: 'offline', name: 'Offline on phone', note: '', state: 'idle', startedAt: null, stoppedAt: null, trackedMs: 0, exportMs: 0, diffPct: null },
      { key: 'private', name: 'Private session', note: '', state: 'idle', startedAt: null, stoppedAt: null, trackedMs: 0, exportMs: 0, diffPct: null },
      { key: 'switch-device', name: 'Switch devices mid-song', note: '', state: 'idle', startedAt: null, stoppedAt: null, trackedMs: 0, exportMs: 0, diffPct: null },
    ],
  };
})();

export const DATA_PAGE_SAMPLE = {
  importPreview: {
    fileNames: ['Streaming_History_Audio_2019-2026.json'],
    found: 18_204,
    rangeStart: Date.parse('2019-03-03T08:00:00Z'),
    rangeEnd: Date.parse('2026-12-14T23:55:00Z'),
    newPlays: 17_950,
    alreadyImported: 254,
    replacesLive: 1_312,
    replacesEstimated: 41,
    allTimeBeforeMs: RANGES_DATA.all.ms,
    allTimeAfterMs: RANGES_DATA.all.ms + ((12 * 24 + 4) * 60 + 18) * MIN,
  },
  imports: [
    {
      id: 2,
      createdAt: Date.parse('2026-12-15T09:14:00Z'),
      fileNames: 'my_spotify_data.zip',
      playsAdded: 14_812,
      rangeStart: Date.parse('2024-01-01T00:00:00Z'),
      rangeEnd: Date.parse('2026-12-14T23:55:00Z'),
      superseded: 1_353,
    },
    {
      id: 1,
      createdAt: Date.parse('2024-01-03T18:40:00Z'),
      fileNames: 'Streaming_History_Audio_2021-2023.json',
      playsAdded: 46_992,
      rangeStart: Date.parse('2021-03-03T19:15:00Z'),
      rangeEnd: Date.parse('2023-12-31T23:59:00Z'),
      superseded: 0,
    },
  ],
  rateLimits: {
    count7d: 12,
    longestWaitS: 15,
    rows: [
      { at: Date.parse('2026-12-20T18:14:00Z'), endpoint: '/me/player/currently-playing', reason: null, retryAfterS: 15 },
      { at: Date.parse('2026-12-19T21:05:00Z'), endpoint: '/me/player/currently-playing', reason: null, retryAfterS: 12 },
      { at: Date.parse('2026-12-18T11:42:00Z'), endpoint: '/me/player/recently-played', reason: null, retryAfterS: 8 },
      { at: Date.parse('2026-12-16T08:19:00Z'), endpoint: '/me/player/currently-playing', reason: 'QUOTA_EXCEEDED', retryAfterS: 15 },
    ],
  },
};
