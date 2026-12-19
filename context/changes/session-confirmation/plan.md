# Session Confirmation Implementation Plan

## Overview

S-03: when a person opens the dashboard, it asks whether their previous session happened. The yes/no answer is stored and can be corrected while that session is still the latest one. Past training days in the week strip show `Done` or `No session`. This change only records the fact. The plan does not react to it until S-04.

## Current State Analysis

- `getToday` (`src/lib/services/todays-pick.ts`) is the dashboard's only data call. On a training day it creates or reads today's `day_proposals` row. A row therefore exists only for a training day on which the person opened the app.
- All three videos in a row share the row's `type` and `intensity` (the slot filter in `rankVideos`). A yes/no answer is enough for the weekly balance.
- Nothing records sessions. `PROGRESSION_WEEK = 1` in `src/lib/services/coaching-week.ts` relies on that.
- The rest-day branch of `getToday` returns before it reads the catalogue or `day_proposals`. A test requires the rest day to work while the catalogue is failing (`src/lib/services/get-today.test.ts`, "Q7").
- Owners can insert and update any column of their own `day_proposals` rows for any date (S-02 review F10). The roadmap requires this to be tightened before S-03 or S-04 relies on those rows.
- `/dashboard` is server-rendered Astro without a React island. It does not read `?error=`.
- `rls-check` uses fixed dates for `day_proposals` (`2026-12-17`, `2026-12-19`, `2027-01-0n`). They stop working once the database accepts only dates around today.

## Desired End State

- A person with a stored proposal from one of the last 6 days sees the question above today's answer, on training days and rest days. Today's answer never waits for it.
- The answer is stored once per person per day, survives a reload, and can be changed while that day is still the latest proposed day within the last 6 days.
- The week strip marks past days of the current Mon–Sun week as decided below.
- A failed save is never reported as saved. If past sessions cannot be read, today's answer still shows.
- The database refuses to create or change proposals dated outside yesterday to tomorrow in UTC. Nobody can read or change another person's answers.

### Key Discoveries:

- One window covers both needs: the 6 days before today contain every askable day and every past day of the current Mon–Sun week.
- A person's local date is always within one day of the UTC date (zones run from UTC−12 to UTC+14). The freeze therefore never blocks the app's own write of today's row.
- In PostgreSQL, the RLS `WITH CHECK` runs before CHECK and foreign key constraints. In `rls-check`, an out-of-window date would be refused by the freeze, which would hide both a broken ownership test and the CHECK constraint under test.
- `smoke` can create a real "yesterday" through the app alone: open the dashboard with the zone `Pacific/Pago_Pago` (UTC−11), then save the survey with `Pacific/Kiritimati` (UTC+14). Those local dates always differ by one or two days.
- Save pattern to follow: `POST /api/survey` (`src/pages/api/survey.ts`) counts a save only when the row comes back. Test pattern: `src/pages/api/_survey.test.ts` and `context/foundation/test-plan.md` §6.5.

## What We're NOT Doing

- No reaction in the plan: no counterbalancing map, recompute or change to today's pick (S-04).
- No progression-week computation. `PROGRESSION_WEEK` stays 1; S-04 takes it over (Phase 4 records this in the roadmap).
- No question about several days. Once a newer proposed day exists, an older unanswered day counts as a day without a session.
- No question about a training day on which the app was not opened. Such a workout waits for S-05.
- No way to mark today's session as done on the same calendar day.
- No question about which of the three videos was done.
- No editing from the week strip, and no history beyond the current week.
- No own workouts (S-05) and no moved or one-off sessions (S-06). Whether two sessions can share a date stays with S-05.
- No database rule for the 6-day limit or for "latest day only": the app enforces both. A person who bypasses the app can only misstate their own sessions, which the form also allows.
- No handling of a time-zone change that turns an already answered day back into today. It is rare and has no effect until S-04.

## Implementation Approach

A new table, `session_confirmations`, holds one yes/no per person per date, with a foreign key to that day's `day_proposals` row. Type and intensity stay in the proposal row, so there is one source for them, and the freeze stops them changing later. Pure functions decide which day is asked about and how each past day is marked. The dashboard read and the save endpoint share the first of these, so they cannot disagree. The UI is a plain HTML form that posts and redirects, with no island.

### Approved decisions

| #   | Decision         | Choice                                                                                                    |
| --- | ---------------- | --------------------------------------------------------------------------------------------------------- |
| D1  | Which day        | The latest `day_proposals` row dated before today. If it is already answered, no older day is asked about |
| D2  | Days not opened  | Never asked about: there was no proposal                                                                  |
| D3  | Same day         | The question appears from the next local calendar day                                                     |
| D4  | Look-back        | Local dates from today − 6 to today − 1, also across Sunday to Monday                                     |
| D5  | Correction       | The answer can be changed while its day is still the one D1 and D4 select                                 |
| D6  | Placement        | Above today's answer, which is always visible                                                             |
| D7  | Progression week | Deferred to S-04                                                                                          |
| D8  | Storage          | New table plus a freeze on `day_proposals` outside UTC yesterday to tomorrow                              |

### Marks in the week strip

Only days before today in the current Mon–Sun week get a mark. The first matching row wins.

| Situation                                                                      | Slot shown                 | Mark         |
| ------------------------------------------------------------------------------ | -------------------------- | ------------ |
| Stored proposal, answered yes                                                  | The stored proposal's slot | `Done`       |
| Stored proposal, answered no                                                   | The stored proposal's slot | `No session` |
| Stored proposal, unanswered, still the day being asked about                   | The stored proposal's slot | none         |
| Stored proposal, unanswered, replaced by a newer one                           | The stored proposal's slot | `No session` |
| No proposal, training day, on or after the local date of `survey_completed_at` | The template's slot        | `No session` |
| No proposal, training day, before that date                                    | The template's slot        | none         |
| No proposal, not a training day                                                | `Rest`                     | none         |

The survey-date rule stops a person who signs up on Wednesday from seeing `No session` on Monday. `survey_completed_at` moves on every save, so editing the survey also removes the mark from earlier unopened days of that week. This is accepted: the app no longer knows what was planned then.

### Approved copy

Render exactly these strings. `{Weekday}` comes from `WEEKDAY_NAMES`. Anything not listed must be proposed and approved first (`context/foundation/lessons.md`).

| Where                                               | Text                                                                                                           |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Question                                            | `Did you do {Weekday}'s session?`                                                                              |
| Line under the question                             | The stored slot through `slotLine`, e.g. `Cardio · moderate`                                                   |
| Answer buttons                                      | `Yes, I did it` · `No, I didn't`                                                                               |
| Answered yes                                        | `{Weekday}'s session: done`, button `Change to not done`                                                       |
| Answered no                                         | `{Weekday}'s session: not done`, button `Change to done`                                                       |
| Week strip marks                                    | `Done` · `No session`                                                                                          |
| Past sessions could not be read                     | `We couldn't load your past sessions. Refresh the page to try again.`                                          |
| Save not confirmed                                  | `We couldn't confirm that your answer was saved. Check it below and try again.`                                |
| Day is no longer the one being asked about          | `That session can't be updated anymore, so your answer was not saved.`                                         |
| Unreadable answer, or a read before the save failed | `We couldn't process your answer, so it was not saved. Try again.`                                             |
| Signed out                                          | `You're signed out, so your answer was not saved. Sign in, then answer again.`                                 |
| Sign-in check failed                                | `We couldn't check your sign-in, so your answer was not saved. Wait a moment, then open your dashboard again.` |

## Critical Implementation Details

- **Ordering.** The migration is committed alone. The new code reads a table that production lacks until `npm run db:push`, so a human applies it before the code reaches `main`. The code running in production writes only today's row, so the freeze is safe to apply first.
- **Failure isolation.** Read `session_confirmations` in its own request, not embedded in the `day_proposals` select. Otherwise a failure there would also take away today's answer.

## Phase 1: Schema

### Overview

One migration adds the answers table and freezes old proposals. `rls-check` proves both.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_create_session_confirmations_and_freeze_past_proposals.sql`

**Intent**: Store one answer per person per proposed day, and make the proposals those answers refer to unchangeable once their day has passed (D8). Follow the house style of `20261217160000_create_day_proposals_and_profile_timezone.sql`.

**Contract**:

- `public.session_confirmations`: `user_id uuid not null`, `local_date date not null`, `happened boolean not null`, `answered_at timestamptz not null default now()`, `created_at timestamptz not null default now()`; `primary key (user_id, local_date)`; `foreign key (user_id, local_date) references public.day_proposals (user_id, local_date) on delete cascade`.
- RLS enabled straight after creation. `revoke all … from anon, authenticated`, then `grant select, insert, update … to authenticated`. Policies: all four operations denied for `anon`; select, insert and update own rows for `authenticated` (`auth.uid() = user_id`, with `with check` on writes); delete denied. Comments on the table, columns and policies.
- `day_proposals_authenticated_insert_own` (`with check`) and `day_proposals_authenticated_update_own` (`using` and `with check`) also require `local_date` to lie between `(now() at time zone 'utc')::date - 1` and `(now() at time zone 'utc')::date + 1`. The select policy does not change. Update the policy comments, and the table comment if it no longer holds.
- The commit contains only this file.

#### 2. Isolation check

**File**: `scripts/rls-check.mjs`

**Intent**: Classify the new table, prove the freeze, and keep the existing `day_proposals` checks meaningful now that dates matter.

**Contract**:

- `day_proposals` dates are computed from the current UTC date: the own row uses today, `unusedKey(1)` yesterday and `unusedKey(2)` tomorrow. `unusedKey(3)` is used only for `anon`, which the missing grant refuses first, so it may lie outside the window. The two CHECK-constraint attempts also use a date inside the window.
- `session_confirmations` is `personal`, with conflict key `user_id, local_date`, `ownerCanInsert: true` and the same refusals as `day_proposals`. Its own row uses the date of the stored proposal.
- Own-row checks for `session_confirmations`: insert, read back, change the answer, delete refused, and an answer for a date without a proposal refused by the foreign key (SQLSTATE `23503`).
- Freeze checks: the owner cannot insert a proposal dated two days before or two days after the current UTC date, and cannot move their current row to either date. Each is refused by the policy, and the owner's rows read back unchanged.

#### 3. Catalogue report

**File**: `scripts/rls-catalog.sql`

**Intent**: Include both personal tables that this change relies on in the local-versus-hosted comparison.

**Contract**: `checked` also lists `day_proposals` and `session_confirmations`; the header comment matches.

#### 4. Generated types

**File**: `src/db/database.types.ts`

**Intent**: Regenerate with `npm run db:types` and commit the result with the `rls-check` change, not with the migration.

**Contract**: `Tables<"session_confirmations">` exists.

### Success Criteria:

#### Automated Verification:

- `npm run db:reset` applies every migration cleanly
- `npm run db:types` adds `session_confirmations`, and a second run changes nothing
- `npm run rls-check` passes, including the new table, the foreign key and the freeze
- `npm run lint` passes after the script changes
- The migration commit contains only the migration file

#### Manual Verification:

- Changing the `session_confirmations` insert policy to `with check (true)` in local Studio makes `rls-check` fail, and `npm run db:reset` restores it
- Removing the date condition from the `day_proposals` update policy in local Studio makes the freeze check fail, and `npm run db:reset` restores it

**Implementation Note**: `npm run db:reset` deletes local accounts and data. After automated verification passes, pause for manual confirmation before Phase 2.

---

## Phase 2: Service and endpoint

### Overview

Pure rules, the dashboard's data, and an endpoint that saves an answer, all tested without a database.

### Changes Required:

#### 1. Session rules

**File**: `src/lib/services/session-confirmation.ts`

**Intent**: Decide, without a clock or a database, which day is asked about and how past days are marked.

**Contract**:

- `askableDate(proposalDates, today): string | null` implements D1–D4.
- A second pure function takes the proposals and answers of the last 6 days, the week template, today and the survey's local date. It returns the previous session (date, weekday, slot, answer or `null`) and the marks for past days, as defined in "Marks in the week strip".
- `SESSION_LOOKBACK_DAYS = 6` is the only place that holds the limit.

#### 2. Slot conversion and shared helpers

**File**: `src/lib/services/coaching-week.ts`, `src/lib/services/todays-pick.ts`

**Intent**: Turn a stored type and intensity back into a `Slot`, and make the date helpers reusable. Correct the comment on `PROGRESSION_WEEK`, which says that nothing records sessions until S-03.

**Contract**: `catalogueToSlot(slot: CatalogueSlot): Slot` is the inverse of `slotToCatalogue`. `shiftDate` is exported. `PROGRESSION_WEEK` stays `1`, and its comment names S-04.

#### 3. Dashboard data

**File**: `src/lib/services/todays-pick.ts`, `src/types.ts`

**Intent**: Give the dashboard the previous session and the marks on training days and rest days, without letting a failure there remove today's answer.

**Contract**:

- The `training_day` and `rest_day` variants of `TodayResult` gain `past: { kind: "loaded"; previous: PreviousSession | null; marks: … } | { kind: "unavailable" }`.
- Training day: the existing 28-day `day_proposals` read also supplies the past days, and `session_confirmations` is read in parallel with it. A failed `day_proposals` read stays `{ kind: "error" }`, because yesterday's pick could not be excluded.
- Rest day: both tables are read for the last 6 days and the catalogue is still not read. If either read fails, only `past` is `unavailable`.
- Every read filters by `user_id` and by date.

#### 4. Saving an answer

**File**: `src/lib/services/session-confirmation.ts`, `src/pages/api/session-confirmation.ts`, `src/lib/copy.ts`

**Intent**: Store or change the answer for the day the app is asking about, and refuse any other day.

**Contract**:

- `POST /api/session-confirmation` takes form fields `local_date` (ISO date) and `happened` (`true` or `false`). Every outcome is a redirect.
- Order: client configured → signed in → form readable and valid → read `profiles.timezone` and the proposal dates of the last 6 days → `local_date` equals `askableDate` → upsert on `user_id, local_date` with `happened` and a new `answered_at`, returning the row.
- Success means the returned row holds the submitted date and answer. It redirects to `/dashboard`.
- Failures redirect to `/dashboard?error=`, except signed out, a failed sign-in check and a missing Supabase configuration, which go to `/auth/signin?error=`. The messages are the approved copy, stored as constants in `src/lib/copy.ts`; a missing configuration uses the existing `Supabase is not configured`.
- An unconfirmed save logs only the status and error code, as `/api/survey` does.
- The route is not added to `PROTECTED_ROUTES`, because it handles signed-out people itself.

#### 5. Tests

**File**: `src/lib/services/session-confirmation.test.ts`, `src/lib/services/get-today.test.ts`, `src/lib/services/coaching-week.test.ts`, `src/pages/api/_session-confirmation.test.ts`

**Intent**: Lock the decisions, with expected values taken from the tables above and never from current output.

**Contract**:

- Which day:
  - Monday and Tuesday stored, today Wednesday → Tuesday.
  - Tuesday answered, Monday unanswered → Tuesday stays the previous session and Monday is not asked about.
  - Monday stored, Tuesday not opened → Monday.
  - Only today stored → none.
  - 6 days ago → asked; 7 days ago → not asked.
  - Saturday stored, today Monday → Saturday.
- Marks: one test for each row of the marks table, the survey-date boundary on the same day, and a survey edit that turns a stored training day into a rest day.
- `getToday`: a failed `session_confirmations` read leaves today's answer intact on both kinds of day. A failed `day_proposals` read on a rest day gives `unavailable`. A rest day still works while the catalogue fails and makes no catalogue request. Filters are asserted in the request URLs.
- Endpoint:
  - A first answer and a changed answer, asserting the whole upsert body.
  - An older day, today, a future day, a date without a proposal, an invalid date and an invalid answer are refused with no write.
  - A failed profile or proposal read sends no write.
  - A 500, a network failure, a timeout, an empty 200 and an empty 404 are never reported as saved.
  - The person's stored time zone decides what "today" is.
  - A signed-out person and a failed sign-in check, through the real middleware, send no database request.
- `catalogueToSlot` reverses `slotToCatalogue` for all six slots.

### Success Criteria:

#### Automated Verification:

- `npm test` passes, including the new session, dashboard and endpoint tests
- `npm run lint` passes with the new service and endpoint
- `npx astro sync && npx astro check` reports no errors
- `npm run week-check` still passes

#### Manual Verification:

- Changing the look-back limit from 6 to 7 makes a test fail, then restore it
- Removing the `askableDate` check from the save makes an endpoint test fail, then restore it

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 3.

---

## Phase 3: Dashboard

### Overview

Show the question, the correction and the marks, and prove the whole path against a real database.

### Changes Required:

#### 1. Previous session

**File**: `src/components/today/PreviousSession.astro`, `src/components/today/TodayPlan.astro`

**Intent**: Show the question, or the stored answer with its correction button, above today's answer on training days and rest days.

**Contract**:

- A plain `<form method="POST" action="/api/session-confirmation">` with a hidden `local_date` and submit buttons named `happened`. It works without JavaScript.
- Unanswered: the question, the slot line and two buttons. Answered: the status line and one button that sends the opposite value.
- `previous: null` renders nothing. `past.kind === "unavailable"` renders the approved line in the same place.
- The question is a heading, the buttons are keyboard-operable and have visible focus. Classes are built with `cn()` in the existing card style.

#### 2. Week strip

**File**: `src/components/today/WeekStrip.astro`

**Intent**: Show the marks for past days.

**Contract**: The strip takes the marks from `past`. A marked day shows its slot and the mark as text, so the meaning never depends on colour alone. A past day with a stored proposal shows that proposal's slot, even if the template has changed. With `unavailable`, the strip looks as it does today.

#### 3. Save errors

**File**: `src/pages/dashboard.astro`

**Intent**: Show the endpoint's message after a failed save.

**Contract**: `?error=` is rendered as escaped text with `role="alert"`, above the today section, in the page's existing error style.

#### 4. Smoke walkthrough

**File**: `scripts/smoke.mjs`

**Intent**: Prove question, answer, correction and refusal against the real app and database, on any date and at any hour.

**Contract**: New steps after the existing dashboard steps and before sign-out:

1. Save a survey with zone `Pacific/Pago_Pago` and training days at offsets −1, 0, 1, 2 and 3 from today in Warsaw. Open the dashboard, which stores a proposal for the earlier date.
2. Save the same survey with zone `Pacific/Kiritimati`. The dashboard must show the question **and** three videos. The day to answer is read from the hidden `local_date`. A missing field is an error, never a pass.
3. Answer yes → redirect to `/dashboard`, which shows the `done` status for that weekday.
4. Change to no → the dashboard shows `not done`.
5. Submit a date 30 days earlier with `happened=true` → redirect to `/dashboard?error=` with the "can't be updated anymore" message, and the stored answer is still `not done`.

### Success Criteria:

#### Automated Verification:

- `npm run lint` passes with the dashboard changes
- `npx astro check` reports no errors in the dashboard components
- `npm test` passes after the dashboard changes
- `npm run build` succeeds
- `BASE_URL=http://localhost:4321 npm run smoke` passes against a local preview with the new steps
- `npm run rls-check` still passes

#### Manual Verification:

- The question appears above today's answer on a training day and on a rest day, and today's answer is visible without answering
- Yes, no and both corrections work with the keyboard only, and the answer survives a reload
- The strip shows `Done` and `No session` as the marks table says, and nothing on the day still being asked about
- At 375 px width, the strip and the question stay readable with no horizontal scrolling
- With `session_confirmations` made unreadable locally, today's answer still shows with the approved line
- The dashboard appears within 2 seconds on `npm run preview`
- Only approved copy appears

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 4.

---

## Phase 4: Release and handover

### Overview

Bring production's schema up to date, update the docs, release the code, and hand S-04 what it needs.

### Changes Required:

#### 1. Documentation

**File**: `AGENTS.md`, `context/foundation/test-plan.md`

**Intent**: Describe the new checks, and record the date rule that future tests of `day_proposals` must respect.

**Contract**: AGENTS.md §Testing mentions the confirmation steps in `smoke` and the freeze in `rls-check`. In test-plan.md, §6.3 explains that `day_proposals` dates must lie within one day of the current UTC date, and §6.6 gains a short "Session confirmation" note with its known gaps: the app, not the database, enforces "latest day" and the 6-day limit, and proposals from UTC yesterday to tomorrow stay editable.

#### 2. Roadmap notes for S-04

**File**: `context/foundation/roadmap.md`

**Intent**: Give the deferred work an owner.

**Contract**: The S-04 Risk text gains three facts: S-04 computes the progression week (spec D7) from all stored answers, not only the last 28 days; an answer can change from yes to no while its day is the latest, so the plan must recompute from today onward; `day_proposals` is frozen outside UTC yesterday to tomorrow, which settles the F10 note for older rows. Status fields are left to the workflow skills.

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
- In production, a person with a proposal from an earlier day sees the question, answers it, and finds the answer after a reload

---

## Testing Strategy

### Unit Tests:

- Which day is asked about, each side of the 6-day boundary, and the Sunday to Monday crossing.
- Every row of the marks table.
- The inverse slot conversion.

### Integration Tests:

- `getToday` and the endpoint with the real Supabase client and the fake `fetch`.
- `rls-check` for isolation, the foreign key and the freeze.
- `smoke` for question, answer, correction and refusal on a real database.

### Manual Testing Steps:

1. Complete the survey and open the dashboard on a training day.
2. In local Studio, move that row's `local_date` to yesterday, then reload. Studio bypasses RLS, so the freeze does not apply.
3. Answer yes, reload, change to no, and reload again.
4. Edit the survey so that today is a rest day, and check that yesterday's session is still shown.
5. Move the row to 7 days ago and confirm that the question is gone.

## Performance Considerations

A training day gains one small indexed read in parallel with the existing two. A rest day goes from one request to three, with the two new ones in parallel. This stays well within the PRD's 2 seconds.

## Migration Notes

The table is new and needs no backfill: sessions before this release stay unrecorded, but existing proposals from the last 6 days can be answered at once. The freeze changes no data. If the Worker is rolled back, the older code keeps working with the new schema. Schema mistakes are corrected with another migration.

## References

- Roadmap: `context/foundation/roadmap.md` §S-03 and §S-04
- PRD: `context/foundation/prd.md` US-02, FR-008, FR-011, §Non-Goals
- Coaching spec: `context/foundation/coaching-week-spec.md` (Recorded history, D7, P8)
- S-02 review F10: `context/archive/2026-12-17-todays-pick/reviews/impl-review.md`
- Similar save endpoint: `src/pages/api/survey.ts`
- Similar migration: `supabase/migrations/20261217160000_create_day_proposals_and_profile_timezone.sql`
- Test patterns and release order: `context/foundation/test-plan.md` §6.2–§6.5
- Lessons: `context/foundation/lessons.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Schema

#### Automated

- [x] 1.1 `npm run db:reset` applies every migration cleanly — 50063bb
- [x] 1.2 `npm run db:types` adds `session_confirmations`, and a second run changes nothing — 50063bb
- [x] 1.3 `npm run rls-check` passes, including the new table, the foreign key and the freeze — 50063bb
- [x] 1.4 `npm run lint` passes after the script changes — 50063bb
- [x] 1.5 The migration commit contains only the migration file — 6cb175f

#### Manual

- [x] 1.6 Changing the `session_confirmations` insert policy to `with check (true)` in local Studio makes `rls-check` fail, and `npm run db:reset` restores it — 50063bb
- [x] 1.7 Removing the date condition from the `day_proposals` update policy in local Studio makes the freeze check fail, and `npm run db:reset` restores it — 50063bb

### Phase 2: Service and endpoint

#### Automated

- [x] 2.1 `npm test` passes, including the new session, dashboard and endpoint tests — 8e904d0
- [x] 2.2 `npm run lint` passes with the new service and endpoint — 8e904d0
- [x] 2.3 `npx astro sync && npx astro check` reports no errors — 8e904d0
- [x] 2.4 `npm run week-check` still passes — 8e904d0

#### Manual

- [x] 2.5 Changing the look-back limit from 6 to 7 makes a test fail, then restore it — 8e904d0
- [x] 2.6 Removing the `askableDate` check from the save makes an endpoint test fail, then restore it — 8e904d0

### Phase 3: Dashboard

#### Automated

- [x] 3.1 `npm run lint` passes with the dashboard changes — c7afc20
- [x] 3.2 `npx astro check` reports no errors in the dashboard components — c7afc20
- [x] 3.3 `npm test` passes after the dashboard changes — c7afc20
- [x] 3.4 `npm run build` succeeds — c7afc20
- [x] 3.5 `BASE_URL=http://localhost:4321 npm run smoke` passes against a local preview with the new steps — c7afc20
- [x] 3.6 `npm run rls-check` still passes — c7afc20

#### Manual

- [x] 3.7 The question appears above today's answer on a training day and on a rest day, and today's answer is visible without answering — c7afc20
- [x] 3.8 Yes, no and both corrections work with the keyboard only, and the answer survives a reload — c7afc20
- [x] 3.9 The strip shows `Done` and `No session` as the marks table says, and nothing on the day still being asked about — c7afc20
- [x] 3.10 At 375 px width, the strip and the question stay readable with no horizontal scrolling — c7afc20
- [x] 3.11 With `session_confirmations` made unreadable locally, today's answer still shows with the approved line — c7afc20
- [x] 3.12 The dashboard appears within 2 seconds on `npm run preview` — c7afc20
- [x] 3.13 Only approved copy appears — c7afc20

### Phase 4: Release and handover

#### Automated

- [x] 4.1 `npm run migration-check` passes after the production push — 55c5e86
- [x] 4.2 `npm run release-build` passes, including the migration record check — 55c5e86
- [x] 4.3 CI jobs `ci` and `smoke` pass for the release commit — 55c5e86

#### Manual

- [x] 4.4 The user approves and runs `npm run db:push` — 55c5e86
- [x] 4.5 The user approves the push to `main`, and "Workers Builds: home-fit" succeeds — 55c5e86
- [x] 4.6 In production, a person with a proposal from an earlier day sees the question, answers it, and finds the answer after a reload — 55c5e86
