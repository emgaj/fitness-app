# Week Reshaping Implementation Plan

## Overview

S-04 and S-05 together: people can log their own workout, and the remaining days of the week change to account for what they actually did. Days already past are never recomputed, and the reshaped plan is what they find after a reload.

S-05 (`custom-workout-log`) is included because S-04 alone would have almost nothing to react to. Under the coaching spec, a "yes" means the plan was followed (P1) and a "no" never changes the plan (P8). Only a session that differs from its proposal, or one on an unplanned day, reshapes the week.

## Current State Analysis

- `src/lib/services/coaching-week.ts` has the template (T1–T4) and the gates (G1, G2, G4, G5). It has no counterbalancing map, recompute or progression week: `PROGRESSION_WEEK` is a constant 1.
- `scripts/week-check.mjs` holds a reference implementation of the missing rules (`mapAnswer`, `recompute`, `referenceAnchor`), checked against `context/foundation/coaching-week-fixtures.json`.
- `getToday` (`src/lib/services/todays-pick.ts`) derives today's slot from the template. `todayRowAction` already rebuilds today's `day_proposals` row when its slot no longer matches, so a reshaped plan survives a reload without storing the week.
- Sessions are known only as `session_confirmations.happened`, with the slot in that day's `day_proposals` row. A workout that was not proposed cannot be recorded.
- A training day always renders three videos. The map can also answer with rest (M1, M2), which the dashboard cannot show.
- Today's answer does not depend on past sessions, so `get-today.test.ts` requires it to stay intact when `session_confirmations` cannot be read. This change makes it depend on them.

## Desired End State

- A person can log one workout of their own per day, for today or any of the previous 6 days, and can replace or remove it.
- Today and the coming days follow `context/foundation/coaching-week-spec.md` for everything recorded. A day that differs from the usual plan says so.
- When the map advises rest, the person sees why, with light videos still on offer.
- Intense sessions unlock by the number of earlier weeks with a session.
- If past sessions cannot be read, the app never shows a guessed plan.
- Verified by the spec's fixtures, endpoint and dashboard tests, `rls-check`, and a `smoke` step in which logging a workout changes today's session and removing it changes it back.

### Key Discoveries:

- The answer for a day is a pure function of the profile, `w` and the recorded history (spec, "Plan and recompute"). Nothing about the week needs storing; only today's videos do.
- `answer(d)` uses the latest deviation strictly before `d` (P3). Comparing recorded sessions with the recomputed answer also covers a survey edited mid-week: a session done under the old template then differs from the new one and becomes the anchor.
- Runs look back across Sunday to Monday (D3), so the current week's sessions are not enough.
- Supabase returns at most 1000 rows per read. Reading newest first keeps the result correct: only the oldest dates could be cut, and no rule tells weeks beyond 5 apart.
- With adjacent intense days today and tomorrow, T2 always puts `S-I` on today, for every weekday. Strength logged yesterday then turns today into `C-I` (M3). This gives `smoke` a reshape it can check on any date.

## What We're NOT Doing

- No moved or one-off sessions and no highlighted path on unplanned days (S-06). An own workout on an unplanned day is recorded, but that day still shows the existing rest card.
- No second session on one day. An own workout replaces that day's proposed session.
- No plan change because a day was missed, apart from decision D9 below.
- No stored week plan and no stored progression week.
- No reason per rule: one general line covers every reshaped session.
- No duration, title, link or notes on an own workout.
- No logging for future days or for days more than 6 days ago.
- No database rule for the 7-day window. The app enforces it, as with session answers.

## Implementation Approach

Port the reference rules into pure functions and lock them to the fixtures. Build the history from two sources: confirmed proposals (origin `planned`) and own workouts (origin `own`). `getToday` derives the whole week from that history, then reuses today's row logic for the videos. The form is plain HTML that posts and redirects, like the session question.

### Approved decisions

| #   | Decision        | Choice                                                                                                                          |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Scope           | S-04 and S-05 in one change                                                                                                     |
| D2  | Log window      | Today and the previous 6 local dates                                                                                            |
| D3  | Same day        | The own workout is that day's session, whatever was proposed or answered. The app does not ask about that day, nor an older one |
| D4  | Correction      | Logging the day again replaces the entry; it can also be removed. Both only within D2                                           |
| D5  | Today logged    | The logged workout and the next planned session replace the videos. Removing the entry brings the videos back                   |
| D6  | Explanation     | One general line when today's session differs from the usual plan                                                               |
| D7  | Week number     | Calculated from all recorded sessions and applied at once, also when a late answer changes it mid-week                          |
| D8  | Unreadable past | Show today's stored videos if they are still valid, otherwise the load error. Hide the week strip and the "Next up" sentence    |
| D9  | Answered "No"   | That day breaks a run of consecutive days. Every other missed-day rule stays                                                    |

### What each day of the strip shows

The first matching row wins.

| Day    | Situation                                         | Slot shown                                                       | Mark       |
| ------ | ------------------------------------------------- | ---------------------------------------------------------------- | ---------- |
| Past   | Own workout                                       | The logged slot                                                  | `Done`     |
| Past   | Stored proposal advising rest, not answered "yes" | `Rest`                                                           | none       |
| Past   | Anything else                                     | As in S-03, using that day's `answer(d)` instead of the template | As in S-03 |
| Today  | Own workout                                       | The logged slot                                                  | `Done`     |
| Today  | Otherwise                                         | Today's answer, `Rest` if it is rest                             | none       |
| Coming | Any                                               | That day's answer, `Rest` if it is rest or not a training day    | none       |

### Approved copy

Render exactly these strings. Weekday names come from `WEEKDAY_NAMES` and slots from `slotLine`. Existing strings keep their wording. Anything else must be proposed and approved first (`context/foundation/lessons.md`).

| Where                                | Text                                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reshaped session                     | `Adjusted to your recent sessions.`                                                                                                                   |
| Rest, `off_plan_run_intense`         | `Three or more training days in a row, including an intense one. Take today to recover.`                                                              |
| Rest, `off_plan_run_long`            | `Four or more training days in a row. Take today to recover.`                                                                                         |
| Above the light videos               | `If you still want to move, try something light:`                                                                                                     |
| Today logged                         | `Done for today` · `You logged: {slot}.` · `Next up: {Weekday} — {slot}.`                                                                             |
| Form                                 | `Log your own workout` · `Day` (`Today`, `{Weekday}`) · `Type` (`Cardio`, `Strength`) · `Intensity` (`Light`, `Moderate`, `Intense`) · `Save workout` |
| Form note                            | `One workout per day. Logging a day again replaces it, and it counts instead of that day's proposed session.`                                         |
| Entries                              | `Your logged workouts` · `{Weekday}: {slot}` · `Remove` (accessible name `Remove {Weekday}'s workout`)                                                |
| Save not confirmed                   | `We couldn't confirm that your workout was saved. Check it below and try again.`                                                                      |
| Removal not confirmed                | `We couldn't confirm that your workout was removed. Check below and try again.`                                                                       |
| Unreadable request, or a failed read | `We couldn't process that, so nothing was changed. Try again.`                                                                                        |
| Day outside the window               | `You can only log workouts for today and the last 6 days, so nothing was changed.`                                                                    |
| Signed out                           | `You're signed out, so nothing was changed. Sign in, then try again.`                                                                                 |
| Sign-in check failed                 | `We couldn't check your sign-in, so nothing was changed. Wait a moment, then open your dashboard again.`                                              |

The advised-rest screen uses the existing heading `Rest day`. With D8, the rest card shows only its existing first sentence, `Today isn't one of your training days.`

## Critical Implementation Details

- **History before display.** An own workout dated today must not change today's own answer: the map reads only sessions before the day it answers. It does affect the days after today.
- **"No" is still simulated.** A day answered "no" stays an assumed session for weekly counts and for the rules about yesterday (P8). It only stops counting in `run(d)` and `cs(d)`.
- **Rollback safety.** The Worker before this change updates a row's slot without knowing `rest_reason`. Do not add a constraint that ties `rest_reason` to a slot, or a rollback would break today's write.

## Phase 1: Coaching engine

### Overview

All missing rules as pure functions, proved against the fixtures. No visible change.

### Changes Required:

#### 1. Spec amendment

**File**: `context/foundation/coaching-week-spec.md`, `context/foundation/coaching-week-fixtures.json`, `scripts/week-check.mjs`

**Intent**: Record D9 as a rule, so the spec, the checker and the app agree.

**Contract**: A new rule P10 defines a _declined day_: a planned day whose session the person said did not happen, and which has no recorded session. It is not a session day for `run(d)` or `cs(d)`; every other rule still assumes it done. Fixture inputs gain an optional `declined` list of dates. New cases cover:

- Own workouts on Saturday and Sunday, Monday declined → Tuesday is not rest.
- The same history with Monday unanswered → Tuesday is rest (`off_plan_run_intense`).
- Monday declined in an otherwise followed week → every later answer is unchanged.

Bump the spec's `version` and `updated`. The checker's schema, reference implementation and rule coverage include P10.

#### 2. Map, recompute and progression week

**File**: `src/lib/services/coaching-week.ts`

**Intent**: Port M1–M12, P2–P5, P7, P10 and the week number from the reference implementation, typed and without a clock or database.

**Contract**:

- `DayAnswer` is `{ kind: "session"; slot }` or `{ kind: "rest"; reason; offer: "C-L" }`, with the two planned-day reason codes.
- `RecordedSession` is `{ date, slot, origin: "planned" | "own" }`. `moved` and `one_off` are left to S-06, but the off-plan test is one function that S-06 can extend.
- `weekPlan({ answers, w, sessions, declined, weekOf })` returns `answer(d)` for each weekday, or `null` for a day that is not planned. Each day uses its own anchor (P3).
- `progressionWeek(sessionDates, today)` returns 1 + the number of distinct Mon–Sun weeks before today's week that hold a session.
- `weekTemplate` stays as the base slots. `PROGRESSION_WEEK` is removed in Phase 4, when its last use goes.

#### 3. Tests

**File**: `src/lib/services/coaching-week.test.ts`

**Intent**: Lock the port to the spec, not to its own output.

**Contract**: Every `recompute` and `planned_day` fixture that uses only supported origins asserts exact equality. Skipped cases are listed by ID in the test, so a new one cannot be skipped unnoticed; the rules they cover get a hand-written case with `own` sessions. A followed week returns the template for all 210 choices (P9). `progressionWeek` covers an empty week, a Sunday and a Monday, and sessions in the current week.

### Success Criteria:

#### Automated Verification:

- `npm run week-check` passes with P10 and its cases
- `npm test` passes, including the fixture equality and the 210-template replay
- `npm run lint` passes with the engine changes
- `npx astro sync && npx astro check` reports no errors in the engine

#### Manual Verification:

- Disabling M3, M9 and P10 in the code one at a time makes a test fail each time, then restore them

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 2.

---

## Phase 2: Database

### Overview

Store own workouts, and remember why a stored day advised rest.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_create_own_workouts_and_add_rest_reason.sql`

**Intent**: One own workout per person per day (D3), and a rest reason that survives a reload. Follow the house style of `20261219204500_create_session_confirmations_and_freeze_past_proposals.sql`.

**Contract**:

- `public.own_workouts`: `user_id uuid not null` referencing `auth.users(id)` with `on delete cascade`, `local_date date not null`, `type public.workout_type not null`, `intensity public.workout_intensity not null`, `logged_at timestamptz not null default now()`, `created_at timestamptz not null default now()`; `primary key (user_id, local_date)`. No foreign key to `day_proposals`, because the day may have no proposal.
- RLS enabled straight after creation. `revoke all … from anon, authenticated`, then `grant select, insert, update, delete … to authenticated`. Policies: all four operations denied for `anon`; all four allowed on own rows for `authenticated`, with `with check` on writes. Comments on the table, columns and policies.
- `public.day_proposals` gains `rest_reason text null`, with a check that allows only `off_plan_run_intense` and `off_plan_run_long`. Null means a normal session.
- The commit contains only this file.

#### 2. Isolation check, report and types

**File**: `scripts/rls-check.mjs`, `scripts/rls-catalog.sql`, `src/db/database.types.ts`

**Intent**: Prove that nobody else can read, change or delete a person's workouts.

**Contract**: `own_workouts` is `personal`, with conflict key `user_id, local_date` and `ownerCanInsert: true`. A delete by another person affects zero rows. Own-row checks cover insert, read back, replace and delete. The `day_proposals` row includes `rest_reason`, and an unknown reason is refused by the constraint. `rls-catalog.sql` lists the new table. Types are regenerated with `npm run db:types`.

### Success Criteria:

#### Automated Verification:

- `npm run db:reset` applies every migration cleanly
- `npm run db:types` adds `own_workouts` and `rest_reason`, and a second run changes nothing
- `npm run rls-check` passes, including the owner's delete and the refused delete by another person
- `npm run lint` passes after the script changes
- The migration commit contains only the migration file

#### Manual Verification:

- Changing the `own_workouts` select and delete policies to `using (true)` in local Studio makes `rls-check` fail, and `npm run db:reset` restores them

**Implementation Note**: `npm run db:reset` deletes local accounts and data. After automated verification passes, pause for manual confirmation before Phase 3.

---

## Phase 3: Logging endpoint

### Overview

Save, replace and remove an own workout, and stop asking about a day that has one.

### Changes Required:

#### 1. Service and endpoint

**File**: `src/lib/services/own-workout.ts`, `src/pages/api/own-workout.ts`, `src/lib/copy.ts`

**Intent**: Change one day's entry inside the log window, and report only what the database confirmed.

**Contract**:

- `POST /api/own-workout` takes `action` (`save` or `remove`) and `local_date`, plus `type` and `intensity` for `save`. Every outcome is a redirect.
- Order: client configured → signed in → form readable and valid → read `profiles.timezone` → date within D2 → write.
- `save` upserts on `user_id, local_date` with a new `logged_at`. It succeeds only when the returned row holds the submitted values.
- `remove` deletes by `user_id` and `local_date` and returns the deleted rows. An empty list is also success: the entry is already gone. A missing reply is not.
- Success redirects to `/dashboard`. Failures follow `src/pages/api/session-confirmation.ts`: `/dashboard?error=`, or `/auth/signin?error=` when signed out, when the sign-in check failed or when Supabase is not configured.
- An unconfirmed write logs only the status and error code. The route handles signed-out people itself, so it is not added to `PROTECTED_ROUTES`.
- The log window reuses `SESSION_LOOKBACK_DAYS`.

#### 2. Session question

**File**: `src/lib/services/session-confirmation.ts`

**Intent**: Apply D3 to the yes/no question.

**Contract**: If the latest proposed day has an own workout, there is no previous session to ask about, and no older day is asked about instead. `saveSessionAnswer` reads that day's own workout and refuses the answer as `not_askable` when there is one. A failed read gives `read_failed`.

#### 3. Tests

**File**: `src/lib/services/own-workout.test.ts`, `src/pages/api/_own-workout.test.ts`, `src/pages/api/_session-confirmation.test.ts`, `src/lib/services/session-confirmation.test.ts`

**Intent**: Follow `context/foundation/test-plan.md` §6.5.

**Contract**:

- The window: today and 6 days ago are accepted; tomorrow and 7 days ago are refused with no write. The person's stored time zone decides what "today" is.
- The whole body of a save, and the person's id and date in the filters of a removal.
- An unknown action, type or intensity and an invalid date are refused with no write.
- For both actions, a 500, a network failure, a timeout and an empty reply are never reported as success. Removing an entry that is already gone succeeds.
- A signed-out person and a failed sign-in check, through the real middleware, send no database request.
- An answer for a day with an own workout is refused with no write.

### Success Criteria:

#### Automated Verification:

- `npm test` passes, including the endpoint and session-question tests
- `npm run lint` passes with the endpoint
- `npx astro check` reports no errors in the endpoint

#### Manual Verification:

- Removing the window check from the endpoint makes a test fail, then restore it

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 4.

---

## Phase 4: Dashboard data

### Overview

`getToday` derives the week from what was recorded.

### Changes Required:

#### 1. Recorded history

**File**: `src/lib/services/recorded-sessions.ts`

**Intent**: One place that turns stored rows into the engine's input.

**Contract**: A pure function takes proposals, answers and own workouts, and returns the sessions, the declined dates and all dates with a session.

- An own workout gives one `own` session and overrides that day's answer (D3).
- A "yes" gives a `planned` session with the stored proposal's slot. A "yes" older than the 28-day proposal history counts only as a session date.
- A "no" without an own workout gives a declined date.
- An unanswered proposal gives nothing. Rows dated after today are ignored.

#### 2. Today's result

**File**: `src/lib/services/todays-pick.ts`, `src/lib/services/session-confirmation.ts`, `src/types.ts`

**Intent**: Replace the template with the reshaped week, and add the rest and logged states.

**Contract**:

- All answers and own workouts up to today are read newest first, in parallel with the existing reads, and filtered by `user_id`. A rest day still never reads the catalogue.
- `w` comes from `progressionWeek`, and the week from `weekPlan`. `PROGRESSION_WEEK` is removed.
- `TodayResult` gains `logged` (slot, next session) and `advised_rest` (reason, light videos), both with the week and past data. `training_day` gains `adjusted`, true when today's answer differs from its base slot.
- `logged` applies on any day with an own workout. It needs no videos, so a failed catalogue read does not affect it, and it writes no proposal.
- Advised rest stores a `C-L` row with its `rest_reason`. `todayRowAction` also rebuilds a row whose `rest_reason` differs from today's answer. The next day's question works for it as for any other proposal.
- The next session is the first coming day whose answer is a session. Beyond Sunday it comes from next week's plan (P7), with the rest of this week assumed done, and with the week number that next week will have from the sessions recorded so far.
- The strip data follows "What each day of the strip shows".
- D8: if proposals, answers or own workouts cannot be read, `past` is `unavailable`, and `week` and the next session are absent. A training day then uses today's stored row, including its `rest_reason`, only if the survey is not newer and every video is still usable for the row's own slot. Otherwise the result is `error`. No proposal is written in this state. A failed `day_proposals` read on a training day stays `error`.

#### 3. Tests

**File**: `src/lib/services/recorded-sessions.test.ts`, `src/lib/services/get-today.test.ts`, `src/lib/services/todays-pick.test.ts`, `src/lib/services/session-confirmation.test.ts`

**Intent**: Prove the reshaping through the real client and the fake `fetch`.

**Contract**:

- Strength logged yesterday turns today's `S-I` into cardio, rebuilds the row and sets `adjusted`. A second load keeps the row.
- The entry removed: today's original slot returns.
- Yesterday answered "yes", "no" or not at all in a followed week: today does not change.
- A workout logged for today leaves today's row unwritten and changes a later day.
- Sunday's own workout affects Monday. On a Sunday, the next session comes from next week's plan.
- A late "yes" for last week raises `w` at once, and correcting it to "no" lowers it again.
- A survey edited mid-week keeps the sessions already done in the balance.
- Advised rest: the stored row, its reason, the light videos and a reload. Following a "no", no rest (D9).
- D8 for each failed read, on a training day with a valid row, with an outdated row and without a row, and on a rest day. No write is sent.
- One test for each new row of the strip table.
- The existing S-03 test that keeps today's answer intact is replaced by the D8 cases.

### Success Criteria:

#### Automated Verification:

- `npm test` passes, including the reshaping, rest and unreadable-past tests
- `npm run lint` passes with the dashboard data
- `npx astro check` reports no errors in the dashboard data
- `npm run week-check` still passes

#### Manual Verification:

- Passing an empty history to `weekPlan` inside `getToday` makes the reshaping tests fail, then restore it

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 5.

---

## Phase 5: Dashboard UI

### Overview

The form, the new states, and a walkthrough on a real database.

### Changes Required:

#### 1. Log form and entries

**File**: `src/components/today/OwnWorkout.astro`, `src/components/today/TodayPlan.astro`

**Intent**: Let people log, replace and remove a workout from the dashboard.

**Contract**:

- A plain form that posts to `/api/own-workout` and works without JavaScript. It sits below today's section and above the week strip. The day list starts with `Today`, then the previous 6 weekdays, newest first; each value is the ISO date.
- Type and intensity are labelled radio groups with no preselected value, and both are required.
- The entries of the last 7 days are listed with a `Remove` button each. The list is hidden when there are none or when past sessions are unavailable.
- The form stays available when past sessions are unavailable, because the endpoint checks the date itself.

#### 2. Today's states

**File**: `src/components/today/TodayPlan.astro`, `src/components/today/WeekStrip.astro`, `src/pages/dashboard.astro`

**Intent**: Show a logged day, advised rest, the adjusted line and the unavailable state.

**Contract**: Each state uses only the approved copy. Advised rest shows up to three light videos, none highlighted as the day's pick. The strip shows `Rest` for a rest answer, and is not rendered when the week is absent. Marks stay text, so meaning never depends on colour. Classes use `cn()` and the existing card style.

#### 3. Smoke walkthrough

**File**: `scripts/smoke.mjs`

**Intent**: Prove log, reshape, reload and removal on any date.

**Contract**: After the session steps and before sign-out:

1. Save a survey for a regularly active person whose intense days are today and tomorrow. The dashboard shows `Strength · intense` for today.
2. Log moderate strength for yesterday, using a date read from the form. The dashboard shows `Cardio · intense`, the adjusted line and three videos, and the same videos after a reload.
3. Remove the entry. `Strength · intense` returns and the adjusted line is gone.
4. Log a workout for today. `Done for today` replaces the videos. Remove it, and the videos return.
5. Submit a date 30 days ago. It is refused with the approved message and no entry appears.

### Success Criteria:

#### Automated Verification:

- `npm run lint` passes with the dashboard changes
- `npx astro check` reports no errors in the dashboard components
- `npm test` passes after the dashboard changes
- `npm run build` succeeds
- `BASE_URL=http://localhost:4321 npm run smoke` passes against a local preview with the new steps
- `npm run rls-check` still passes

#### Manual Verification:

- Logging, replacing and removing a workout work with the keyboard only, and the result survives a reload
- The strip shows the reshaped days, and past days do not change except the one that was logged
- Advised rest shows its reason and light videos, reached by logging Saturday and Sunday or an equivalent run
- With `own_workouts` made unreadable locally, the dashboard shows the stored videos, the approved line and no week strip
- At 375 px width, the form, the entries and the strip stay readable with no horizontal scrolling
- The dashboard appears within 2 seconds on `npm run preview`
- Only approved copy appears

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 6.

---

## Phase 6: Release and handover

### Overview

Update production and the docs, and close S-05 together with S-04.

### Changes Required:

#### 1. Documentation

**File**: `AGENTS.md`, `context/foundation/test-plan.md`

**Intent**: Describe the new checks and record the known gaps.

**Contract**: AGENTS.md §Testing mentions the log-and-reshape steps in `smoke`, the fixture tests for the map, and the new table in `rls-check`. Test-plan.md §6.6 gains a "Week reshaping" note with these gaps: the app, not the database, enforces the log window; a double training day cannot be recorded; runs are judged on 28 days of confirmed sessions.

#### 2. Roadmap

**File**: `context/foundation/roadmap.md`

**Intent**: Show that S-05 shipped here, and tell S-06 what it can build on.

**Contract**: S-05 is marked `done`, with a `## Done` entry that names `week-reshaping` as the change that delivered it, because `/10x-archive` closes only S-04. S-06's Risk text notes that the off-plan test and `weekPlan` need the `moved` and `one_off` origins and released days (P6), and that own workouts on unplanned days are already recorded.

#### 3. Production migration and record

**File**: `supabase/production-migrations.json`

**Intent**: Follow `context/foundation/test-plan.md` §6.4. An agent stops and asks; a human runs `npm run db:push`.

**Contract**: `npm run migration-check` names only the new migration before the push and passes after it. `npm run migration-record` then updates the file, which is committed separately from the migration.

#### 4. Release

**File**: none

**Intent**: Follow `README.md`, "Releasing a commit": push the commit to a branch, wait for `ci` and `smoke`, then ask the user before pushing the same commit to `main`.

**Contract**: Production runs the released commit.

### Success Criteria:

#### Automated Verification:

- `npm run migration-check` passes after the production push
- `npm run release-build` passes, including the migration record check
- CI jobs `ci` and `smoke` pass for the release commit

#### Manual Verification:

- The user approves and runs `npm run db:push`
- The user approves the push to `main`, and "Workers Builds: home-fit" succeeds
- In production, a person logs a workout, sees a later or current day change, and finds the same plan after a reload

---

## Testing Strategy

### Unit Tests:

- Every supported fixture, the 210-template replay and the week number.
- The log window on both sides, and the history built from each kind of row.

### Integration Tests:

- `getToday` and the endpoint with the real Supabase client and the fake `fetch`.
- `rls-check` for isolation, including delete.
- `smoke` for log, reshape, reload and removal on a real database.

### Manual Testing Steps:

1. Complete the survey with today and tomorrow as the intense days, and open the dashboard.
2. Log moderate strength for yesterday and check that today changes to cardio.
3. Reload, then remove the entry and check that today changes back.
4. Log workouts on the days before today until rest is advised.
5. Log a workout for today and check the strip for the coming days.

## Performance Considerations

A training day makes four reads in parallel after the profile, one more than today. A rest day makes three. The history tables hold at most one row per person per day and are read by primary key, so the PRD's 2 seconds are not at risk.

## Migration Notes

Both schema changes only add, so the migration is applied before the code is released and the current Worker keeps working. No backfill is needed. People who already have confirmed sessions may see their week number rise when this ships, which can unlock intense sessions. Schema mistakes are corrected with another migration.

## References

- Roadmap: `context/foundation/roadmap.md` §S-04, §S-05 and §S-06
- PRD: `context/foundation/prd.md` US-02, FR-002, FR-009, FR-010, §Non-Goals
- Rules: `context/foundation/coaching-week-spec.md` (M1–M12, P1–P9, D7, D9)
- Fixtures and reference implementation: `context/foundation/coaching-week-fixtures.json`, `scripts/week-check.mjs`
- S-03 decisions and marks: `context/archive/2026-12-19-session-confirmation/plan.md`
- Similar endpoint: `src/pages/api/session-confirmation.ts`
- Test patterns and release order: `context/foundation/test-plan.md` §6.2–§6.5
- Lessons: `context/foundation/lessons.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Coaching engine

#### Automated

- [x] 1.1 `npm run week-check` passes with P10 and its cases — fa6d7ee
- [x] 1.2 `npm test` passes, including the fixture equality and the 210-template replay — fa6d7ee
- [x] 1.3 `npm run lint` passes with the engine changes — fa6d7ee
- [x] 1.4 `npx astro sync && npx astro check` reports no errors in the engine — fa6d7ee

#### Manual

- [x] 1.5 Disabling M3, M9 and P10 in the code one at a time makes a test fail each time, then restore them — fa6d7ee

### Phase 2: Database

#### Automated

- [x] 2.1 `npm run db:reset` applies every migration cleanly — 9156d21
- [x] 2.2 `npm run db:types` adds `own_workouts` and `rest_reason`, and a second run changes nothing — 9156d21
- [x] 2.3 `npm run rls-check` passes, including the owner's delete and the refused delete by another person — 9156d21
- [x] 2.4 `npm run lint` passes after the script changes — 9156d21
- [x] 2.5 The migration commit contains only the migration file — e9cb39d

#### Manual

- [x] 2.6 Changing the `own_workouts` select and delete policies to `using (true)` in local Studio makes `rls-check` fail, and `npm run db:reset` restores them — 9156d21

### Phase 3: Logging endpoint

#### Automated

- [x] 3.1 `npm test` passes, including the endpoint and session-question tests — fb41b3b
- [x] 3.2 `npm run lint` passes with the endpoint — fb41b3b
- [x] 3.3 `npx astro check` reports no errors in the endpoint — fb41b3b

#### Manual

- [x] 3.4 Removing the window check from the endpoint makes a test fail, then restore it — fb41b3b

### Phase 4: Dashboard data

#### Automated

- [x] 4.1 `npm test` passes, including the reshaping, rest and unreadable-past tests — 12192fb
- [x] 4.2 `npm run lint` passes with the dashboard data — 12192fb
- [x] 4.3 `npx astro check` reports no errors in the dashboard data — 12192fb
- [x] 4.4 `npm run week-check` still passes — 12192fb

#### Manual

- [x] 4.5 Passing an empty history to `weekPlan` inside `getToday` makes the reshaping tests fail, then restore it — 12192fb

### Phase 5: Dashboard UI

#### Automated

- [x] 5.1 `npm run lint` passes with the dashboard changes — c2583fb
- [x] 5.2 `npx astro check` reports no errors in the dashboard components — c2583fb
- [x] 5.3 `npm test` passes after the dashboard changes — c2583fb
- [x] 5.4 `npm run build` succeeds — c2583fb
- [x] 5.5 `BASE_URL=http://localhost:4321 npm run smoke` passes against a local preview with the new steps — c2583fb
- [x] 5.6 `npm run rls-check` still passes — c2583fb

#### Manual

- [x] 5.7 Logging, replacing and removing a workout work with the keyboard only, and the result survives a reload — c2583fb
- [x] 5.8 The strip shows the reshaped days, and past days do not change except the one that was logged — c2583fb
- [x] 5.9 Advised rest shows its reason and light videos, reached by logging Saturday and Sunday or an equivalent run — c2583fb
- [x] 5.10 With `own_workouts` made unreadable locally, the dashboard shows the stored videos, the approved line and no week strip — c2583fb
- [x] 5.11 At 375 px width, the form, the entries and the strip stay readable with no horizontal scrolling — c2583fb
- [x] 5.12 The dashboard appears within 2 seconds on `npm run preview` — c2583fb
- [x] 5.13 Only approved copy appears — c2583fb

### Phase 6: Release and handover

#### Automated

- [x] 6.1 `npm run migration-check` passes after the production push — 898939a
- [x] 6.2 `npm run release-build` passes, including the migration record check — 898939a
- [x] 6.3 CI jobs `ci` and `smoke` pass for the release commit — 898939a

#### Manual

- [x] 6.4 The user approves and runs `npm run db:push` — 898939a
- [x] 6.5 The user approves the push to `main`, and "Workers Builds: home-fit" succeeds — 898939a
- [x] 6.6 In production, a person logs a workout, sees a later or current day change, and finds the same plan after a reload — 898939a
