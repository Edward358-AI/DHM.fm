# DHM.fm design (2026-12-21)

How DHM.fm looks, moves and reads. It covers every page in [PLAN.md](PLAN.md) phase 1 and nothing outside it. Build step 3 (pages) and step 4 (accuracy report) follow this file.

All sample data below is made up. Nothing here is anyone's real listening.

## Direction

- **Product:** a private meter for one person's Spotify listening, counted to the minute, with every number traceable to where it came from.
- **Character:** exact, nocturnal, a little mechanical.
- **World:** a tape machine's counter and a VU meter in a studio at night. Instruments you trust because they only ever count what actually passed through them.
- **Moments:** the **counter** (rolling digit drums that show `d h m`) on Home and the entity pages, and the **drift meter** (a needle gauge) on the Accuracy page. These are the only two places with material, light and rich color.
- **Signature:** the **source strip**, a thin segmented bar under every total showing how much came from Import, Live and Estimated. It answers the anti-goal in PLAN.md: no number without its origin.

Test for every screen: swap the name for another tracker's. If the screen still fits, it isn't done. A counter labelled `d h m` and a source strip only fit DHM.

## What we learned from stats.fm, and where we go our own way

Studied a logged-in stats.fm profile, a track, an artist and an album page, plus the public home page (2026-12-20).

| stats.fm does | DHM.fm does instead | Why |
|---|---|---|
| Marketing home: "Your music, your stats, your story" over phone mockups | No landing page. The app opens on your numbers, or on the one setup step it still needs | One owner, already sold. Splash copy is noise |
| Grid of six equal stat tiles (streams, minutes, hours, different tracks…) | One counter in days, hours and minutes, with streams as a caption | The product is named after this number. It gets one strong form, not six weak ones |
| Horizontal carousels of artwork tiles for top tracks, artists, albums | Ranked rows with a thin bar showing each one's share of #1 | Phase 1 has no artwork. Rows also read better on a phone and show the actual time |
| Relative times ("a few seconds ago", "an hour ago") | Clock times grouped under day headings (`14:02` under `Today`) | Exactness is the brand. "An hour ago" hides 40 plays |
| Centered single column at ~940px | Desktop: a sticky meter rail on the left, lists on the right. Mobile: one column, meter first, bottom tabs | Different shape, and the total stays in view while you scroll lists |
| Radial "listening clocks", audio-feature radar, popularity, genres, global and friends' top listeners | None of it | Out of scope for phase 1 (no social, no metadata) |
| Spotify-green on near-black, bold geometric sans | Ink neutrals, VU amber used sparingly, a DIN-style condensed sans | Ours, not theirs, and not the default dark-plus-green look |
| "listened for 4:26" on each stream | Kept, and extended: `3:42 of 4:31`, plus `≈` when the time is estimated | This is the one place stats.fm already shows the truth. We show more of it |

Kept from stats.fm because they're the job, not the look: ranged top lists, recent plays grouped by date, per-song first and last played, minutes and counts on every entity page.

### Directions we rejected

- **Big number grid on near-black with a green accent.** That's stats.fm and the generic dark dashboard. Replaced with the drum counter, amber and condensed type.
- **Paper logbook (cream page, serif, rust accent).** Fits "ledger of plays" but it's the most common generated look right now, and it's wrong for late-night phone use.
- **Placeholder art tiles (initials in colored squares).** Fake imagery we'd throw away later. Phase 1 is honestly typographic; art slots in later without a layout change (see [Later](#later)).

## Principles

1. **The number is the hero.** Every page leads with a time figure in `d h m`, then explains it.
2. **Show the source.** Totals carry a source strip. Single plays say Live, Import or Estimated. Estimated time is marked `≈`.
3. **Exact over friendly.** Clock times, real durations, tabular figures, no rounding to "about".
4. **Quiet chrome, two rich moments.** Navigation, lists and buttons stay in the ink ramp. Color and material live in the counter and the drift meter.
5. **Motion only answers something.** Digits roll because a value changed. One orchestrated moment per screen load, at most.
6. **Phone first.** Designed at 375px wide, holds at 320px, scales up to a two-pane console.

## Tokens

Plain CSS custom properties on `:root`. No framework required.

### Color

Theme follows the system (`prefers-color-scheme`), with an override in Data → Display. Both themes are first class.

**Dark (ink)**

| Token | Hex | Use |
|---|---|---|
| `--ink-0` | `#090B10` | Deepest: tab bar |
| `--ink-1` | `#0F1218` | Page |
| `--ink-2` | `#151922` | Cards, now playing |
| `--ink-3` | `#1E2330` | Raised: hover row, input, segment thumb |
| `--line` | `rgb(236 239 245 / 0.08)` | Hairlines and borders |
| `--text-1` | `#ECEFF5` | Primary text, figures |
| `--text-2` | `#A6ADBB` | Secondary text: artists, captions |
| `--text-3` | `#7C8496` | Muted: ranks, clock times, meta. ~5:1 on `--ink-1` |
| `--amber` | `#F2A53A` | Accent: live, current, selection, focus, data marks |

**Light**

| Token | Hex | Use |
|---|---|---|
| `--ink-0` | `#E4E7EC` | Tab bar, wells |
| `--ink-1` | `#F4F5F7` | Page |
| `--ink-2` | `#FFFFFF` | Cards |
| `--ink-3` | `#EBEDF1` | Raised |
| `--line` | `rgb(17 20 28 / 0.08)` | Hairlines |
| `--text-1` | `#12151C` | Primary |
| `--text-2` | `#4A5160` | Secondary |
| `--text-3` | `#646B7A` | Muted, ~4.9:1 on `--ink-1` |
| `--amber` | `#C27A12` | Data marks, dots, thumbs. Darker than dark mode's amber so marks keep 3:1 on the light page |
| `--amber-ink` | `#9A5A05` | Amber as text or focus ring, ~5:1 on `--ink-1` |

**Materials (same in both themes, they're physical objects)**

| Token | Value | Use |
|---|---|---|
| `--housing` | `#090B10` | Counter housing. Stays dark on the light theme: a black instrument on a pale desk |
| `--drum-face` | `#F1E9D8` | Counter digits |
| `--drum-unlit` | `#F1E9D8` at 28% | Leading zeros on the counter |
| `--drum-body` | `linear-gradient(#1B1F28, #0D0F14 50%, #1B1F28)` | Drum cylinder shading, one hue only |
| `--meter-face` | `linear-gradient(#F3DFA6, #E8C778)` | Drift meter face, backlit |
| `--meter-ink` | `#231A08` | Meter scale and needle |
| `--meter-red` | `#B8432C` | Meter "out of tolerance" zone |

**Semantic** (toned to sit in the ramp): positive `#4CC38A` dark / `#16A34A` light, negative `#E5484D` dark / `#DC2626` light. Used only on the Accuracy page and in error banners.

**Rules**

- Amber covers a few percent of any screen: the live dot, the current day's bar, the selected segment, the live part of the source strip, focus rings. Never a page or card background.
- Buttons are not amber. Primary button = `--text-1` fill with `--ink-1` text.
- No hue-to-hue gradients, glows or colored shadows anywhere. Tone shifts within one hue are allowed inside the two moments only.
- Dark depth = surface steps + hairline. Light depth = `0 1px 2px rgb(17 20 28 / 0.05)` on cards, nothing heavier.

### Type

One family in two widths, chosen for instrument labeling (it descends from the DIN tradition of road signs and dials).

| Role | Face | Weights |
|---|---|---|
| Interface, lists, body | **Barlow** | 400, 500 |
| Counter digits, page titles, section titles, big figures | **Barlow Semi Condensed** | 500 (600 only for the counter on very small screens) |

- Self-host both as woff2 (OFL license). No Google Fonts request: the app lives on a tailnet and should work offline as a PWA.
- Turn on `font-variant-numeric: tabular-nums` for every figure, time and rank. Check Barlow's `tnum` renders in the build; if it doesn't, swap in IBM Plex Sans Condensed for figures only.
- **CJK fallback is required, not optional.** Track, artist and album names are often Chinese, Japanese or Korean. Stack:
  `"Barlow", "PingFang TC", "PingFang SC", "Hiragino Sans", "Noto Sans CJK TC", "Noto Sans CJK SC", "Microsoft JhengHei", "Microsoft YaHei", system-ui, sans-serif`.
  CJK is never self-hosted (too large); the system font draws it.
- CJK names get `letter-spacing: 0` always, and line-height +0.1 over the Latin value. Names never drop below 14px.

**Scale** (px, size/line-height)

| Use | Mobile | Desktop | Face, weight |
|---|---|---|---|
| Meta: ranks, clock times, counts | 13/18 | 13/18 | Barlow 400, `--text-3` |
| Secondary: artists, captions | 14/20 | 14/20 | Barlow 400, `--text-2` |
| Body, list names | 16/22 | 15/22 | Barlow 500 for names, 400 for body |
| Section title | 20/26 | 22/28 | Semi Condensed 500 |
| Page title (track, artist, album) | 30/34 | 40/44 | Semi Condensed 500, −0.01em Latin only |
| Big figure (drift %, small counters) | 40/44 | 48/52 | Semi Condensed 500 |
| Counter digits | 52 (44 below 360px wide) | 64 | Semi Condensed 500 |

- Sentence case everywhere. No uppercase tracked labels, no italic, no weight above 600.
- Line length ≤ 70 characters for any paragraph (Accuracy explanations, empty states).
- Hierarchy comes from size and color, not weight.

### Spacing

4px grid. Scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.

| Where | Value |
|---|---|
| Page padding | 16 mobile, 24 tablet, 32 desktop |
| Between sections | 40 mobile, 56 desktop |
| Section title to its content | 12 |
| List row height | 56 (two lines) on mobile, 52 desktop; one-line rows 44 |
| Gap between rows | 0, rows separated by hairline |
| Card padding | 16 mobile, 20 desktop |
| Inside controls | 8–12 |
| Top bar | 48 + safe area |
| Bottom tab bar | 56 + safe area |

### Radius

Nested: inner = outer − padding, never under 4.

| Element | Radius |
|---|---|
| Counter housing | 14 (padding 8, so drums are 6) |
| Cards, now playing, drop zone | 16 |
| Segmented control | 10 (padding 2, thumb 8) |
| Buttons, inputs | 10 |
| Bars in charts | 2 |
| Small tags | 6 |

### Icons

lucide, 18px, stroke 1.5, color `--text-3` (or `--text-2` when next to primary text). Icon box fixed at 20px wide so labels align. Icons only in: tab bar, the live/paused state, the drop zone, external links. No icons on list rows or section titles.

### Motion tokens

- Easing for everything: `cubic-bezier(0.22, 1, 0.36, 1)`.
- 140ms hover and press, 200ms menus and segment thumbs, 320ms content swaps, 720ms counter roll, 900ms needle settle.
- Animate only `transform` and `opacity` (plus color/background on hover).
- `prefers-reduced-motion: reduce`: every roll, slide and settle becomes a 120ms crossfade or an instant change.

## Layout and navigation

### Breakpoints

| Name | Width | Shell |
|---|---|---|
| Phone | < 600 | One column, top bar, bottom tabs |
| Tablet | 600–1023 | One column, max 720 centered, top bar with links, no bottom tabs |
| Desktop | ≥ 1024 | Top bar with links; Home and entity pages split into rail (400) + content (fluid, max 760), gap 48, whole layout max 1240 |

### Destinations

Three, because phase 1 has three jobs:

| Tab | What's there |
|---|---|
| **Listening** | Home. Track, artist and album pages open from here |
| **Accuracy** | Drift meter, per-day comparison, experiments |
| **Data** | Import, tracker status, Spotify connection, rate-limit log, display settings |

Phone: bottom tab bar with icon + label (`audio-lines`, `gauge`, `database`). Tablet and desktop: text links in the top bar. The current destination gets `--text-1` and a 2px amber underline; others `--text-2`.

Top bar holds the wordmark `DHM.fm` (Semi Condensed 500, 18px, `--text-1`) and the tracker state on the right: an amber dot + `Live` when counting, `--text-3` text `Idle` when nothing plays, `Paused by Spotify` when rate limited. Tapping it opens Data → Tracker.

No search in phase 1 (not in the plan). Every entity is reachable from top lists (up to 50 per range, All time included), recent plays, and links between entity pages.

### URLs

- `/` Home, `?range=today|7d|30d|12m|all|custom` (with `&from=YYYY-MM-DD&to=YYYY-MM-DD` when `custom`). The last pick is remembered in a cookie, so the server draws the right range on the first load
- `/track/:spotifyTrackId`
- `/artist/:name` (URL-encoded primary artist name, matching the plan's name grouping)
- `/album/:artist/:album`
- `/accuracy`, `/data`

## Components

### Counter (moment 1)

A recessed housing of digit drums reading `days`, `hours`, `minutes`.

```
 ┌──────────────────────────────────────┐
 │ ┌──┬──┬──┐     ┌──┬──┐     ┌──┬──┐    │   housing: --housing, radius 14,
 │ │0 │0 │6 │ d   │0 │4 │ h   │1 │3 │ m  │   inset shadow, padding 8
 │ └──┴──┴──┘     └──┴──┘     └──┴──┘    │   drums: --drum-body, radius 6
 └──────────────────────────────────────┘
   Last 30 days                              caption: --text-2
   2,431 streams, 64 short plays             meta: --text-3
```

- Days use at least 3 drums (a 4th appears past 999). Hours and minutes always 2. Leading zeros use `--drum-unlit`, like an odometer's unlit wheels, so the layout never shifts between ranges.
- **Unit views:** a quiet 3-option control beside the counter caption (and in Data → Display) switches totals across the app between `d h m` (default: 3+ day drums, 2 hour, 2 minute), `h m` (4+ hour drums, 2 minute), and `m` (6+ minute drums with a thousands gap), persisted across pages.
- Unit letters `d`, `h`, `m` sit at the digit baseline, Barlow 500, 16px, `--text-3`.
- Each drum: a vertical strip of 0–9 inside an `overflow: hidden` window, moved with `translateY`. A top and bottom fade inside the window (same hue, darker) sells the cylinder.
- Sizes: full (64px digits) on Home; compact (36px digits, no caption) on track, artist and album pages.
- Screen readers get a hidden text version (`6 days, 4 hours, 13 minutes in the last 30 days`); the drums are `aria-hidden`.
- Width check: 7 drums + units + gaps fit 343px (375 phone minus padding). Below 360px wide, digits drop to 44px.

### Source strip (signature)

Directly under every counter.

```
 ████████████████████████████████████████▓▓░
 Import 0m   Live 6d 3h 58m   Estimated ≈15m
```

- 4px tall, full counter width, radius 2, segments proportional to time.
- Import: `--text-3`. Live: `--amber`. Estimated: amber diagonal hatch (`repeating-linear-gradient`, 45°, 2px stripes) so it reads as "not solid".
- Legend below in 13px: label in `--text-3`, value in `--text-2`, items separated by 16px space, wrapping on narrow screens. Segments with zero time stay in the legend (`Import 0m`) so the vocabulary is always visible. Values are allocated to whole minutes by largest remainder so the three numbers always add up to the counter.
- Tapping the strip opens a short sheet explaining the three sources in one sentence each (see [Copy](#copy)).

### Range switch

Segmented control: `Today`, `7 days`, `30 days`, `12 months`, `All time`, `Custom`. Every range starts at local midnight and ends now: `7 days` and `30 days` count today as a day, `12 months` is this month and the 11 before it. That way each day bar holds exactly the time its label says. `Custom` runs from the start of the first date through the end of the last, both local.

- Track `--ink-3`, thumb `--ink-1` with hairline (dark) or white with the small light shadow (light). Selected label `--text-1`, others `--text-2`.
- The thumb slides and resizes to the new segment (200ms). Labels never move.
- Sticky under the top bar on tablet (`≥ 600px` inside flow); on phone (`< 600px`), `Time range` and `Units` become native `<select>` dropdowns in a single compact row so controls stay compact and accessible.
- Selecting `Custom` opens an inline `From` / `To` date row directly below the switch.

### Day bars

A small bar chart under the source strip: the counter's total, split over time.

| Range | Bars |
|---|---|
| Today | 24 hours |
| 7 days | 7 days |
| 30 days | 30 days |
| 12 months | 12 months |
| All time | one per year |
| Custom | 24 hours (1 day), daily (≤ 90 days), or monthly (> 90 days) |

- Height 60 on phone, 48 on tablet/desktop; gap 2, radius 2. Bars `--text-3`; the current hour/day/month in `--amber`. No axis labels except first and last under the ends (`Nov 21`, `Today`) in 13px `--text-3`.
- **Inspect & scrub:** Hovering on desktop previews each bar and clears on leave. Tapping a bar or scrubbing horizontally on touch pins the selection (dimming unselected bars, locking the counter and label above the chart, and revealing compact `‹` / `›` / `×` controls so narrow bars can be stepped one by one with a thumb). Tap outside, press `×`, or press `Escape` to clear and roll back to the range total. Horizontal drag starts scrubbing without triggering text callouts (`touch-action: pan-y; user-select: none`); keyboard arrows step bar by bar when focused.

### Now playing

```
 ┌───────────────────────────────────────┐
 │ ● Playing                              │  state: 13px, amber dot when counted
 │ Lantern Hours                          │  17/22 Barlow 500, 2-line clamp
 │ Mira Okafor                            │  14 --text-2, link
 │ Glass Harbor                           │  14 --text-3, link
 │ ━━━━━━━━━━━━━━━━━━━━━━──────────────── │  2px; amber fill on --text-1 at 10%
 │ 2:14                            4:31   │  13 tabular --text-3
 │ Counted 1:58 of this play              │  13 --text-3
 └───────────────────────────────────────┘
```

- `Counted` is the time DHM actually added. It differs from the position after a seek, which is the whole point of live tracking; showing both earns trust.
- The progress fill moves smoothly between 5-second polls (client interpolation from the last poll), then corrects on the next one. No visible jump unless the user seeked.
- States: `Playing`, `Paused at 2:14`, `Nothing playing. Last play ended at 14:02`, `Waiting for Spotify until 14:06` (rate limit), `Tracker stopped at 13:10. Check the server` (no heartbeat).
- Phone: artist and album sit on one line (`Mira Okafor · Glass Harbor`) inside the card. On `Top` and `Recent` tabs (or once the card scrolls out of view on `Overview`), a floating mini-bar (`12px` inset above the bottom tab bar, hairline border, live position clock, and flush `2px` bottom progress line) keeps the playing track visible. Tap jumps to `Overview` and scrolls to the card.
- No playback controls. DHM reads Spotify, it doesn't drive it.

### Ranked list (top tracks, artists, albums)

Tabs `Tracks`, `Artists`, `Albums` (same segmented style as the range switch on tablet/desktop; native `<select>` dropdown on phone, left/right aligned under `Top`).

```
  1  Lantern Hours                          6h 12m
     Mira Okafor                       104 streams
     ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  2  很久很久以後的某一天 (電影原聲帶版)         5h 40m
     林予安                             91 streams
     ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

- Grid: rank 28px (right aligned, tabular, `--text-3`), name block (flex), values 96px (right aligned). Name block: name in `--text-1` 500, second line `--text-2` (artist for tracks and albums; top song for artists).
- Thin bar under the name block: 2px, `--text-1` at 16%, width = this row's time ÷ #1's time. Neutral for every row; ranks and bars already carry the order.
- Sorted by time listened (DHM's whole point). Streams shown second.
- Long names wrap to 2 lines then ellipsis (`-webkit-line-clamp: 2`), never mid-character truncation by count, which breaks CJK.
- Shows 10. `Show 50` expands in place; `Show 10` collapses.
- Whole row is the link. Hover/press: background `--ink-3`, 140ms.
- A value with estimated time inside prints `≈6h 12m`.

### Recent plays

Grouped under day headings: `Today`, `Yesterday`, then `Thursday, Dec 17`, with each day's total listening time on the right (`1h 42m`, formatted in `Recent`'s selected unit). Headings are sticky within the list on phone (13px, `--text-2`, on `--ink-1`).

```
 Today                                       1h 42m
 14:02  Lantern Hours                       3:42
        Mira Okafor                     of 4:31
 13:58  夜航                                  0:12
        陳嘉禾                       short, skipped
 13:41  Glass Harbor                       ≈4:05
        The Quiet Northern            estimated
```

- Clock time column 48px, tabular, `--text-3`. Times are the play's start, in the owner's locale (24h or 12h).
- Right column: listened time, and under it `of 4:31` (track length) for live and import plays.
- Short plays (under 30 s): title in `--text-2` instead of `--text-1`, right meta `short` (plus `skipped` if flagged). They still add minutes, so they stay in the list.
- Estimated (backstop) plays: `≈` before the time and `estimated` under it.
- 20 rows, then `Show more` loads the next 50.

### Play rug (track page)

One line showing every play of a song across time. Covers "first and last played" and how often, in 32px of height.

```
 ▏  ▏▏ ▏    ▏▏▏▏▏▏ ▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏▏     ▏ ▏▏▏▏▏
 Mar 3, 2021                              Dec 20, 2026
 First played                              Last played
```

- One 1×16px tick per play from first play to today, `--text-2` at 35%, so dense periods darken on their own. Estimated plays are drawn at 15%.
- Tap or hover a tick: nearest play's date, time and listened duration.

### Play log (track page)

Every play of this song, newest first, 50 per page.

| Desktop columns | Date, Time, Listened, Source, Flags |
|---|---|
| Phone | Two lines: `Dec 20, 2026   14:02` / `3:42 of 4:31   Live`, flags appended (`skipped`, `offline`, `shuffle`) |

Source is a word, never a color code: `Live`, `Import`, `Estimated`.

### Drift meter (moment 2, Accuracy page)

A backlit VU-style gauge showing how far DHM's total is from Spotify's export over the latest overlap.

```
        ┌─────────────────────────────────────┐
        │  −10   −5   −2   0   +2   +5   +10  │   face: --meter-face
        │   ▒▒▒▒▒            ╱           ▒▒▒▒▒ │   red zones beyond ±5%
        │                   ╱                 │   needle: --meter-ink
        │                  ●                  │
        └─────────────────────────────────────┘
                      −0.8%                        48px figure
   DHM tracked 412h 10m. Spotify's export has 415h 31m.
   Nov 2 to Dec 14, 2026. Negative means DHM counted less.
```

- 90° arc, linear scale −10% to +10%, ticks at 0, ±1, ±2, ±5, ±10. A band within ±1% drawn as `--meter-ink` at 10%: the target zone. Beyond ±5% in `--meter-red`.
- Values past ±10% pin the needle at the stop and the figure tells the real number.
- Face has a soft inner shadow at the rim and a slightly brighter center, like a bulb behind paper. Same hue throughout.
- The figure under the meter uses `--text-1`, not the meter colors. It's the number; the meter is the feeling.

### Comparison chart (Accuracy page)

Per day over the overlap: what Spotify exported vs what DHM tracked.

- Each day is one borderless bar reaching `max(export, tracked)`:
  - **Matched** (`min(export, tracked)`): solid muted neutral (`--text-3` at 35%).
  - **Undercount** (`tracked < export`): diagonal hatch in `--neg` from `tracked` up to `export` (time in Spotify's export that DHM missed).
  - **Overcount** (`tracked > export`): solid `--amber` from `export` up to `tracked` (extra time DHM counted).
- Days off by more than 10% get a small `--text-2` dot above the bar. A quiet 13px legend (`Matched`, `Undercount`, `Overcount`) sits under the date labels.
- Height 240 desktop, 180 phone. Over 90 days, aggregate to weeks so bars stay ≥ 4px wide, under the heading `By week`. No horizontal scrolling.
- Tap-to-pin, horizontal scrub, and `‹` / `›` / `×` stepper work the same as day bars; label shows `Dec 3   Export 3h 12m   Tracked 3h 05m   −3.6%`.
- Y-axis: 3 gridlines in `--line`, labels in hours, 13px `--text-3`.

### Drop zone (import)

```
 ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
   [upload icon]
   Drop your Spotify export here
   The .zip, or Streaming_History_Audio_*.json files
   [ Choose files ]
 └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

- 1.5px dashed `--line` at double opacity, radius 16, `--ink-2`. On drag-over: border `--amber`, background `--ink-3`.
- The whole zone is a button for tap and keyboard; drag-and-drop is extra.

### Buttons

| Kind | Look |
|---|---|
| Primary | `--text-1` fill, `--ink-1` text, 44 tall, radius 10, padding 0 20 |
| Secondary | `--ink-3` fill, hairline, `--text-1` text |
| Quiet | Text only, `--text-2`, underline on hover |
| Danger (confirm replace in import) | Secondary style with negative-color text |

Press: `scale(0.98)` for 100ms. Labels say exactly what happens: `Import 18,204 plays`, not `Submit`.

### Banners

Full-width strip under the top bar, `--ink-2` with hairline, icon + one sentence + optional action. Used only for system states: offline, rate limited, quota hit, Spotify disconnected. Never for tips or announcements.

### Focus and hover

- Focus ring: 2px `--amber` (dark) or `--amber-ink` (light), offset 2px, on every interactive element, keyboard only (`:focus-visible`).
- Hover never reveals information that touch can't reach. Every hover tooltip also opens on tap.

## Pages

### First run: Connect Spotify

The only screen before data exists. No splash, no tagline.

```
 DHM.fm

 Connect Spotify to start counting
 DHM.fm reads what you play through your own Spotify app.
 Your listening data stays on this server.

 [ Connect Spotify ]

 Redirect URI in use: https://your-server.ts.net:8443/callback
```

The redirect URI line is there because setup mistakes show up exactly here. It comes from `.env`.

### Home (Listening)

Plan: total listening time, now playing, recent plays, top tracks/artists/albums for a time range.

**Phone**

```
┌─────────────────────────────┐
│ DHM.fm               ● Live │  top bar
│ Overview   Top      Recent  │  sticky dashboard tabs
├─────────────────────────────┤
│ [ Last 30 days ▾ ] [d h m ▾]│  dropdown selectors
│ ┌─────────────────────────┐ │
│ │ 006 d   04 h   13 m     │ │  full-width counter
│ └─────────────────────────┘ │
│ Last 30 days                │
│ 2,431 streams, 64 short     │
│ ██████████████████████▓▓░   │  source strip
│ ▂▃▅▂▇▆▃▁▂▅▃▁▂▆▇▅▃▂▁▃▅▆▄▃▂█ │  day bars
│ ┌─────────────────────────┐ │
│ │ ● Playing               │ │  now playing
│ │ Lantern Hours           │ │
│ │ Mira Okafor · Glass H…  │ │
│ │ ━━━━━━━━━━──────── 2:14 │ │
│ └─────────────────────────┘ │
├─────────────────────────────┤
│ ┌ ● Lantern Hours · 2:14 ─┐ │  floating bar (on Top/Recent
│ └─────────────────────────┘ │  or when card scrolled off)
│ Listening  Accuracy   Data  │  tab bar
└─────────────────────────────┘
```

Switching to `Top` or `Recent` shows that list immediately at the top without scrolling past the counter. `Overview` (default `30d`) and `Top` (default `30d`) each have independent `Time range` and `Units` dropdowns at the top of their tab; `Recent` always shows the chronological play stream with a `Units` dropdown beside its heading.

**Desktop**

```
┌──────────────────────────────────────────────────────────────────────┐
│ DHM.fm          Listening  Accuracy  Data                    ● Live │
├──────────────────────────────────────────────────────────────────────┤
│ ┌ rail 400, sticky ──────────┐   ┌ content ───────────────────────┐ │
│ │ [Today|7 days|30 days|..]  │   │ Top  Last 30d▾ d h m▾  [Tracks|…]│ │
│ │                            │   │  1 Lantern Hours        6h 12m │ │
│ │ ┌──┬──┬──┐ ┌──┬──┐ ┌──┬──┐ │   │    Mira Okafor     104 streams │ │
│ │ │0 │0 │6 │d│0 │4 │h│1 │3 │m│   │    ━━━━━━━━━━━━━━━━━━━━━━━━━━  │ │
│ │ └──┴──┴──┘ └──┴──┘ └──┴──┘ │   │  2 …                           │ │
│ │ Last 30 days   d h m h m m │   │                                │ │
│ │ 2,431 streams, 64 short    │   │ Recent plays  d h m▾           │ │
│ │ ████████████████████▓▓░    │   │ Today                   1h 42m │ │
│ │ Import  Live  Estimated    │   │ 14:02 Lantern Hours       3:42 │ │
│ │ ▂▃▅▂▇▆▃▁▂▅▃▁▂▆▇▅▃▂▁▃▅▆▄▃▂█ │   │       Mira Okafor      of 4:31 │ │
│ │                            │   │ 13:58 …                        │ │
│ │ ┌ now playing ───────────┐ │   │                                │ │
│ │ │ ● Playing              │ │   │                                │ │
│ │ │ Lantern Hours          │ │   │                                │ │
│ │ └────────────────────────┘ │   │                                │ │
│ └────────────────────────────┘   └────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

The rail stays put (`position: sticky; top: 64px`) while the content scrolls, so the total and the live state are always in view. `Overview` and `Top` keep independent `Time range` and `Units` controls (`Overview` keeps the hero segmented switch and inline unit toggle on the rail, while `Top` places quiet borderless inline dropdowns beside its section heading and opens an inline `From` / `To` row when `Custom…` is picked), while `Recent plays` keeps only a quiet `Units` dropdown beside its heading.

**Empty Home** (connected, nothing imported, nothing played yet): counter at all zeros, then:
`Counting since 14:02 today. Import your Spotify history to fill in the years before.` with `Import history` (secondary button, goes to Data → Import). Lists show one line each: `Nothing played in this range yet`.

### Track

Plan: my minutes and plays, first and last played.

```
 Phone                                     Desktop (rail + content)
 ┌──────────────────────────────┐         rail: title block, compact counter,
 │ ‹ Listening                  │         source strip, stats
 │ Lantern Hours                │         content: play rug, play log
 │ Mira Okafor                  │
 │ Glass Harbor                 │
 │ ┌──┬──┬──┐┌──┬──┐┌──┬──┐    │  compact counter (all-time for this song)
 │ │0 │0 │0 │d│1 │4 │h│0 │9 │m  │
 │ └──┴──┴──┘└──┴──┘└──┴──┘    │
 │ ███████████████▓░ source     │
 │                              │
 │ 231      12        4:31      │  Streams, Short plays, Length
 │ Streams  Short     Length    │
 │                              │
 │ ▏ ▏▏  ▏▏▏▏▏▏▏▏ ▏▏▏ ▏▏▏▏▏    │  play rug
 │ Mar 3, 2021     Dec 20, 2026 │
 │ First played     Last played │
 │                              │
 │ Plays                        │  play log
 │ Dec 20, 2026  14:02          │
 │ 3:42 of 4:31  Live           │
 └──────────────────────────────┘
```

- Title uses the page title size; artists and album are links on their own lines (`--text-2`, `--text-3`). Multiple artists join with commas; the primary artist links to its page.
- Counter here is all time for the song. Range switch doesn't apply on entity pages in phase 1 (keeps them simple; the plan asks for totals, first and last).
- Stats row: three figures in Semi Condensed 500 28px with 13px labels under them. Figures only, no icons or sparklines.
- Back link `‹ Listening` (or the page you came from) at top left on phone; the browser back works too.

### Artist

Plan: my minutes and plays, top song, top album.

- Header: name (page title), then the line `Counts plays where Mira Okafor is the main artist` in 13px `--text-3`. Honest about the phase 1 name grouping.
- Compact counter, source strip, stats row (`Streams`, `Short plays`, `First played`, `Last played`).
- **Top song** and **Top album**: two side-by-side tiles on desktop, stacked on phone. Each: label in `--text-3`, name in `--text-1` 17px, time in Semi Condensed 24px. These are the plan's two headline facts, so they get their own block rather than being row #1 of a list.
- Then `Songs` ranked list (all of them, time listened) and `Albums` ranked list.

### Album

Plan: my minutes and plays, top song.

- Header: album name, artist link.
- Compact counter, source strip, stats row (`Streams`, `Short plays`, `First played`, `Last played`).
- **Top song** tile (same as artist page).
- `Songs` ranked list: the songs from this album you've played, by time. Unplayed album tracks aren't shown in phase 1 (the export doesn't list them, and fetching them costs API calls).

### Accuracy

Plan: tracked vs export minutes per day for the overlap, total % difference, experiment sessions.

```
┌──────────────────────────────────────────────┐
│ Accuracy                                     │
│ Latest export: imported Dec 15, 2026         │
│                                              │
│          [ drift meter ]                     │
│              −0.8%                           │
│  DHM tracked 412h 10m. Spotify's export has  │
│  415h 31m. Nov 2 to Dec 14, 2026.            │
│                                              │
│ By day                                       │
│ [ comparison chart ]                         │
│                                              │
│ Biggest gaps                                 │
│ Dec 3   Export 3h 12m  Tracked 2h 41m −16.1% │
│ Nov 19  …                                    │
│                                              │
│ Experiments                                  │
│ Seek forward and back      Logged Dec 4      │
│   14:10–14:25   Tracked 15m  Export 15m  0%  │
│ Repeat one                 [ Start ]         │
│ Crossfade                  Waiting for export│
└──────────────────────────────────────────────┘
```

- The meter is the moment; the page loads with the needle settling (see Motion).
- `Biggest gaps`: the 5 days with the largest absolute minute difference, as rows. These are where experiments start.
- `Experiments`: the nine sessions from PLAN.md (seek, switch songs, long pause, repeat-one, early skip, crossfade, offline on phone, private session, switch devices). Each row: name, then either `Start` (records the start time; becomes `Stop`), `Waiting for export` (logged but not yet covered by an import), or the result: window, tracked, export, difference. Optional one-line note field per session.
- Positive/negative colors appear only on difference figures here.
- **Empty:** `Accuracy needs a Spotify export that overlaps days DHM tracked. Request your Extended streaming history from Spotify, then import it here.` Buttons: `Open Spotify privacy settings` (quiet, external) and `Import export` (secondary). `Experiments` still shows below: they have to be run before the export that measures them.

### Data

Sections in this order: Import, Tracker, Spotify, Rate limits, Display.

**Import**, a stepped flow (a real sequence, so steps may be numbered):

1. Drop zone.
2. Reading: `Reading Streaming_History_Audio_2024.json` with a count of plays found ticking up and a thin progress bar (transform `scaleX`).
3. Preview, nothing written yet:
   ```
   18,204 plays found, Mar 3, 2019 to Dec 14, 2026
   17,950 new, 254 already imported
   Replaces 1,312 live and 41 estimated plays in that range
   [ Import 17,950 plays ]   Cancel
   ```
   The replace line is there because import deletes live data in its range (the export is the truth). Confirming is the only way it happens.
4. Done: `Imported 17,950 plays` with the counter's All time value rolling to its new total, and a link `See accuracy`.

Rejections, one sentence each, in a banner inside the zone:
- Account data package: `This is the Account data package. DHM.fm needs Extended streaming history, the files named Streaming_History_Audio_….json.`
- Video or podcast files only: `No music plays in these files. DHM.fm imports music only for now.`
- Unreadable file: `Couldn't read report.zip as a Spotify export. Pick the .zip Spotify emailed you, or the JSON files inside it.`

Import history table: File, Imported, Plays added, Range covered, Replaced. Phone: two-line rows.

**Tracker**: one status sentence plus facts.
`Checking Spotify every 5 s while you play, every 30 s when idle. Last check 2 s ago.`
When rate limited: `Spotify asked DHM.fm to wait. Checking again at 14:06.` When quota hit: `Spotify's quota is used up for now. Tracking resumes at 15:42; plays in between will be filled in from recent plays.`

**Spotify**: `Connected` + `Reconnect` (secondary). Redirect URI shown read-only.

**Rate limits**: summary line `12 rate limits in the last 7 days, longest wait 15 s`, then a table: Time, Endpoint, Reason (`Rate limit` or `Quota`), Wait. Last 100 rows.

**Display**: Theme (`System`, `Dark`, `Light`), Clock (`Locale`, `24-hour`, `12-hour`), Units (`d h m`, `h m`, `m`). Button groups on tablet/desktop; native `<select>` dropdowns on phone.

## Motion and interaction

One orchestrated moment per screen load; everything else answers an action. Inspirations come from [Design Spells](https://designspells.com) entries; the implementations here are our own.

| Moment | What happens | Spec | Inspired by |
|---|---|---|---|
| Counter on first load (once per session) | Drums roll up from zero to the total, rightmost drum first, carrying leftward like an odometer | 720ms, 50ms stagger right to left. Later page visits in the session show the value without rolling | Dub.co's rolling number changes |
| Live minute | When a counted minute completes, the minutes drum rolls one step, carrying into hours and days at :59 | 480ms. Only the drums that change move | Same |
| Range change | Thumb slides to the new segment; counter rolls to the new total; day bars grow or shrink from the baseline; lists crossfade | Thumb 200ms, counter 720ms, bars `scaleY` 320ms all at once, lists 160ms out / 160ms in | Play's selection indicator that moves and resizes |
| Scrubbing day bars | Counter swaps instantly per bar (no roll, it would be noise), rolls back on release | 0ms while scrubbing, 480ms back | Miles' interactive distance bar chart |
| Song ends | The now playing card's title morphs into the new top row of Recent plays, and the card refills with the next song | View Transitions API, `view-transition-name` on the title, 400ms. Fallback: row fades in 200ms | One Year's day highlight morphing into the search bar |
| Tab and favicon | While counting, the favicon gets a small amber dot and the tab title reads `▶ Lantern Hours – DHM.fm` | Redrawn on play state change only | Jitter's favicon showing export progress |
| Import reading | Plays-found number ticks up, bar fills | Number updates every 100ms, bar `scaleX` | Linear's import assistant progress |
| Drift needle | Needle swings from the −10% stop and settles on the value with one small overshoot, like a real meter's damping | 900ms, overshoot ≤ 2°, CSS `linear()` easing | Skeuomorphic instruments across the collection (Flighty's passport, MD Vinyl's record player) |
| Hover / press | Row background steps to `--ink-3`; buttons scale to 0.98 | 140ms / 100ms | — |

Not used: page-load fade-ins on every section, hover scaling on rows, looping pulses (the live dot is static; the rolling minutes are the liveness), parallax, confetti.

Reduced motion: counter values crossfade (120ms), thumb jumps, bars swap, needle placed without swing, view transitions off.

## Copy

**Voice:** plain, exact, quiet. Sentence case. No exclamation marks, no greetings, no trailing periods on labels and buttons. Errors say what happened and what to do, without apologizing.

**No splash text anywhere.** No tagline, no hero sentence, no "Your music, your story". iOS launch image is the page color with nothing on it.

**Vocabulary**

| Say | Means | Don't say |
|---|---|---|
| Listened, time listened | Milliseconds actually played | Streamed minutes |
| Stream | A play of 30 s or more | Scrobble, listen |
| Short play | A play under 30 s (still adds time) | Skip (unless Spotify flagged it skipped) |
| Live | Counted by DHM while it played | Real-time |
| Import | From your Spotify export | Uploaded data |
| Estimated | From Spotify's recent plays when live tracking missed it; counted as the full song length, or less if there wasn't time to play it all | Backstop (internal word only) |
| Export | Spotify's Extended streaming history file | Data dump |
| Tracked | What DHM counted (live + estimated) | Recorded |

**Source sheet text** (opened from the source strip):
- Live: `Counted second by second while the song played.`
- Import: `From your Spotify export, which replaces anything DHM counted for the same days.`
- Estimated: `Found in Spotify's recent plays after live tracking missed it. Counted as the full song length, or less if there wasn't time to play it all.`

**Time format** (from the plan, `2d 4h 13m`)

| Value | Shown |
|---|---|
| ≥ 1 day | `2d 4h 13m` |
| ≥ 1 hour | `4h 13m` |
| ≥ 1 minute | `13m` |
| < 1 minute in a total | `<1m` |
| One play's duration, track length, positions | `3:42` (m:ss) |
| Contains estimated time | `≈` prefix: `≈4h 13m` |

No padding zeros in text (`4h 3m`, not `4h 03m`); the counter pads because drums do. Once a larger unit shows, zero parts after it stay (`2d 0h 13m`, `4h 0m`) so the shape is consistent. Totals follow the selected unit view (`d h m`: `2d 4h 13m`; `h m`: `52h 13m` or `3,943h 20m`; `m`: `3,133m` or `236,600m`), while single plays and track lengths always stay `m:ss`.

**Numbers and dates**
- `Intl.NumberFormat` and `Intl.DateTimeFormat` with the owner's locale. Thousands separators on every count (`2,431`).
- Percentages to one decimal with a true minus sign: `−0.8%`, `+1.2%`.
- Day headings: `Today`, `Yesterday`, then weekday + date (`Thursday, Dec 17`), adding the year when it isn't the current year.
- Clock times by locale, overridable in Data → Display.
- Every change says what it compares to: `−0.8% vs Spotify's export`.

**Headings in use:** `Top`, `Recent plays`, `Now playing` (screen-reader only; the card's state line is visible), `Plays`, `Songs`, `Albums`, `Top song`, `Top album`, `Accuracy`, `By day` (`By week` past 90 days), `Biggest gaps`, `Experiments`, `Import`, `Tracker`, `Spotify`, `Rate limits`, `Display`. No subtitle lines under headings; the range switch already says the period.

## Mobile and PWA

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. Pad the top bar and tab bar with `env(safe-area-inset-top/bottom)`.
- Use `100dvh`, never `100vh`, for full-height shells.
- `theme-color` per scheme: `#0F1218` dark, `#F4F5F7` light. Status bar style `default` (follows the theme color).
- Manifest: `display: standalone`, name `DHM.fm`, short name `DHM`. Icon: `dhm` in Barlow Semi Condensed 500, `--drum-face` on `--housing`, the `m` sitting in a single drum window. Maskable with the safe zone respected.
- Touch targets ≥ 44×44. Rows are full-width links.
- Inputs at 16px so iOS doesn't zoom.
- Nothing depends on hover. Tooltips open on tap and close on tap outside.
- Updates arrive live from the server (counter ticks, now playing, new recent plays). No pull to refresh.
- Offline (service worker serves the shell and last data): banner `Offline. Showing data from 14:02.` The counter stops rolling and the live dot turns `--text-3`.
- Test widths: 320, 375, 390, 430 (phones), 768 (tablet), 1280, 1440 (desktop). Plus iPhone landscape: the phone layout holds; the tab bar stays.

## Accessibility

- Text contrast ≥ 4.5:1, data marks and controls ≥ 3:1, in both themes. The faint share bars in ranked lists and the play-rug ticks are exempt: their values are printed next to them or open on tap.
- Counter, source strip and charts each have a text equivalent: hidden text for the counter, a visible legend for the strip, a visually hidden table for day bars and the comparison chart.
- `aria-live="polite"` on the now playing title only. Minute ticks are not announced.
- Keyboard: tab order follows reading order; range switch and list tabs are radio groups with arrow-key movement; charts are focusable with arrow-key scrubbing.
- Visible `:focus-visible` ring everywhere (see [Focus and hover](#focus-and-hover)).
- `prefers-reduced-motion` honored as described in [Motion](#motion-and-interaction).
- Estimated vs exact is never color alone: `≈` and the word `estimated` carry it.

## Later

Out of phase 1, but the design leaves room so nothing has to move:

- **Artwork:** list rows gain a 40px square (radius 6) between rank and name; entity page headers gain a 120px (phone) / 160px (desktop) cover left of the title. Nothing else shifts. Until then, no placeholders.
- **Genres:** a line of plain text tags under the artist name.
- **Artist IDs and merged profiles:** the artist page's "main artist" line becomes the place to explain merges.
- **Search:** a search field in the top bar on desktop and a fourth tab on phone.
- **Sort by streams** on ranked lists, if time-first ever feels wrong.

## Open questions

- Ranges are whole days and months, ending now. Picking a calendar period (`December`, `2026`) may read better for a personal log. Try these first.
- Entity pages show all-time only. If a range is wanted there, reuse the same range switch.
- Barlow's tabular figures need a visual check in the first build.
