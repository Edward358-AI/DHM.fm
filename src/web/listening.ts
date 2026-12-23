import type { DatabaseSync } from 'node:sqlite';
import { getSetting } from '../db.ts';
import { escapeHtml, formatClock } from '../format.ts';
import {
  albumPage as albumData,
  artistPage as artistData,
  buckets,
  dayTotals,
  latestPlay,
  pendingMs,
  recentPlays as recentRows,
  topAlbums,
  topArtists,
  topTracks,
  totals,
  trackPage as trackData,
  trackPlays,
  type Summary,
} from '../stats.ts';
import type { TrackerStatus } from '../tracker/poller.ts';
import {
  albumUrl,
  artistUrl,
  counter,
  customRangeFields,
  dayBars,
  nowPlaying,
  nowPlayingDock,
  playLog,
  playRug,
  rangeSelect,
  rangeSwitch,
  rankedList,
  recentPlays,
  segmented,
  showMore,
  sourceStrip,
  statsRow,
  topTile,
  trackUrl,
  unitSelect,
} from './components.ts';
import { countOf, formatCount, formatFullDate, formatTime, startOfDay } from './dates.ts';
import type { Layout } from './layout.ts';
import { trackerLabel } from './layout.ts';
import { oneOf, UNITS, type Prefs } from './prefs.ts';
import { rangeCaption, rangeFrom, rangeSpoken, savedRange } from './ranges.ts';

type Page = Pick<Layout, 'title' | 'body' | 'scripts' | 'backLink'>;

export type ListeningContext = {
  db: DatabaseSync;
  prefs: Prefs;
  status: TrackerStatus;
  now: number;
  query: URLSearchParams;
  cookies: Map<string, string>;
};

const DASH_TABS = ['overview', 'top', 'recent'] as const;
const FIRST_PAGE = { recent: 20, log: 50 };
const NEXT_PAGE = 50;
const SCRIPTS = ['range', 'bars', 'lists'];

/** How many rows of a list to show: `?recent=70`. */
function rowCount(query: URLSearchParams, param: 'recent' | 'log'): number {
  const n = Number(query.get(param));
  return Number.isInteger(n) && n > FIRST_PAGE[param] ? n : FIRST_PAGE[param];
}

function emptyNotice(db: DatabaseSync, prefs: Prefs, now: number): string {
  const since = Number(getSetting(db, 'connected_at') ?? NaN);
  const counting = Number.isNaN(since)
    ? ''
    : startOfDay(since) === startOfDay(now)
      ? `Counting since ${escapeHtml(formatTime(since, prefs))} today. `
      : `Counting since ${escapeHtml(formatFullDate(since, prefs))}. `;
  return `<div class="card stack"><p class="prose">${counting}Import your Spotify history to fill in the years before.</p>
    <div><a href="/data" class="btn btn-secondary">Import history</a></div></div>`;
}

export function homePage({ db, prefs, status, now, query, cookies }: ListeningContext): Page {
  const range = rangeFrom(query, cookies.get('dhm_range'));
  const topRange = savedRange(cookies.get('dhm_top_range'));
  const topPrefs = { ...prefs, unit: oneOf(UNITS, cookies.get('dhm_top_unit')) ?? prefs.unit };
  const recentPrefs = { ...prefs, unit: oneOf(UNITS, cookies.get('dhm_recent_unit')) ?? prefs.unit };
  const dash = oneOf(DASH_TABS, cookies.get('dhm_tab')) ?? 'overview';

  const summary = totals(db, range, now);
  const bars = buckets(db, range, now);
  // The song playing now isn't stored yet. Add it to the counter, the strip and its bar alike.
  const { current } = status;
  const bar = current && bars.find((b) => b.start <= current.endedAt && current.endedAt <= b.end);
  if (bar) {
    const ms = pendingMs(db, current);
    summary.ms += ms;
    summary.bySource.live += ms;
    bar.ms += ms;
  }

  const limit = rowCount(query, 'recent');
  const recent = recentRows(db, limit + 1);
  const hasMore = recent.length > limit;
  const shown = recent.slice(0, limit);
  const days = [...new Set(shown.map((r) => startOfDay(r.startedAt)))];
  const dayMs = new Map(dayTotals(db, days).map((ms, i) => [days[i], ms]));
  const latest = latestPlay(db);
  const empty = latest === null && current === null;

  const tabs = DASH_TABS.map(
    (key) =>
      `<button type="button" class="dash-tab" role="tab" aria-selected="${key === dash}" data-dash-tab="${key}" tabindex="${key === dash ? 0 : -1}">${{ overview: 'Overview', top: 'Top', recent: 'Recent' }[key]}</button>`,
  ).join('');
  const kinds: [string, string][] = [['tracks', 'Tracks'], ['artists', 'Artists'], ['albums', 'Albums']];
  const live = trackerLabel(status, now) === 'live';

  const body = `<div class="split" data-dash="${dash}">
    <div class="dash-tabs mobile-only" role="tablist" aria-label="Listening sections" data-dash-tabs>${tabs}</div>
    <div class="rail">
      <div class="sticky-range desktop-only">${rangeSwitch(range)}</div>
      <div class="dash-overview" data-dash-panel="overview">
        <div class="mobile-controls mobile-only">${rangeSelect(range, 'overview')}${unitSelect(prefs.unit, 'overview')}</div>
        ${customRangeFields(range, bars, 'overview', now)}
        ${counter(summary.ms, {
          id: 'home-counter',
          size: 'full',
          unit: prefs.unit,
          units: 'desktop',
          about: rangeSpoken(range, prefs),
          caption: rangeCaption(range, prefs),
          meta: `${countOf(summary.streams, 'stream', prefs)}, ${countOf(summary.shortPlays, 'short play', prefs)}`,
          live: live && bar != null,
        })}
        <div data-swap="empty">${empty ? emptyNotice(db, prefs, now) : ''}</div>
        <div data-swap="sources">${sourceStrip(summary.bySource, prefs)}</div>
        <div data-swap="bars">${dayBars(bars, range, prefs, now)}</div>
        <div data-swap="np" data-np-card>${empty ? '' : nowPlaying(status, latest, prefs, now)}</div>
      </div>
    </div>
    <div class="content">
      <section class="section" data-dash-panel="top" aria-labelledby="top-heading">
        <div class="mobile-controls mobile-only">${rangeSelect(topRange, 'top')}${unitSelect(topPrefs.unit, 'top')}</div>
        <div class="section-head">
          <div class="section-head-main">
            <h2 id="top-heading" class="section-title">Top</h2>
            <div class="section-inline-controls desktop-only-inline">${rangeSelect(topRange, 'top', true)}${unitSelect(topPrefs.unit, 'top', true)}</div>
          </div>
          <div class="mobile-only"><select class="select" aria-label="Top list" data-top-select>${kinds.map(([k, text]) => `<option value="${k}">${text}</option>`).join('')}</select></div>
          ${segmented('top', 'Top list', kinds, 'tracks')}
        </div>
        ${customRangeFields(topRange, buckets(db, topRange, now), 'top', now)}
        <div data-top-panel="tracks"><div data-swap="top-tracks">${rankedList(topTracks(db, topRange, now), 'tracks', topPrefs)}</div></div>
        <div data-top-panel="artists" hidden><div data-swap="top-artists">${rankedList(topArtists(db, topRange, now), 'artists', topPrefs)}</div></div>
        <div data-top-panel="albums" hidden><div data-swap="top-albums">${rankedList(topAlbums(db, topRange, now), 'albums', topPrefs)}</div></div>
      </section>
      <section class="section" data-dash-panel="recent" aria-labelledby="recent-heading">
        <div class="section-head">
          <div class="section-head-main">
            <h2 id="recent-heading" class="section-title">Recent plays</h2>
            <div class="section-inline-controls desktop-only-inline">${unitSelect(recentPrefs.unit, 'recent', true)}</div>
          </div>
          <div class="mobile-only">${unitSelect(recentPrefs.unit, 'recent')}</div>
        </div>
        <div data-swap="recent">${recentPlays(shown, dayMs, recentPrefs, now)}${hasMore ? showMore(limit + NEXT_PAGE, 'recent') : ''}</div>
      </section>
    </div>
  </div>
  <button type="button" class="np-dock" data-np-dock data-swap="dock" aria-label="Show now playing"${live ? '' : ' hidden'}>${nowPlayingDock(status, now)}</button>`;

  return {
    title: live && current ? `▶ ${current.trackName}` : 'DHM.fm',
    body,
    scripts: SCRIPTS,
  };
}

const titleClass = (name: string) =>
  /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(name) ? 'page-title page-title--cjk' : 'page-title';

function entityRail(name: string, lines: string, summary: Summary, stats: { label: string; value: string }[], prefs: Prefs): string {
  return `<div class="rail">
    <h1 class="${titleClass(name)}">${escapeHtml(name)}</h1>${lines}
    ${counter(summary.ms, { id: 'entity-counter', size: 'compact', unit: prefs.unit, about: `all time for ${name}` })}
    <div data-swap="sources">${sourceStrip(summary.bySource, prefs)}</div>
    <div data-swap="stats">${statsRow([
      { label: 'Streams', value: formatCount(summary.streams, prefs) },
      { label: 'Short plays', value: formatCount(summary.shortPlays, prefs) },
      ...stats,
    ])}</div>
  </div>`;
}

const firstAndLast = (s: Summary, prefs: Prefs) => [
  { label: 'First played', value: s.firstPlayed === null ? '—' : formatFullDate(s.firstPlayed, prefs) },
  { label: 'Last played', value: s.lastPlayed === null ? '—' : formatFullDate(s.lastPlayed, prefs) },
];

const byline = (href: string, text: string, cls: string) =>
  `<div class="${cls}"><a href="${escapeHtml(href)}">${escapeHtml(text)}</a></div>`;

const ENTITY = { scripts: SCRIPTS, backLink: true };

export function trackPage({ db, prefs, now, query }: ListeningContext, id: string): Page | null {
  const data = trackData(db, id);
  if (!data) return null;
  const plays = trackPlays(db, id);
  const limit = rowCount(query, 'log');
  const { trackName, artistName, albumName, trackMs, summary } = data;
  return {
    ...ENTITY,
    title: trackName,
    body: `<div class="split">
    ${entityRail(
      trackName,
      byline(artistUrl(artistName), artistName, 'secondary-text') + byline(albumUrl(artistName, albumName), albumName, 'meta-text'),
      summary,
      [{ label: 'Length', value: trackMs === null ? '—' : formatClock(trackMs) }],
      prefs,
    )}
    <div class="content">
      <section class="section" aria-label="Plays over time" data-swap="rug">${playRug(plays, prefs, now)}</section>
      <section class="section" aria-labelledby="plays-heading">
        <h2 id="plays-heading" class="section-title">Plays</h2>
        <div data-swap="log">${playLog(plays.slice(0, limit), prefs)}${plays.length > limit ? showMore(limit + NEXT_PAGE, 'log') : ''}</div>
      </section>
    </div>
  </div>`,
  };
}

function rankedSection(id: string, title: string, html: string): string {
  return `<section class="section" aria-labelledby="${id}-heading"><h2 id="${id}-heading" class="section-title">${title}</h2><div data-swap="${id}">${html}</div></section>`;
}

export function artistPage({ db, prefs }: ListeningContext, name: string): Page | null {
  const data = artistData(db, name);
  if (!data) return null;
  const { summary, topSong, topAlbum, songs, albums } = data;
  return {
    ...ENTITY,
    title: name,
    body: `<div class="split">
    ${entityRail(name, `<div class="meta-text">Counts plays where ${escapeHtml(name)} is the main artist</div>`, summary, firstAndLast(summary, prefs), prefs)}
    <div class="content">
      <div class="top-tiles" data-swap="tiles">
        ${topSong ? topTile('Top song', trackUrl(topSong.key), topSong, prefs) : ''}
        ${topAlbum ? topTile('Top album', albumUrl(name, topAlbum.albumName), topAlbum, prefs) : ''}
      </div>
      ${rankedSection('songs', 'Songs', rankedList(songs.map((s) => ({ ...s, secondary: s.albumName })), 'tracks', prefs))}
      ${rankedSection('albums', 'Albums', rankedList(albums, 'albums', prefs))}
    </div>
  </div>`,
  };
}

export function albumPage({ db, prefs }: ListeningContext, artist: string, album: string): Page | null {
  const data = albumData(db, artist, album);
  if (!data) return null;
  const { summary, topSong, songs } = data;
  return {
    ...ENTITY,
    title: album,
    body: `<div class="split">
    ${entityRail(album, byline(artistUrl(artist), artist, 'secondary-text'), summary, firstAndLast(summary, prefs), prefs)}
    <div class="content">
      <div data-swap="tiles">${topSong ? topTile('Top song', trackUrl(topSong.key), topSong, prefs) : ''}</div>
      ${rankedSection('songs', 'Songs', rankedList(songs, 'tracks', prefs))}
    </div>
  </div>`,
  };
}
