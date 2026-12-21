# AGENTS.md

Instructions for coding agents building DHM.fm, a self-hosted Spotify listening tracker (one person per install). This repo is public.

## Read first

1. [PLAN.md](PLAN.md): what DHM.fm is and why. The spec.
2. [docs/superpowers/plans/2026-12-20-dhm-phase1.md](docs/superpowers/plans/2026-12-20-dhm-phase1.md): the build plan. Tasks, exact interfaces, schema, counting rules, tests.
3. [DESIGN.md](DESIGN.md): the UI. Pages, URLs, ranges, components, copy, colors, type.

When they disagree: DESIGN.md wins on anything a person sees (pages, URLs, wording, look). The build plan wins on data, counting rules and interfaces. PLAN.md wins on goals. If a disagreement changes what gets built, stop and ask the owner instead of picking one.

## What to build now

The build plan covers DESIGN.md as of 2026-12-21. Build it in order, with two stops:

1. **Tasks 1 to 7** (all data, no UI). Stop and report to the owner.
2. After the owner says go: **Tasks 8 to 12**, up to and including Task 12 step 7. Stop and report.
3. Task 12 steps 8 and 9 (deploy, live check) are the owner's.

For anything visual, run `npm run demo` (made-up data, no Spotify needed) and look at it at 320, 375, 768 and 1280 px wide, dark and light, against the matching DESIGN.md section.

## How to work

- Work on branch `phase1`. Don't commit to `main`, don't push, don't deploy. The owner reviews and merges.
- One task at a time. For each step in the plan: write the failing test, run it and see it fail, write the code, run it and see it pass. Then `npm test` and `npm run typecheck` must both pass before the task's commit. Tick the step's checkbox in the plan file.
- The plan's header line about "superpowers" sub-skills is for Claude. Ignore it; this section is the workflow.
- Never change a counting rule, a constant or a test's expected value to make a test pass. If a rule looks wrong, stop and ask.
- Keep it small. No frameworks, no bundler. Dependencies are `fflate` (runtime), `typescript` and `@types/node` (dev). Ask before adding anything else. The one-off tools the plan names (`npm pack` for the fonts, `npx @resvg/resvg-js-cli` for the icon PNGs) are used once and never added to package.json.
- Browser code lives in `public/js` as plain ES modules. Keep pure helpers (no DOM) exported so `node:test` can test them.

## Commands

```
npm install
npm test            # node --test "test/**/*.test.ts"
npm run typecheck   # tsc --noEmit
npm start           # needs a filled .env
npm run demo        # made-up data on http://127.0.0.1:8787, no Spotify (from Task 9)
```

Tests that touch day boundaries set `process.env.TZ = 'UTC'` before opening the database.

## Rules that are easy to break

- Node 24+ runs `.ts` files directly; there is no build step. Erasable TypeScript only: no `enum`, `namespace` or constructor parameter properties. Relative imports end in `.ts`. Type-only imports use `import type`.
- Database: built-in `node:sqlite` (`DatabaseSync`). Times are epoch milliseconds, durations are milliseconds.
- Music only: ignore podcast episodes, ads and local files.
- Stats queries ignore plays where `superseded_by IS NOT NULL`.
- Every name rendered into HTML goes through `escapeHtml`. Totals use `formatDhm`, single plays and track lengths use `formatClock`, estimated time gets `≈`.
- The database says `backstop`; everything a person sees says `Estimated`. Wording comes from DESIGN.md § Copy, exactly.

## Privacy and secrets

- Never commit `.env`, `data/`, `local/`, listening data, tokens, server names, tailnet names or IP addresses. `.env.example` holds placeholders only.
- `local/` is the owner's private notes. Read it only when a task needs it; never copy from it into tracked files.
- Never type or paste Spotify secrets or passwords. The owner fills in `.env`.
- Tests never call Spotify. Use fake `fetch` and fake clocks as the plan describes.

## Owner-only steps

Creating the Spotify developer app, filling in `.env`, logging in at `/login`, requesting the Spotify data export, deploying to the server.
