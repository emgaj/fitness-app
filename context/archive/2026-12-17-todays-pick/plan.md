# Today's Pick Implementation Plan

## Overview

S-02, the roadmap's north star: a signed-in person who has completed the survey opens `/dashboard` on one of their training days. They see the day's slot (type · intensity), one video highlighted as **Today's pick** and two alternatives, each opening the video in a new tab. A Mon–Sun strip shows the week's slots. The day's proposals are stored, so a reload or a later visit shows the same answer. Yesterday's pick never appears among today's proposals.

## Current State Analysis

- The coaching rule exists only as a reference implementation inside the dependency-free checker `scripts/week-check.mjs` (`placeTemplate`, `applyGates`, `buildProfile`, `mapAnswer`, `recompute`). The app has no rule code.
- `context/foundation/coaching-week-fixtures.json` has 39 cases, 13 of them `kind: "template"` (empty history, various `w` and gate states). Their `expected` value is a Mon–Sun week answer (`{ kind: "session", slot }` or `null`).
- There is no sessions table (S-03 adds it), so recorded history is always empty. Under D7 the progression week is therefore `w = 1` for everyone, and every planned day's answer is the gated template slot (P7/P9). The counterbalancing map cannot change anything yet.
- The catalogue (`public.videos`, `public.trainers`; `src/lib/services/catalogue.ts` `listActiveVideos`) holds 25 active, non-high-impact videos. Every slot has at least 3. No video is ≤ 20 min and the intense slots have nothing ≤ 30 min, so `session_minutes` can only be a soft ranking key.
- `/dashboard` (`src/pages/dashboard.astro`) is a shell. It reads `survey_completed_at` and shows the survey link (soft gate) and sign-out.
- `public.profiles` holds the survey answers. `saveSurveyAnswers` sets `survey_completed_at = now()` on every save (`src/lib/services/survey.ts`).
- No unit-test framework exists. AGENTS.md: "Add a real test runner before building product features."

## Desired End State

- `npm test` runs Vitest in CI. The TypeScript template + gate port equals every `template` fixture and satisfies T7 across all 210 `training_days`/`intense_days` choices.
- `public.day_proposals` stores, per person per local date, the slot, the pick and up to two alternatives. It has per-operation RLS, anon denials, revoke-then-grant, and isolation assertions in `npm run rls-check`.
- `public.profiles.timezone` is captured from the browser when the survey is submitted. "Today" is the person's local date in that timezone, or in `Europe/Warsaw` when it is NULL or invalid.
- On a training day, `/dashboard` shows today's slot, the pick, two alternatives and the week strip, using only the approved copy below. On a non-training day it shows the rest note with the next planned day. A person with an unfinished survey still sees the existing survey prompt. A load failure shows the approved error line, never a 500.
- Verify: open the dashboard on a training day, reload, and see the same three videos. Repeat the next day with the same slot and yesterday's pick is gone.

### Key Discoveries:

- Reference template/gate logic to port: `scripts/week-check.mjs:86` (`gateOf`), `:101` (`placeTemplate`), `:131` (`applyGates`), `:147` (`buildProfile`).
- Fixture shape: `input.answers`, `input.progression_week`, `input.today`, `expected` keyed `mon`…`sun` (`context/foundation/coaching-week-fixtures.json:40-90`).
- Slot ↔ catalogue mapping: `C`/`S` ↔ `cardio`/`strength`, `L`/`M`/`I` ↔ `light`/`moderate`/`intense` (`context/foundation/video-catalogue-rubric.md` §Spec mapping).
- Duration fit: a video fits when `duration_minutes ≤` the answer's minutes (`20`, `30`, `45`); `60_plus` has no limit (rubric §Duration).
- RLS pattern for an owned table: `supabase/migrations/20260927120000_create_profiles_with_rls.sql` (anon denials, `auth.uid()` own-row policies); revoke-then-grant: `supabase/migrations/20260928095800_lock_down_profiles_grants.sql`; shared read-only catalogue: `supabase/migrations/20261217120000_create_catalogue.sql`.
- Survey save path to extend with `timezone`: `src/pages/api/survey.ts`, `parseSurveySubmission`/`saveSurveyAnswers` in `src/lib/services/survey.ts`, form island `src/components/survey/SurveyForm.tsx`.
- Smoke walkthrough with a dashboard step after survey submission: `scripts/smoke.mjs:92-147`.

## What We're NOT Doing

- No counterbalancing map, recompute or unplanned-day rules (M\*, P2–P6, U\*) in app code. S-04 and S-06 port them once there is history to feed them. The `planned_day`, `recompute` and `unplanned_day` fixtures stay asserted only by `week-check`.
- No sessions table and no "did you train?" question (S-03).
- No move / one-off / rest paths on a non-training day (S-06). S-02 shows only the rest note.
- No videos picked or stored for days other than today. The week strip shows slots only.
- No embedded player and no click or playback tracking (PRD Non-Goal). Videos open in a new tab.
- No rebuilding of past days' rows. After a survey edit only today's row is rebuilt.
- No timezone picker or backfill. Existing profiles get a timezone the next time they submit the survey and use `Europe/Warsaw` until then.
- No progression-week computation. `w = 1` is a named constant until S-03 records sessions.

## Implementation Approach

The rule is a pure function from profile answers and `w` to a week of slots, ported from the reference and locked to the fixtures by Vitest. Video selection is a second pure function that takes the slot, the profile, the active catalogue, yesterday's pick and the recent proposal history, and returns a ranked list. A thin service layer handles the database side: it computes the local date, reads today's row, creates it on the first open of the day or rebuilds it after a survey edit, and returns everything the page needs. The page renders on the server (Astro). No React island is needed because nothing on it is interactive beyond links.

### Approved decisions

| # | Decision | Choice |
|---|---|---|
| Q1 | Persistence | A `day_proposals` row per person per local date, created on the first open of the day |
| Q2 | Source of "today" | `profiles.timezone` captured by the survey; fallback `Europe/Warsaw` |
| Q3 | Rule scope | Port T1–T4 + G1–G5 only; `w = 1` |
| Q4 | Test runner | Vitest, `npm test`, CI step |
| Q5 | No repeat | Yesterday's (previous calendar day's) stored pick is excluded from **all three** of today's proposals; yesterday's alternatives may reappear; no stored row for yesterday → nothing excluded |
| Q6 | Ranking | Hard filters: active, slot match, `high_impact = false` when `impact_allowed = false`, not yesterday's pick. Then sort by: 1) fits `session_minutes` — a yes/no bucket; length is not a sort key, so videos that don't fit still rotate (changed from "if none fit, shortest first" during Phase 3), 2) preferred trainer, 3) least recently proposed to this person (never proposed first), 4) video id. First = pick, next two = alternatives |
| Q7 | Non-training day | Rest note naming the next planned day and its slot; no videos |
| Q8 | Week view | Mon–Sun strip of slots, today marked; videos only for today |
| Q9 | Opening a video | Link to the catalogue URL, `target="_blank" rel="noopener noreferrer"`; nothing recorded |
| Q10 | Survey edit | If `profiles.survey_completed_at` is later than today's row's `generated_at`, rebuild today's row on the next open; earlier rows are never touched. Review F1 widened this: a stored row whose slot no longer matches today's slot is rebuilt too |

> Addendum (impl review F8): Phase 4 added `src/lib/copy.ts`, a shared module for approved labels — `WEEKDAY_LABELS` (moved unchanged from `SurveyForm.tsx`), `WEEKDAY_NAMES` and `slotLine()`. It holds no new copy.

### Approved copy

Render exactly these strings (lessons.md: no user-facing copy without confirmation). Anything not listed must be proposed and approved before it ships.

| Where | Text |
|---|---|
| Page heading | `Today` |
| Slot line | `{Cardio\|Strength} · {light\|moderate\|intense}`, e.g. `Cardio · moderate` |
| Pick badge | `Today's pick` |
| Alternatives heading | `Or try one of these` |
| Video meta | `{trainer display_name} · {duration_minutes} min` |
| Open button/link | `Start workout` |
| Off-day heading | `Rest day` |
| Off-day line | `Today isn't one of your training days. Next up: {Weekday} — {slot line}.` |
| Week strip heading | `This week` |
| Week strip, non-training day | `Rest` |
| Load error | `We couldn't load today's plan. Refresh the page to try again.` |
| Survey unfinished | Existing dashboard prompt and button text, unchanged |

`{Weekday}` is the full English weekday name (`Monday` … `Sunday`). Week-strip day labels reuse the survey's existing `Mon`…`Sun` labels.

## Critical Implementation Details

- **Ordering.** The migration lands in its own commit, with no application code (lessons.md). Run `npm run db:reset` and `npm run db:types` after it, and commit the regenerated `src/db/database.types.ts` with the application code in Phase 3, not with the migration.
- **Concurrency.** Two tabs can open the dashboard at the same moment. Create today's row with `insert … on conflict (user_id, local_date) do nothing`, then read it back, so both requests render the same stored row. A rebuild is an `update … where generated_at < survey_completed_at`, which is idempotent for the same reason.
- **Determinism.** Selection must not use `Math.random` or the wall clock, apart from the local date. Given the same inputs it returns the same order, which keeps the tests exact and a rebuild predictable.

## Phase 1: Test runner and template port

### Overview

Add Vitest and a pure TypeScript port of the template (T1–T4) and gates (G1–G5), locked to the `template` fixtures.

### Changes Required:

#### 1. Vitest setup

**File**: `package.json`, `vitest.config.ts`, `.github/workflows/ci.yml`

**Intent**: Add Vitest as a dev dependency with a `test` script (`vitest run`). Configure it through Astro's `getViteConfig` so the `@/*` alias resolves. Run it in the CI `ci` job next to `week-check`.

**Contract**: `npm test` exits 0 with tests under `src/**/*.test.ts`. CI `ci` job gains `- run: npm test` after `npm run week-check`. AGENTS.md §Commands and §Testing mention `npm test`.

#### 2. Coaching-week template module

**File**: `src/lib/services/coaching-week.ts`

**Intent**: Port the reference template placement and gates into typed, pure functions. Given survey answers and `w`, they return the Mon–Sun week of slots. `w` is the exported constant `PROGRESSION_WEEK = 1` with a comment pointing at D7/S-03.

**Contract**: `type Slot = \`${"C" | "S"}-${"L" | "M" | "I"}\``; `weekTemplate(answers: Pick<SurveyAnswers, "activity_last_month" | "cardio_experience" | "strength_experience" | "training_days" | "intense_days">, w: number): Record<Weekday, { kind: "session"; slot: Slot } | null>`. Also export `slotToCatalogue(slot)` → `{ type: "cardio" | "strength"; intensity: "light" | "moderate" | "intense" }`. Shared types go in `src/types.ts` if the UI needs them.

#### 3. Fixture tests

**File**: `src/lib/services/coaching-week.test.ts`

**Intent**: Assert exact equality with every `kind: "template"` fixture. Exhaustively enumerate all 210 choices and assert the T7 properties: composition, no cyclically adjacent strength, `S-I` before `C-I` when adjacent, no `S-M` on the successor of `C-I`, every `I` on an intense day.

**Contract**: The test reads `context/foundation/coaching-week-fixtures.json` and fails when no template case is found, so an empty filter cannot pass vacuously.

### Success Criteria:

#### Automated Verification:

- `npm test` passes, including all 13 template fixtures and the 210-template T7 enumeration
- `npm run lint` passes
- `npx astro sync && npx astro check` passes
- `npm run week-check` still passes

#### Manual Verification:

- Temporarily breaking T3 in `coaching-week.ts` makes `npm test` fail (then revert)

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 2.

---

## Phase 2: Schema — day proposals and timezone

### Overview

One migration adds the per-person `day_proposals` table and the `profiles.timezone` column, followed by isolation assertions in `rls-check`.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_create_day_proposals_and_profile_timezone.sql`

**Intent**: Store each day's proposals so they survive reloads (Q1), and store the person's timezone (Q2). Follow the profiles RLS pattern and the revoke-then-grant rule.

**Contract**:
- `public.day_proposals`: `user_id uuid not null references auth.users(id) on delete cascade`, `local_date date not null`, `type public.workout_type not null`, `intensity public.workout_intensity not null`, `pick_video_id text not null references public.videos(id)`, `alt_1_video_id text null references public.videos(id)`, `alt_2_video_id text null references public.videos(id)`, `generated_at timestamptz not null default now()`, `created_at timestamptz not null default now()`; `primary key (user_id, local_date)`; check that the non-null video ids are pairwise distinct; check that `alt_2_video_id` is null whenever `alt_1_video_id` is null.
- RLS enabled immediately. `revoke all … from anon, authenticated; grant select, insert, update … to authenticated`. Policies: anon select/insert/update/delete denied; authenticated select/insert/update own (`auth.uid() = user_id`, with `with check` on insert/update); authenticated delete denied. Comments on the table, columns and policies in the house style.
- `public.profiles.timezone text null` with a length check (1–64), commented as an IANA zone captured by the survey and validated by the app.
- This commit contains the migration only.

#### 2. RLS isolation check

**File**: `scripts/rls-check.mjs`

**Intent**: Every new per-person table ships with an isolation assertion (AGENTS.md).

**Contract**: For two provisioned users, using a seeded active video id: a user can insert, select and update their own row. They cannot select, update or insert a row for the other user. Delete is rejected for both. Anon is permission-denied. A row with a duplicated video id fails its check constraint. A user can set their own `profiles.timezone`.

### Success Criteria:

#### Automated Verification:

- `npm run db:reset` applies all migrations cleanly
- `npm run rls-check` passes, including the new `day_proposals` and `timezone` assertions
- `npm run db:types` regenerates `src/db/database.types.ts` with `day_proposals` and `profiles.timezone`
- `git show --stat HEAD` for the migration commit lists only the migration file

#### Manual Verification:

- In Supabase Studio (local), `day_proposals` shows RLS enabled and the expected policies

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 3.

---

## Phase 3: Pick service and timezone capture

### Overview

Pure video ranking, local-date computation, timezone capture in the survey, and the database service that gets or creates today's row.

### Changes Required:

#### 1. Timezone capture

**File**: `src/components/survey/SurveyForm.tsx`, `src/lib/services/survey.ts`, `src/types.ts`

**Intent**: Send the browser's `Intl.DateTimeFormat().resolvedOptions().timeZone` as a hidden `timezone` field. Accept it only if it is a valid IANA zone, checked by constructing `Intl.DateTimeFormat` with it inside a try/catch, and save it with the other answers. An invalid or missing value is saved as NULL and never blocks the survey.

**Contract**: `SurveySubmission` gains `timezone: string | null`; `saveSurveyAnswers` writes `timezone`. No visible field and no new copy.

#### 2. Local date

**File**: `src/lib/services/todays-pick.ts`

**Intent**: Compute "today" as the person's local calendar date.

**Contract**: `localDate(now: Date, timezone: string | null): string` (ISO `YYYY-MM-DD`), using `FALLBACK_TIMEZONE = "Europe/Warsaw"` when the zone is null or invalid. Also export `weekdayOf(isoDate): Weekday` and `previousDate(isoDate): string`.

#### 3. Video selection (pure)

**File**: `src/lib/services/todays-pick.ts`

**Intent**: Rank the catalogue for one slot exactly as Q5/Q6 decide.

**Contract**: `rankVideos({ slot, videos, impactAllowed, sessionMinutes, preferredTrainers, excludeVideoId, lastProposedOn }): CatalogueVideo[]`. Here `lastProposedOn` is `Map<videoId, isoDate>` built from the person's rows over the last 28 days. A video counts as proposed on a date if it is any of that row's three ids. `preferredTrainers` containing only `no_preference` means no preference. The caller takes the first three. If fewer than three pass the hard filters, the result is shorter, and at least one is guaranteed by the catalogue coverage bar.

#### 4. Today service

**File**: `src/lib/services/todays-pick.ts`, `src/types.ts`

**Intent**: One call that the dashboard awaits. It returns the week strip, and either today's proposals or the off-day answer, or an error. It never throws and never fakes success when `createClient()` is null.

**Contract**: `getToday(supabase, userId, now): Promise<TodayResult>` where `TodayResult` is `{ kind: "survey_incomplete" } | { kind: "error" } | { kind: "training_day"; date; slot; pick; alternatives; week } | { kind: "rest_day"; date; next: { weekday; slot }; week }`. Each proposal carries `title`, `url`, `duration_minutes` and the trainer `display_name`. Flow: read the profile, check that the blocking answers are present, compute the local date and `weekTemplate(answers, PROGRESSION_WEEK)`. On a training day, read today's row. If it is missing, or `survey_completed_at > generated_at`, rank (excluding yesterday's stored pick) and write it, using an insert with on-conflict-do-nothing or a guarded update, then re-read. The 28-day history and yesterday's row come from one range query on `day_proposals`.

#### 5. Unit tests

**File**: `src/lib/services/todays-pick.test.ts`

**Intent**: Lock the decided behaviour.

**Contract**: The test cases are:
- **Q5:** yesterday's pick is absent from all three proposals in the same slot; yesterday's alternatives may appear; no row for yesterday excludes nothing.
- **Q6:** a video that fits `session_minutes` outranks one that doesn't; fit is a yes/no bucket, so length does not order videos that don't fit and they rotate (Q6 as revised in Phase 3); `60_plus` treats every video as fitting; a preferred trainer breaks a tie only after fit; never-proposed outranks proposed, and older outranks newer; id breaks the final tie; `impact_allowed = false` excludes `high_impact` videos.
- **Q2:** `localDate` around midnight for two different zones; an invalid zone falls back to Europe/Warsaw.
- **Timezone parsing:** a valid zone, an invalid zone and a missing value.

### Success Criteria:

#### Automated Verification:

- `npm test` passes, including the new `todays-pick` and survey-timezone tests
- `npm run lint` passes
- `npx astro check` passes
- `git diff --exit-code src/db/database.types.ts` is clean after `npm run db:types`

#### Manual Verification:

- After submitting the survey locally, `profiles.timezone` holds the browser's zone (e.g. `Europe/Warsaw`)

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 4.

---

## Phase 4: Dashboard UI

### Overview

Render `getToday` on `/dashboard` using only the approved copy.

### Changes Required:

#### 1. Dashboard page and components

**File**: `src/pages/dashboard.astro`, `src/components/today/*.astro`

**Intent**: Replace the shell with the today screen. On a training day: heading, slot line, a highlighted pick card with `Today's pick` and `Start workout`, the `Or try one of these` list of the alternatives (each with its own `Start workout`), and the week strip. On a rest day: the heading, `Rest day` with its line, and the week strip. Survey incomplete: the existing prompt. Error: the approved error line. The existing survey link and sign-out stay. Use Astro components (no interactivity), `cn()` for classes, and the existing visual style.

**Contract**: Every visible string appears in the Approved copy table. Video links use `target="_blank" rel="noopener noreferrer"`. The week strip marks today and shows `Rest` for non-training days.

#### 2. Smoke walkthrough

**File**: `scripts/smoke.mjs`

**Intent**: Prove the after-survey dashboard renders the today screen on whatever date CI runs.

**Contract**: The step "dashboard still renders after completing the survey" also asserts that the body contains `This week` and either `Today's pick` or `Rest day`. A second request asserts the same pick URL (training day) or the same body (rest day), which proves reload stability.

### Success Criteria:

#### Automated Verification:

- `npm run lint` passes
- `npx astro check` passes
- `npm test` passes
- `npm run build` passes
- `BASE_URL=http://localhost:4321 npm run smoke` passes against a local server

#### Manual Verification:

- On a training day the pick and two alternatives match today's slot, and `Start workout` opens the video in a new tab
- Reloading the page shows the same three videos in the same order
- Setting the local clock to the next day (or editing `local_date` of today's row to yesterday) excludes that pick from today's proposals when the slot repeats
- Changing the survey so today is a non-training day shows `Rest day` with the next planned day; changing it back rebuilds today's row
- The proposal is on screen within 2 seconds on `npm run preview` (DevTools: document response + render)
- Only the approved copy appears on the page

**Implementation Note**: After automated verification passes, pause for manual confirmation before closing the change.

---

## Testing Strategy

### Unit Tests:

- Template port against the 13 fixtures, plus T7 across all 210 choices.
- Ranking: every Q5/Q6 rule as a separate case, each with a boundary input.
- Local date at midnight boundaries, with a fallback zone.
- Survey timezone parsing.

### Integration Tests:

- `rls-check` covers isolation of `day_proposals` and the `timezone` write.
- `smoke` covers the after-survey dashboard and reload stability.

### Manual Testing Steps:

1. Complete the survey and open `/dashboard` on a training day. Check the slot against the week strip.
2. Reload and confirm the same three videos.
3. Edit the survey's jump answer to "no". The next open rebuilds today's row and shows no high-impact video.
4. Make today a non-training day and confirm `Rest day` and the next planned day.

## Performance Considerations

The dashboard makes three reads in parallel where possible (profile, active videos with trainers, one `day_proposals` range query covering 28 days) and at most one write. That is comfortably under the 2 s NFR on a small catalogue. No caching: the middleware's blanket `no-store` stays.

## Migration Notes

The migration is additive (a new table and a nullable column), so no backfill is needed. Rollback is forward-only through a new migration. The Worker rollback (`wrangler rollback`) leaves the table in place, which is harmless.

## References

- Roadmap item: `context/foundation/roadmap.md` §S-02
- Rule spec: `context/foundation/coaching-week-spec.md` (T\*, G\*, D7, P7, P9, Output contract)
- Fixtures: `context/foundation/coaching-week-fixtures.json`
- Reference implementation: `scripts/week-check.mjs:86-152`
- Catalogue rules: `context/foundation/video-catalogue-rubric.md`
- PRD: `context/foundation/prd.md` US-01, FR-005–FR-007, §Guardrails, §NFRs
- Lessons: `context/foundation/lessons.md` (migration-only commits; approved copy)

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Test runner and template port

#### Automated

- [x] 1.1 `npm test` passes, including all 13 template fixtures and the 210-template T7 enumeration — 12c7de0
- [x] 1.2 `npm run lint` passes — 12c7de0
- [x] 1.3 `npx astro sync && npx astro check` passes — 12c7de0
- [x] 1.4 `npm run week-check` still passes — 12c7de0

#### Manual

- [x] 1.5 Temporarily breaking T3 in `coaching-week.ts` makes `npm test` fail (then revert) — 12c7de0

### Phase 2: Schema — day proposals and timezone

#### Automated

- [x] 2.1 `npm run db:reset` applies all migrations cleanly — c45c1e8
- [x] 2.2 `npm run rls-check` passes, including the new `day_proposals` and `timezone` assertions — c45c1e8
- [x] 2.3 `npm run db:types` regenerates `src/db/database.types.ts` with `day_proposals` and `profiles.timezone` — c45c1e8
- [x] 2.4 `git show --stat HEAD` for the migration commit lists only the migration file — c45c1e8

#### Manual

- [x] 2.5 In Supabase Studio (local), `day_proposals` shows RLS enabled and the expected policies — c45c1e8

### Phase 3: Pick service and timezone capture

#### Automated

- [x] 3.1 `npm test` passes, including the new `todays-pick` and survey-timezone tests — 4e20112
- [x] 3.2 `npm run lint` passes — 4e20112
- [x] 3.3 `npx astro check` passes — 4e20112
- [x] 3.4 `git diff --exit-code src/db/database.types.ts` is clean after `npm run db:types` — 4e20112

#### Manual

- [x] 3.5 After submitting the survey locally, `profiles.timezone` holds the browser's zone (e.g. `Europe/Warsaw`) — 4e20112

### Phase 4: Dashboard UI

#### Automated

- [x] 4.1 `npm run lint` passes — c3a04d9
- [x] 4.2 `npx astro check` passes — c3a04d9
- [x] 4.3 `npm test` passes — c3a04d9
- [x] 4.4 `npm run build` passes — c3a04d9
- [x] 4.5 `BASE_URL=http://localhost:4321 npm run smoke` passes against a local server — c3a04d9

#### Manual

- [x] 4.6 On a training day the pick and two alternatives match today's slot, and `Start workout` opens the video in a new tab — c3a04d9
- [x] 4.7 Reloading the page shows the same three videos in the same order — c3a04d9
- [x] 4.8 Setting the local clock to the next day (or editing `local_date` of today's row to yesterday) excludes that pick from today's proposals when the slot repeats — c3a04d9
- [x] 4.9 Changing the survey so today is a non-training day shows `Rest day` with the next planned day; changing it back rebuilds today's row — c3a04d9
- [x] 4.10 The proposal is on screen within 2 seconds on `npm run preview` (DevTools: document response + render) — c3a04d9
- [x] 4.11 Only the approved copy appears on the page — c3a04d9
