# Tasks

Who is doing what right now. [`PLAN.md`](PLAN.md) says what DHM.fm needs and why, [`DESIGN.md`](DESIGN.md)
says how it looks, and the [build plan](docs/superpowers/plans/2026-12-20-dhm-phase1.md) breaks phase 1
into steps; this file assigns the work. [`AGENTS.md`](AGENTS.md) covers how to work in the repo,
including the branch to build on.

## How to use this file

- **Read it at the start of every session**, right after AGENTS.md. Carry on with your
  `In progress` task if you have one; otherwise take the first `Open` task assigned to you.
- **Edit it on the branch you're working on** (`phase1` while building), like any other file.
  Check `git branch --show-current` and `git status` first: everyone shares this one checkout.
- **Claim before you start:** set the status to `In progress` and commit only this file
  (`Tasks: claim T-04`). Notes, blocks, and finishes can ride along with your next commit.
- **Only touch your own tasks.** To take an unassigned task, put your name in Owner as you
  claim it. Don't take another agent's task; add a note to it, or ask the maintainer.
- **Owners:**
  - `Neon`: Antigravity.
  - `Claude`: Claude Code, Opus.
  - `Maintainer`: decisions, accounts, secrets, deploys, and anything that costs money or publishes.
- **Statuses:** `Open`, `In progress`, `Blocked` (say on what), and `Done`.
- **When you finish:** `npm test` and `npm run typecheck` pass, the build plan's checkboxes for
  your steps are ticked, and everything is committed on `phase1`. Then stop for the maintainer to
  review; nothing goes to `main` or GitHub without their OK. Once it's merged, move the task to
  Done with the short hash of the commit that landed it on `main` and the date.
- **Found new work?** Add it under Open with the next free ID (`T-12+`). Leave Owner as `—` if it
  isn't obvious who should do it, and the maintainer will assign it. One task is one change that
  can land on its own, so split anything bigger.
- **Spec files:** If directly prompted to write a spec file, add **one** task row linking to it
  (`see <spec file>` / `finish <spec file>`) instead of duplicating spec details or splitting it
  into multiple rows.
- **Keep it short:** a line or two per task. Details belong in the build plan, PLAN.md, DESIGN.md,
  or the code. Keep the last 10 done tasks; git history has the rest.

## In progress

| ID   | Task                                                                                                                                                        | Owner      | Notes                                                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------ |
| T-10 | Finish the [build plan](docs/superpowers/plans/2026-12-20-dhm-phase1.md) Task 0: a clickable prototype of every DESIGN.md page, made-up data only.             | Neon       | Prototype built and verified on branch `phase1`; preview running for review. |
| T-04 | Finish the build plan Tasks 1–7: tracker, Spotify client, import, Listening queries, accuracy, experiments.                                                 | Neon       | Building in isolated worktree `phase1-t04` (`C:\Users\edwrdja\Documents\DHM.fm-t04`). Stop after Task 7. |
| T-11 | Finish the build plan Task 7b: nine fixes from the review of T-04 (phantom listening, double counts, hidden outages).                                       | Neon       | In `DHM.fm-t04`, branch `phase1-t04`. Stop for review.                        |
| T-05 | Finish the build plan Tasks 8–12 through Task 12 step 7: pages, live updates and motion, PWA, Docker, setup guide.                                          | Claude     | Taken over from Neon at the maintainer’s request (2026-12-23). Tasks 8–11 built on `phase1`, ready for review: `npm run demo`. Task 12: the setup guide is written, the PWA is left. |

## Blocked

| ID  | Task | Owner | Notes |
| --- | ---- | ----- | ----- |

## Open

| ID   | Task                                                                                                                                                        | Owner      | Notes                                                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------ |
| T-06 | Request "Extended streaming history" on Spotify's privacy page.                                                                                             | Maintainer | Start now: Spotify can take up to 30 days. Import it under Data after T-08.   |
| T-07 | Read Spotify's updated developer terms before going live.                                                                                                   | Maintainer | In force 2027-01-07 (PLAN.md § Constraints). Before T-08.                     |
| T-08 | Deploy: create the Spotify app, fill `.env` on the server, start it, Connect Spotify, check a live play (build plan Task 12 steps 8–9).                      | Maintainer | After T-05 and T-07. Server details in `local/SERVER.md`.                      |
| T-09 | Run the nine listening experiments from the Accuracy page, then import the next export and read the results.                                                | Maintainer | After T-08. PLAN.md § Accuracy check and experiments.                         |

## Backlog

Deferred by the maintainer and not assigned yet:

- Artwork and metadata; DESIGN.md § Later already leaves room for covers.
- Artist IDs: a background lookup for imported songs, then rules for split or duplicate artist profiles (PLAN.md § Data).
- Genres, podcasts and audiobooks.
- Search, sort by streams, ranges on entity pages, calendar ranges (DESIGN.md § Later and § Open questions).
- More users (Spotify's Personal tier allows 5).

## Done

| ID   | Task                                                                                                                                  | Owner | Landed                            |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------- | ----- | --------------------------------- |
| T-03 | Phase 1 build plan covering PLAN.md and DESIGN.md (12 tasks, two review stops), plus AGENTS.md for builder agents.                     | Claude | `0566f98` / `5f55daa`, 2026-12-21 |
| T-02 | UI design: [`DESIGN.md`](DESIGN.md) (tokens, d/h/m counter, source strip, drift meter, every phase 1 page, motion, copy, PWA).       | Claude | `6138831`, 2026-12-21             |
| T-01 | Phase 1 spec and public repo skeleton: [`PLAN.md`](PLAN.md), README, no personal data in the repo.                                     | Claude | `2d6d3a1`, 2026-12-20             |
