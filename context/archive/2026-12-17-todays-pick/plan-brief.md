# Today's Pick — Plan Brief

> Full plan: `context/changes/todays-pick/plan.md`

## What & Why

S-02 is the roadmap's north star. A person who finished the survey opens the app on a training day and is told what to train: three videos for that day's slot, one highlighted as today's pick, each ready to start. It is the first point at which "start now, without searching" is true end to end.

## Starting Point

The coaching rule exists only as a reference implementation inside `scripts/week-check.mjs`, locked to 39 fixtures. The catalogue holds 25 tagged videos. `/dashboard` is a shell with a survey link. There is no sessions table yet, so history is empty and every planned day's answer is the gated template slot with `w = 1`. There is no unit-test runner.

## Desired End State

On a training day, `/dashboard` shows `Today`, the slot (e.g. `Cardio · moderate`), a highlighted `Today's pick`, two alternatives and a Mon–Sun `This week` strip. `Start workout` opens the video in a new tab. A reload or a later visit shows the same three videos, and yesterday's pick never appears today. A non-training day shows `Rest day` with the next planned day and its slot. Every new string is pre-approved.

## Key Decisions Made

| Decision | Choice | Why (1 sentence) |
| --- | --- | --- |
| Persistence | `day_proposals` row per person per local date, created on the first open of the day | Reload-stable even if the catalogue changes; yesterday's pick is a lookup; S-03 can refer to it |
| Source of "today" | `profiles.timezone` from the browser at survey submit; fallback `Europe/Warsaw` | Correct on the first request and stable across devices and VPNs |
| Rule scope | Port template + gates only (T1–T4, G1–G5), `w = 1` | Only these can change today's output while history is empty |
| Test runner | Vitest, `npm test`, CI step | First real product logic, as AGENTS.md requires |
| No repeat | Yesterday's stored pick is excluded from all three of today's proposals; alternatives may repeat | Never empties a slot, and matches US-01's wording |
| Ranking | Duration fit (yes/no) → preferred trainer → least recently proposed → id | PRD order (trainer preference is a tie-breaker); rotation adds variety without randomness |
| Non-training day | Rest note with the next planned day; no videos | Never blank, and doesn't pre-empt S-06's paths |
| Week view | Mon–Sun strip of slots; videos only for today | Covers FR-005 without picking future videos early |
| Opening a video | Link out in a new tab, nothing recorded | One click; respects the no-playback-tracking non-goal |
| Survey edit | Rebuild today's row if the survey was saved after it was generated | A "no jumping" answer applies at once; forward-only |
| Copy | 11 exact strings approved (see plan §Approved copy) | lessons.md: no invented user-facing copy |

## Scope

**In scope:**
- Vitest and a TypeScript template/gate port tested against the fixtures and T7
- `day_proposals` table and `profiles.timezone` (one migration, RLS, rls-check)
- Timezone capture in the survey, local-date computation and video ranking
- The today screen on `/dashboard`, plus a smoke assertion for reload stability

**Out of scope:**
- Counterbalancing map, recompute and unplanned-day rules (S-04, S-06)
- Recording sessions (S-03)
- Move, one-off and rest paths (S-06)
- Picking videos for future days
- An embedded player or click tracking
- Rebuilding past days
- A timezone picker

## Architecture / Approach

There are two pure modules. `coaching-week.ts` maps answers and `w` to a week of slots. `rankVideos` maps the slot, the profile, the catalogue, yesterday's pick and recent history to a ranked list. `getToday` does the database work: it reads the profile, computes the local date, reads today's row, creates it on the first open of the day (on-conflict-do-nothing) or rebuilds it after a survey edit, and returns a tagged result. `/dashboard` renders that result with Astro components; no island is needed.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| --- | --- | --- |
| 1. Test runner + template port | `npm test` in CI; `weekTemplate` equal to the 13 template fixtures and T7 across 210 choices | Vitest needs to share Astro's alias config |
| 2. Schema | `day_proposals` (RLS, grants) + `profiles.timezone`; rls-check assertions | Migration must land in its own commit |
| 3. Pick service | Local date, timezone capture, ranking, get-or-create/rebuild, unit tests | Two tabs racing on the first open of a day |
| 4. Dashboard UI | Today screen, rest note, week strip, smoke update | Copy drift; 2 s NFR |

**Prerequisites:** S-01, F-02 and F-03 done (they are); local Supabase running for Phases 2–4.
**Estimated effort:** ~3–4 sessions across 4 phases.

## Open Risks & Assumptions

- The catalogue tags were set from titles, not by watching the videos (F-03). A mistagged video shows up as a wrong-slot pick until someone checks it by watching.
- No video is ≤ 20 min and the intense slots have none ≤ 30 min, so short-session people get non-fitting videos, rotated like any others (length is not a sort key).
- Existing profiles use `Europe/Warsaw` until they resubmit the survey.
- `w = 1` means people who aren't regularly active get no intense sessions until S-03 can advance the progression week.

## Success Criteria (Summary)

- On a training day the person sees three slot-matched videos with one highlighted, and starts one in a single click.
- Reload and later visits show the same proposals, and yesterday's pick is never shown today.
- Every day has an answer: a pick, a rest note, or the survey prompt. It is on screen within 2 seconds.
