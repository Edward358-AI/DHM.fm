# DHM.fm plan (2026-12-20)

DHM = **days, hours, minutes**. A self-hosted Spotify listening tracker: each person runs their own copy on their own server.

## Why

Hosted trackers can drift from Spotify's real numbers between imports (stats.fm undercounted one user by about 9% after six months without a re-import). DHM.fm aims for listening time you can trust without re-importing, with Spotify's own data export as the yardstick.

## Public skeleton

- The repo is public and holds no personal data: no tokens, server names, tailnet names, IPs or listening data.
- Everything personal comes from `.env` (copied from `.env.example`) and the SQLite file, both ignored by git. `local/` is ignored too, for private notes.
- It only works once someone creates their own Spotify app and fills in `.env`. The README walks through that setup.

## Phase 1 goals

- Track my Spotify listening 24/7, as close to Spotify's export as the API allows.
- Import my Spotify Extended Streaming History once. Re-importing the same file must change nothing.
- Basic pages:
  - **Home:** total listening time, now playing, recent plays, top tracks/artists/albums for a time range.
  - **Track:** my minutes and plays for it, first and last played.
  - **Artist:** my minutes and plays, top song, top album.
  - **Album:** my minutes and plays, top song.
- Show time as days/hours/minutes, e.g. `2d 4h 13m`.
- Measure accuracy: compare what DHM.fm tracked with each new Spotify export.

## Non-goals (phase 1)

- Other users, sign-up, leaderboards, friends, social anything.
- Album art, artist images, genres and other metadata (later).
- Podcasts and audiobooks (music only for now).
- A copy of stats.fm's design, name or code. Same kind of features, own look.

## Anti-goals

- Numbers that silently drift. Every count says where it came from (live, backstop or import).
- Getting my Spotify developer account locked by hammering the API.

## Constraints (checked 2026-12-20)

- Spotify's small-app tier is now the **Personal tier**: up to 5 users; Premium needed. New developer terms apply from **2027-01-07**, so read them before launch.
- Endpoints we need are still available: currently playing, playback state, recently played (max 50, no podcast episodes), get track/artist/album (one at a time; batch lookups were removed in Feb 2026).
- **Rate limits are not published.** Spotify only says it's a rolling 30-second window, plus a separate per-developer-account quota.
  - Community reports: about 180 requests/minute without errors; one developer polling every second got a 429 about every 30 seconds with a 12-15 second wait. Anecdotes, not official.
  - 429 with `"reason": "QUOTA_EXCEEDED"` = quota hit: stop that endpoint and wait the full `Retry-After`, no auto-retry. 429 without a reason = rate limit: wait `Retry-After`, retry a few times.
- Home server is on 24/7.

## How tracking works (approaches)

| Approach | Accuracy | Notes |
|---|---|---|
| **A. Poll "currently playing" every ~5 s, plus "recently played" every ~5 min as a backstop** (pick) | Real seconds listened, sees skips, pauses and seeks | ~6 requests per 30 s while playing, well under reported limits |
| B. Poll "recently played" only | No listening durations, misses plays if over 50 between polls | Simplest; likely why other trackers estimate minutes |
| C. Run our own Spotify client on the server to watch playback | Only sees that one device | Fragile and likely against Spotify's terms |

**Picked A** because duration is the whole point of DHM.

### Live tracker rules (my calls, to verify by experiment)

- Poll every 5 s while something plays; slow to every 30 s after 5 minutes of nothing playing.
- A **play** is continuous time on one track. It ends when the track changes, or when the same track plays to its end and starts over (repeat-one). A song sent back to its start partway stays one play, as in Spotify's exports.
- Listened time = wall-clock time between polls while `is_playing` is true and the track hasn't changed. Pauses don't count. Seeking doesn't add or remove time; we count time actually spent playing.
- Backstop: every 5 min, read "recently played". Any play there with no matching live play (same track, end time within ~60 s) is stored with source `backstop` and duration marked as estimated (full track length, or capped to the gap since the previous play's end if there wasn't time to play it all). It is skipped if the tracker was checking the whole time and never saw that song.
- Every 429 is logged (time, endpoint, reason, Retry-After). Over a few weeks that log shows the real limits without testing them on purpose.

### What counts as a "stream"

- Minutes count every millisecond played.
- A **stream** is a play of 30 seconds or more (Spotify's usual threshold). Shorter plays still add minutes.

## Import

- Input: Spotify **Extended streaming history** (`Streaming_History_Audio_*.json`, or the zip). Reject the "Account data" package with a clear message.
- Fields used: `ts`, `ms_played`, `spotify_track_uri`, track/artist/album names, `reason_start`, `reason_end`, `skipped`, `shuffle`, `offline`, `platform`.
- Unique key: track ID + `ts` + `ms_played`, so importing the same file twice adds nothing. Spotify writes these the same way in every export.
- The export is the truth: for the time range an import covers, live and backstop plays in that range are replaced by the export's plays.
- Each import is kept as a record (file, date, plays added, range covered).
- **Speed:** importing makes no Spotify requests at all, because the export already contains song, artist and album names. Even 129,000 plays should load in seconds to a minute, all inside SQLite in one transaction.

## Data (phase 1)

- One `plays` table: track ID, track/artist/album names, start, end, ms played, source (`live`, `backstop`, `import`), flags (skipped, offline, estimated).
- The export only has the **primary artist's name** (no artist IDs). Phase 1 groups by primary artist name, and albums by album name + artist name. This is wanted for now: Spotify sometimes has two artist profiles for the same person, and grouping by name merges them. Two different artists with the same name would also merge; acceptable for phase 1.
- Cheap path to artist IDs later, without changing anything now:
  - Save artist IDs on every live play (Spotify's "now playing" response already includes them, so no extra requests).
  - For imported plays, an optional background job looks up each **distinct song** once (one request per song, not per play; cached forever; songs already seen live are skipped). 129,000 plays is usually far fewer distinct songs.
  - Pace: start at 1 request/second, speed up while Spotify accepts it, back off on the first 429 and stay just under. If the community figure of ~3/second holds, 10,000 songs takes about an hour. Unverified; the job's log shows the real speed.
  - How to handle split or duplicate artist profiles gets decided later.
- A `rate_limit_log` table and an `imports` table.

## Accuracy check and experiments

- After each new export import, show a report: tracked vs export minutes per day for the overlap, and the total % difference.
- Experiment sessions, written down with times, then compared with the next export:
  seek forward/back; switch songs mid-song; pause for a long time; repeat-one; skip in the first seconds;
  crossfade; listen offline on the phone; private session; switch devices mid-song.

## UI

Planned in a separate chat (including studying stats.fm's logged-in pages). This plan covers tracking, import and the numbers each page shows.

## Server and access

- **Server:** any always-on Linux machine with Docker. Light: one small Node process and a SQLite file.
- **Runs as:** one Docker container (Docker Compose), restarted automatically; SQLite file on a mounted volume so it survives updates.
- **Access:** recommended setup is Tailscale only, never the public internet. `tailscale serve` gives HTTPS on the server's `*.ts.net` name; DHM.fm can take its own HTTPS port (e.g. 8443) if 443 is used by something else.
- **iPhone PWA:** web app manifest + service worker so it can be added to the home screen. Needs HTTPS, which Tailscale provides.
- **Spotify login:** redirect URI is the DHM.fm HTTPS address, set in `.env` and in the Spotify app dashboard.
- **Stack:** TypeScript, one Node process for tracker + web pages, SQLite.
- **Users:** one person per install (the owner).

## Build order

0. **Setup:** project skeleton, `.env.example`, README setup guide, Dockerfile + Compose file; then on my server: Spotify Personal-tier app, `.env`, container, `tailscale serve`, one-time Spotify login.
1. **Tracker:** poller, play detection, storage, 429 handling and log. Tests replay recorded poll sequences (seek, skip, repeat, pause).
2. **Importer:** zip/JSON upload, unique key, range replacement, import records. Tests: same file twice adds nothing.
3. **Pages:** home, track, artist, album (layout from the UI chat), installable as a PWA.
4. **Accuracy report** and the experiment checklist.

**Later:** artwork and metadata, genres, podcasts, artist IDs and duplicate-artist rules, more users.
