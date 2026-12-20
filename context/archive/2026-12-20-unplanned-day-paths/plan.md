# Unplanned Day Paths Implementation Plan

## Overview

S-06: on a day the person did not plan to train, the dashboard recommends one of three paths (move a later session to today, do an extra session, or rest) and keeps the others open. A chosen path counts in the week's balance like any other session and reshapes the days after it.

## Current State Analysis

- `context/foundation/coaching-week-spec.md` already decides the recommendation (U1–U7) and what a move does (P6). `scripts/week-check.mjs` holds a reference implementation, checked against `context/foundation/coaching-week-fixtures.json`.
- `src/lib/services/coaching-week.ts` has no U rules. `RecordedSession.origin` is only `planned` or `own`, and no day can be released. `coaching-week.test.ts` skips fixtures with a `moved` or `one_off` session, and never reads the `unplanned_day` cases.
- `getToday` (`src/lib/services/todays-pick.ts`) returns `rest_day` on any day outside `training_days` and does not read the catalogue there. On a training day whose plan is empty it returns an error, which a released day would now trigger.
- `day_proposals` holds one row per person and day, with the slot and up to three videos. It cannot say how the session came about. Owners cannot delete a row.
- The question about the previous session (`askableDate`, `saveSessionAnswer`) works on any `day_proposals` row, so it needs no change to ask about a chosen path.

## Desired End State

- On an unplanned day without a logged workout, the person sees three paths with exactly one labelled as recommended. If no session can be moved, the move states why and has no button.
- Choosing a move or an extra session shows up to three videos with one highlighted, reshapes the coming days at once, and survives a reload. It can be undone the same day.
- A move frees its source day. If the move is answered "no", left unanswered until a newer day is asked about, or replaced by an own workout, the source day is planned again.
- The next visit asks about the chosen session like any other.
- If past sessions cannot be read, the app shows no recommendation instead of a guess.
- Verified by all spec fixtures without skips, service and endpoint tests, `rls-check`, and `smoke` steps that choose and undo on an unplanned day.

### Key Discoveries:

- A release can be derived from the history: a day is released when a counted `moved` session names it. Dropping that session from the history restores the day, so D2, D5 and D6 need no code or stored state of their own.
- `recordedHistory` already ignores an unanswered day once a newer day is asked about, and already lets an own workout replace a proposal (`src/lib/services/recorded-sessions.ts`).
- `weekPlan` uses the latest deviation strictly before a day (P3). Any session on an unplanned day is a deviation (P2b), so a chosen session for today reshapes tomorrow without special handling.
- `pastSessions` takes the slot of an unopened past day from the week's plan. A released day is `null` there, so it shows `Rest` without a mark, as D9 requires.
- The Worker in production writes `day_proposals` without naming the new columns. Their defaults must therefore describe a planned session.

## What We're NOT Doing

- No choice between several movable sessions. The app offers the one that the rules select.
- No move that breaks H1–H3, not even with a warning.
- No stored "rest" choice and no button for it.
- No videos before a path is chosen.
- No "Moved to" label in the week strip.
- No moves from or to another week, and no choice for a day other than today.
- No second session on one day.
- No special treatment of an unanswered move: silence is not a "yes".
- No change to the three existing answers on a planned day.

## Implementation Approach

Extend the pure engine first and lock it to the fixtures. Store a chosen path as today's `day_proposals` row with an origin and, for a move, its source day. `getToday` and the new endpoint share one function that derives the day, so the endpoint can only accept what the dashboard would offer. The UI is plain forms that post and redirect, like the session question and own workouts.

### Approved decisions

| #   | Decision          | Choice                                                                                                                                                          |
| --- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Counts when       | Choosing reshapes the week at once, and the session counts as done until the next visit's question is answered                                                  |
| D2  | Skipped move      | Answered "no": the move is cancelled and the source day is planned again                                                                                        |
| D3  | Undo              | Until the end of the same local day, back to the three paths                                                                                                    |
| D4  | Movable sessions  | One: the session U4 selects among the legal candidates of U3, also when rest is recommended. With no candidate, the move is not offered and the reason is shown |
| D5  | Unanswered choice | As for a planned session: once a newer day is asked about, it is not recorded, so the source day is planned again                                               |
| D6  | Own workout       | Logged for the same day, it is that day's session and cancels the move. Removing it restores the move                                                           |
| D7  | Videos            | Only after a move or an extra session is chosen                                                                                                                 |
| D8  | Rest              | Shown with its reason. No button and nothing stored                                                                                                             |
| D9  | Released day      | Shows `Rest` in the week strip. When it becomes today, it offers the paths like any unplanned day                                                               |
| D10 | Storage           | Two columns on `day_proposals`. The owner may delete only a recent row whose origin is a chosen path                                                            |

### What the dashboard shows today

The first matching row wins. "Planned" means that the weekday is in `training_days` and no counted session from an earlier day released it.

| Situation                                       | Shown                                                      |
| ----------------------------------------------- | ---------------------------------------------------------- |
| Own workout logged today                        | `Done for today`, as now                                   |
| Past unreadable, today's row is a chosen path   | The stored videos if still valid, otherwise the load error |
| Past unreadable, weekday not in `training_days` | The rest card without paths or `Next up`                   |
| Past unreadable, weekday in `training_days`     | As now                                                     |
| Planned                                         | The planned session or advised rest, as now                |
| Unplanned, today's row is a chosen path         | The chosen session with its videos and the undo button     |
| Unplanned, no chosen path                       | The three paths                                            |

A chosen row on a day that is planned again is ignored and rebuilt as a planned row. This happens when the person answers "no" to the move that had released today, or makes today a training day in the survey.

### Approved copy

Render exactly these strings. Weekday names come from `WEEKDAY_NAMES` and slots from `slotLine`. Anything else must be proposed and approved first (`context/foundation/lessons.md`).

| Where                        | Text                                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Labels                       | `Recommended` · `Other options`                                                                           |
| Intro, today was released    | `You moved today's session to {Weekday}.`                                                                 |
| Move                         | `Move {Weekday}'s session to today` · `{slot}. {Weekday} becomes a rest day.` · button `Move it to today` |
| One-off                      | `Do an extra session` · `{slot}. It doesn't use up a planned day.` · button `Choose extra session`        |
| Rest, not recommended        | `Rest today` · `Your plan stays as it is.`                                                                |
| Rest, `after_intense`        | `Yesterday's session was intense. Take today to recover.`                                                 |
| Rest, `run_before_today`     | `You've trained at least three days in a row. Take today to recover.`                                     |
| Rest, `gate_week_recovery`   | `You trained yesterday and are still building up to regular training. Take today to recover.`             |
| Rest, `weekly_cap`           | `You already have at least six sessions this week. Take today to recover.`                                |
| Move, no later session       | `There's no later session to move this week.`                                                             |
| Move, no legal session       | `None of this week's later sessions is a good fit for today.`                                             |
| After choosing               | `Moved from {Weekday}.` or `Extra session.` · button `Change my choice`                                   |
| Offer no longer valid        | `Your options for today have changed, so nothing was saved. Choose again below.`                          |
| Choice or undo not confirmed | `We couldn't confirm that your choice was saved. Check it below and try again.`                           |

When rest is recommended, its title is also `Rest today`. When the move cannot be offered, its line appears under `Other options` without a title or button. The existing strings `Rest day`, `Today isn't one of your training days.` and `Next up: …` stay. On a released day, the intro replaces `Today isn't one of your training days.` Unreadable requests, failed reads, signed-out people and failed sign-in checks use the existing `WORKOUT_NOT_PROCESSED`, `WORKOUT_SIGNED_OUT` and `WORKOUT_AUTH_CHECK_FAILED` texts, whose wording is neutral.

## Critical Implementation Details

- **Order of derivation.** First derive the week without today's chosen row, to learn whether today is planned and what can be offered. Add the chosen session only if today is unplanned. Adding it first would let a stale choice decide its own validity.
- **Rollback safety.** The previous Worker rewrites type, intensity and videos without knowing the new columns. No constraint may tie `origin` to a slot or to `rest_reason`.
- **A leftover planned row.** Today can hold a `planned` row and still be unplanned, for example after a late "yes" to a move. Choosing a path must update that row, not only insert.

## Phase 1: Coaching rules

### Overview

Moved and one-off sessions, released days and the recommendation as pure functions, proved against every fixture. No visible change.

### Changes Required:

#### 1. Spec version 4

**File**: `context/foundation/coaching-week-spec.md`, `context/foundation/coaching-week-fixtures.json`, `scripts/week-check.mjs`

**Intent**: Record the decisions that the spec leaves open, so the spec and the app agree.

**Contract**: P8 gains: a chosen move or one-off counts as done from the moment it is chosen until it is answered; once it is no longer asked about without an answer, it is not recorded. P6 gains: the release lasts only while the moved session counts, so a "no" or an own workout on that day restores the source day. U7 narrows: the app offers the one session U4 selects; when U3 yields no candidate, the move is unavailable and the app says why. The one-off offered beside another highlight uses the U5 slot. Bump `version`, `updated`, the fixtures' `spec_version` and the checker's `SPEC_VERSION`, and add a "Version 4" entry. Expected fixture answers do not change.

#### 2. Moved and one-off sessions in the plan

**File**: `src/lib/services/coaching-week.ts`

**Intent**: Support P2b and P6, so a chosen session reshapes the week and a moved session frees its source day.

**Contract**: `RecordedSession` becomes a union: origin `planned`, `own` or `one_off`, or origin `moved` with a required `movedFrom` date. A planned day is a training weekday that no session dated on or before it names as `movedFrom`. `weekPlan`, the off-plan test, `later(d)` and `cap_S` use that definition. A released day is `null` in the plan. `moved` and `one_off` are always off-plan.

#### 3. The recommendation

**File**: `src/lib/services/coaching-week.ts`

**Intent**: Port U1–U6 and return what the dashboard needs for all three paths, not only the highlighted one.

**Contract**: A pure function takes the same input as `weekPlan` plus today's date, and returns:

- `highlight`: `move`, `one_off` or `rest`, with the reason for `rest` (`after_intense`, `run_before_today`, `gate_week_recovery`, `weekly_cap`);
- `move`: the source date and slot that U4 selects, or why there is none (`none_left` when no later planned day of the week has a session, `none_legal` when U3 rejects all of them);
- `oneOffSlot`: the U5 slot.

The unplanned-day reasons are a type separate from `RestReason`, because they are never stored. `Gate` gains the gate-week flag (G1).

#### 4. Tests

**File**: `src/lib/services/coaching-week.test.ts`

**Intent**: Remove the skips and cover what the fixtures do not.

**Contract**: Every `recompute`, `planned_day` and `unplanned_day` fixture runs, and the filter that skipped unsupported origins is gone. Added cases: the move offered while rest is highlighted; `none_left` on a Sunday; `none_legal`; a released day treated as unplanned; the source day planned again once the moved session is removed from the history.

### Success Criteria:

#### Automated Verification:

- `npm run week-check` passes with spec version 4
- `npx vitest run src/lib/services/coaching-week.test.ts` passes with no skipped fixture
- `npx astro check` and `npm run lint` pass

#### Manual Verification:

- Breaking the release rule and the U4 preference, one at a time, makes a test fail; both are restored

**Implementation Note**: After completing this phase and all automated verification passes, run the manual checks with tools where possible and report them before starting the next phase.

---

## Phase 2: Database

### Overview

Store how a day's session came about, and let the owner undo a chosen path.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<timestamp>_add_proposal_origin_and_undo.sql`

**Intent**: Add the origin and the source day, and allow a narrow delete. The migration is committed on its own (`context/foundation/lessons.md`).

**Contract**: On `public.day_proposals`:

- `origin text not null default 'planned'`, one of `planned`, `moved`, `one_off`;
- `moved_from date null`, set exactly when `origin` is `moved`;
- `moved_from` is a later day of the same Mon–Sun week: 1 to 6 days after `local_date`, with a greater ISO weekday;
- `authenticated` gains the DELETE grant. `day_proposals_authenticated_delete_denied` is replaced by a policy that allows a delete only when the row belongs to the person, `local_date` is within one day of the current UTC date, and `origin` is not `planned`. `anon` stays denied.

Named constraints and column, table and policy comments follow the existing migrations. The table comment no longer says that rows are never deleted.

#### 2. Generated types

**File**: `src/db/database.types.ts`

**Intent**: Regenerate with `npm run db:types`; never edit by hand.

**Contract**: `day_proposals` includes both columns.

#### 3. Isolation check

**File**: `scripts/rls-check.mjs`

**Intent**: Prove that the new delete is as narrow as intended.

**Contract**: For `day_proposals`, another person's delete is now refused as `zeroRows`. The stored row used for that attempt has a chosen origin, so only the ownership rule can protect it. Owner checks: a `planned` row cannot be deleted and stays stored; a chosen row can. Constraint checks: an unknown origin, a move without a source day, a source day without a move, and a source day that is earlier or in another week. Choose the dates for the last check so that it works on any weekday.

### Success Criteria:

#### Automated Verification:

- `npm run db:reset` applies every migration
- `npm run rls-check` passes
- `npm run catalogue-check` passes
- `npx astro check` and `npm test` pass with the regenerated types

#### Manual Verification:

- Removing the owner condition and then the origin condition from the delete policy in local Studio makes `rls-check` fail each time; `npm run db:reset` restores it

**Implementation Note**: `npm run db:reset` deletes local accounts and data. Do not run `npm run db:push`; that is Phase 6.

---

## Phase 3: Dashboard data

### Overview

`getToday` returns the paths on an unplanned day and the videos of a chosen session. The history understands chosen sessions.

### Changes Required:

#### 1. Recorded history

**File**: `src/lib/services/recorded-sessions.ts`, `src/lib/services/session-confirmation.ts`

**Intent**: Carry the origin and source day from the stored row into the coaching rules.

**Contract**: `ProposedDay` includes `origin` and `moved_from`. Confirmed and pending sessions keep the stored origin. Today's chosen session can be added as done, but it does not count as a date for the progression week until it is confirmed. "No", a missing answer and an own workout need no new branch; tests fix D2, D5 and D6.

#### 2. Deriving the day

**File**: `src/lib/services/todays-pick.ts`

**Intent**: Decide what today is, following the table "What the dashboard shows today", in one function that the endpoint can reuse.

**Contract**: The derivation follows the order in Critical Implementation Details. Planned-ness comes from the derived week and not from `training_days` alone. The catalogue is read in parallel only when the weekday is a training day; otherwise it is read once today's row turns out to be a chosen path. A failing catalogue therefore never hides the three paths. The survey check (Q10) and the retired-video check still rebuild a chosen row's videos, and keep its slot, origin and source day. Rebuilding a row for a planned day sets `origin` to `planned` and clears `moved_from`. The read-back after a write also compares both columns.

#### 3. Result types

**File**: `src/types.ts`

**Intent**: Make the new states explicit.

**Contract**: `rest_day` gains `paths`: the recommendation of Phase 1 with weekdays for display, or `null` when the past cannot be read; and the weekday to which today's session was moved, or `null`. `training_day` gains `choice`: `null`, a one-off, or a move with its source weekday. `adjusted` is always false for a chosen session. `next` stays on `rest_day`.

#### 4. Tests

**File**: `src/lib/services/get-today.test.ts`, `src/lib/services/recorded-sessions.test.ts`, `src/lib/services/session-confirmation.test.ts`

**Intent**: Prove each row of the display table and each decision that depends on stored data.

**Contract**: Cases: each highlight; a released day that becomes today; the source day is planned again after a "no", after a newer day is asked about, and after an own workout; removing that workout restores the move; a reload keeps the chosen row and writes nothing; a survey edit rebuilds the videos and keeps the choice; a chosen row on a day that is planned again is rebuilt as planned; the catalogue fails with and without a choice; past sessions cannot be read, in all three rows of the table; a chosen past day shows its slot with the usual marks.

### Success Criteria:

#### Automated Verification:

- `npm test` passes
- `npx astro check` and `npm run lint` pass

#### Manual Verification:

- Adding today's chosen session before deciding whether today is planned makes a test fail; the order is restored

---

## Phase 4: Choice endpoint

### Overview

One endpoint that chooses a path for today and undoes it.

### Changes Required:

#### 1. Service

**File**: `src/lib/services/day-path.ts`

**Intent**: Accept only what the dashboard would offer now, and store it with its videos.

**Contract**: The form has `action` (`move`, `one_off` or `undo`) and `local_date`. `move` and `one_off` also send the offered `slot`, and `move` sends `moved_from`. The service derives the day again with the Phase 3 function. A choice is accepted only if the date is today, today is unplanned, no own workout is logged today, no path is chosen yet, and the slot and source day equal the current offer. It ranks videos as `getToday` does and writes the complete row, updating a leftover planned row. `undo` deletes today's row only when its origin is a chosen path; a row that is already gone is a success. Results: `done`, `read_failed` (nothing attempted, including an unreadable catalogue), `offer_changed`, and `unconfirmed` with status and code. Only the returned row proves a save. Pressing the same button twice is a success, because the stored row already equals the request.

#### 2. Endpoint

**File**: `src/pages/api/day-path.ts`, `src/lib/copy.ts`

**Intent**: Same shape as `src/pages/api/own-workout.ts`: redirect to `/dashboard`, with `?error=` on failure.

**Contract**: `POST` only. `offer_changed` and `unconfirmed` use the two new strings. An unconfirmed write logs one `[day-path]` line with action, status and code, and nothing about the session.

#### 3. Tests

**File**: `src/pages/api/_day-path.test.ts`, `src/lib/services/day-path.test.ts`

**Intent**: Cover every result through the real client with a fake `fetch` (`context/foundation/test-plan.md` §6.5).

**Contract**: Each accepted action with its exact write; each refusal, proving that no write was sent; malformed forms; failed reads; failed, empty and mismatching write replies; double submission; signed out, a failed sign-in check and missing configuration.

### Success Criteria:

#### Automated Verification:

- `npm test` passes
- `npx astro check` and `npm run lint` pass

#### Manual Verification:

- Against local Supabase, choosing and undoing changes only today's row, and a choice for tomorrow is refused

---

## Phase 5: Dashboard UI

### Overview

The three paths, the chosen session and its undo button.

### Changes Required:

#### 1. The three paths

**File**: `src/components/today/DayPaths.astro`, `src/components/today/TodayPlan.astro`, `src/lib/copy.ts`

**Intent**: Lead with one recommendation and keep the alternatives beside it, without JavaScript.

**Contract**: The `rest_day` card keeps its heading, sentence and `Next up`. Below it comes the recommended path with its label, then `Other options` with the rest. Each choosable path is a form that posts to `/api/day-path`. With `paths` set to `null`, only the card appears, and the existing alert explains that past sessions could not be loaded. Class names use `cn()`, and buttons have the visible focus style used in `OwnWorkout.astro`.

#### 2. The chosen session

**File**: `src/components/today/TodayPlan.astro`

**Intent**: Show the chosen session like a planned day, but clearly distinct from one.

**Contract**: Under the slot line: `Moved from {Weekday}.` or `Extra session.`, then the videos, then a form with `Change my choice`. The week strip needs no change; it shows today's chosen slot and `Rest` on the source day.

### Success Criteria:

#### Automated Verification:

- `npm run release-build` passes up to the migration record check, which stays red until Phase 6
- `npm run smoke` passes against a production preview and local Supabase

#### Manual Verification:

- Each recommendation and the state after choosing show the approved wording, on desktop and at phone width
- Choosing a move shows `Rest` on its source day, and undoing it brings the session back
- The paths, the choice and the undo work with the keyboard only and without JavaScript

---

## Phase 6: Release and handover

### Overview

End-to-end check, documentation, production migration and release.

### Changes Required:

#### 1. Smoke steps

**File**: `scripts/smoke.mjs`

**Intent**: Prove the flow through the real database on any weekday.

**Contract**: After the own-workout steps, a survey is saved whose training days exclude today. The dashboard then shows exactly one recommended path and no videos. The extra session, available on every weekday, is chosen: three videos appear and stay the same on reload. Undo brings the paths back. If a move is offered, it is chosen, its source day shows `Rest`, and undo restores it. If none is offered, the step checks one of the two approved explanations instead. A choice with another date is refused and changes nothing.

#### 2. Documentation

**File**: `AGENTS.md`, `README.md`, `context/foundation/test-plan.md`

**Intent**: Describe the new behaviour and checks, and remove statements that are no longer true.

**Contract**: AGENTS.md §Testing no longer says that `moved` and `one_off` fixtures are skipped, and describes the new smoke steps and the delete rule in `rls-check`. README lists the endpoint where it lists the others. Test-plan.md §6.6 gains an "Unplanned day paths" note with the known gaps: a leftover planned row on a day that became unplanned can still be asked about; the app, not the database, checks that a choice matches the offer.

#### 3. Production migration and record

**File**: `supabase/production-migrations.json`

**Intent**: Follow `context/foundation/test-plan.md` §6.4. An agent stops and asks; a human approves `npm run db:push`.

**Contract**: `npm run migration-check` names only the new migration before the push and passes after it. `npm run migration-record` updates the file, which is committed separately from the migration.

#### 4. Release

**File**: none

**Intent**: Follow `README.md`, "Releasing a commit": push to a branch, wait for `ci` and `smoke`, then ask the user before pushing the same commit to `main`.

**Contract**: Production runs the released commit.

### Success Criteria:

#### Automated Verification:

- `npm run migration-check` passes after the production push
- `npm run release-build` passes, including the migration record check
- `npm run smoke` passes locally with the new steps
- CI jobs `ci` and `smoke` pass for the release commit

#### Manual Verification:

- The user approves and runs `npm run db:push`
- The user approves the push to `main`, and "Workers Builds: home-fit" succeeds
- In production, a person chooses a path on an unplanned day, finds it after a reload, and undoes it

---

## Testing Strategy

### Unit Tests:

- The engine against every fixture, plus the cases the fixtures lack (Phase 1).
- The history and display rules, one changed fact per test (Phase 3).

### Integration Tests:

- `getToday` and the endpoint through the real Supabase client with fake responses.
- `rls-check` for the delete policy and constraints, and `smoke` for the whole flow.

### Manual Testing Steps:

1. Save a survey whose training days exclude today, and check the recommendation against the spec.
2. Choose the move, check the strip, reload, and undo.
3. Choose the move again, log an own workout for today, and check that the source day is planned again. Remove the workout and check that the move is back.
4. Choose a path, switch to a later time zone so that the local date advances, answer "No, I didn't", and check that the source day is planned again.

## Performance Considerations

An unplanned day without a choice still reads no videos. With a choice, the catalogue read follows the other reads instead of running beside them, which adds one round trip on those days only.

## Migration Notes

The migration only adds columns, constraints and one policy, so it is applied before the code (`context/foundation/test-plan.md` §6.4). Existing rows become `planned`, which is what they are. After a rollback, the previous Worker shows its rest card on a day with a chosen path, and treats a confirmed choice as a planned session: the source day is planned again until the new Worker returns. No data is lost.

## References

- Roadmap item S-06: `context/foundation/roadmap.md`
- Requirements: `context/foundation/prd.md`, US-03, FR-013, FR-014, FR-015
- Rules: `context/foundation/coaching-week-spec.md`, P6, P8, U1–U7
- Reference implementation: `scripts/week-check.mjs:332`
- Similar endpoint: `src/pages/api/own-workout.ts`, `src/lib/services/own-workout.ts`
- Previous slice: `context/archive/2026-12-19-week-reshaping/plan.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Coaching rules

#### Automated

- [x] 1.1 `npm run week-check` passes with spec version 4 — b9abd28
- [x] 1.2 `npx vitest run src/lib/services/coaching-week.test.ts` passes with no skipped fixture — b9abd28
- [x] 1.3 `npx astro check` and `npm run lint` pass — b9abd28

#### Manual

- [x] 1.4 Breaking the release rule and the U4 preference, one at a time, makes a test fail; both are restored — b9abd28

### Phase 2: Database

#### Automated

- [x] 2.1 `npm run db:reset` applies every migration — 0310d0d
- [x] 2.2 `npm run rls-check` passes — 0310d0d
- [x] 2.3 `npm run catalogue-check` passes — 0310d0d
- [x] 2.4 `npx astro check` and `npm test` pass with the regenerated types — 0310d0d

#### Manual

- [x] 2.5 Removing the owner condition and then the origin condition from the delete policy in local Studio makes `rls-check` fail each time; `npm run db:reset` restores it — 0310d0d

### Phase 3: Dashboard data

#### Automated

- [x] 3.1 `npm test` passes — c70afb1
- [x] 3.2 `npx astro check` and `npm run lint` pass — c70afb1

#### Manual

- [x] 3.3 Adding today's chosen session before deciding whether today is planned makes a test fail; the order is restored — c70afb1

### Phase 4: Choice endpoint

#### Automated

- [x] 4.1 `npm test` passes — 9b173b8
- [x] 4.2 `npx astro check` and `npm run lint` pass — 9b173b8

#### Manual

- [x] 4.3 Against local Supabase, choosing and undoing changes only today's row, and a choice for tomorrow is refused — 9b173b8

### Phase 5: Dashboard UI

#### Automated

- [x] 5.1 `npm run release-build` passes up to the migration record check, which stays red until Phase 6 — 1eddec8
- [x] 5.2 `npm run smoke` passes against a production preview and local Supabase — 1eddec8

#### Manual

- [x] 5.3 Each recommendation and the state after choosing show the approved wording, on desktop and at phone width — 1eddec8
- [x] 5.4 Choosing a move shows `Rest` on its source day, and undoing it brings the session back — 1eddec8
- [x] 5.5 The paths, the choice and the undo work with the keyboard only and without JavaScript — 1eddec8

### Phase 6: Release and handover

#### Automated

- [x] 6.1 `npm run migration-check` passes after the production push — fa9ade3
- [x] 6.2 `npm run release-build` passes, including the migration record check — fa9ade3
- [x] 6.3 `npm run smoke` passes locally with the new steps — 708496e
- [x] 6.4 CI jobs `ci` and `smoke` pass for the release commit — fa9ade3

#### Manual

- [x] 6.5 The user approves and runs `npm run db:push` — fa9ade3
- [x] 6.6 The user approves the push to `main`, and "Workers Builds: home-fit" succeeds — fa9ade3
- [ ] 6.7 In production, a person chooses a path on an unplanned day, finds it after a reload, and undoes it
