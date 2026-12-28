# Four-Day Week Implementation Plan

## Overview

A person can tick four training days in the survey, instead of only five, and gets a week, a daily answer and unplanned-day advice built for four days (roadmap S-11, FR-012). The coaching rules already exist (T8, T10 and U8 in `context/foundation/coaching-week-spec.md`, version 5). This change builds the app against them. The plan and advice for five training days stay the same.

## Current State Analysis

- **Database:** `profiles_training_days_five_distinct` refuses any number of training days other than five (`supabase/migrations/20260930100000_add_survey_answers_to_profiles.sql:92-98`). `profiles_intense_days_two_of_training_days` asks for exactly two intense days within the training days, which also holds for four.
- **Coaching code:** `src/lib/services/coaching-week.ts` accepts any profile with two intense days, but it knows only the five-day rules. For 21 of the 210 four-day choices `placeTemplate` throws, it never gives light strength after intense cardio (T10), and `dayPaths` uses the limit of six sessions (`WEEKLY_SESSION_CAP`) for everyone.
- **Survey:** the number five is written into the server check (`src/lib/services/survey.ts:55-65`) and again into the form (`src/components/survey/SurveyForm.tsx:55-59,157-159,187-195,383,409-418,704-710`).
- **Wording:** two lines on the home page (`src/pages/index.astro:75,108`) and the rest reason `weekly_cap` in `src/lib/copy.ts:110` name five days or six sessions.
- **Examples:** `context/foundation/coaching-week-fixtures.json` holds 10 four-day cases. `src/lib/services/coaching-week.test.ts:30` skips them through `SUPPORTED_WEEK_LENGTHS`.

## Desired End State

A person ticks four or five days and exactly two intense days, saves, and sees the week that the specification gives for those days. On a free day, the app stops recommending an extra session once the sessions done and still ahead reach four, and says why in words that are true for them. The 10 four-day examples and all 210 four-day choices pass in the app's own tests, every five-day example has the same answer as today, and the change is live in production.

### Key Discoveries:

- `scripts/week-check.mjs:128-195` holds a checked reference for all three rules (`placeTemplate` with its second pass, `lightenAfterCardio`, `gatedBase`). The app's code was ported from this file before.
- The plan is always worked out from the current survey answers and the recorded history (`deriveWeek`, `src/lib/services/todays-pick.ts:298`). A saved survey therefore reshapes the current week at once, with no extra code.
- `later` in `dayPaths` already holds exactly the later planned days whose answer is a session, which is the second half of U8.
- `/survey` errors reach the page as text in the address, so the server and the form must use the same wording.

## What We're NOT Doing

- **No three-day week.** It is `S-12`. Three days stay refused in the survey and the database, and the three-day examples stay skipped.
- **No limit on the week in which someone changes their days.** The new days apply at once and sessions already done count. Dropping one day leaves at most five sessions in that week. Someone who also swaps days late in the week can reach seven, which a five-day person can already do today.
- **No separate "how many days?" question.** The number is the count of ticked days, and it is not stored on its own.
- **No warning when four days are ticked,** beyond the note with the count.
- **No message that a shorter week gives less exercise.** The specification lists it as an accepted risk; the app promises no result.
- **No change to a coaching rule or to an example's answer.** The specification keeps version 5.
- **No change to M1** for the three four-day choices that can lose a strength session (accepted risk in the specification).

## Implementation Approach

Work from the inside out, so that nobody can save a four-day week before the app can plan it: the database first, then the coaching code, then the survey that opens the door. All of it is released together after the production migration.

One list, `TRAINING_DAY_COUNTS = [4, 5]` in `src/types.ts`, tells the server and the form which numbers are allowed. The coaching code has its own check for lengths it can plan and throws for any other, as it does today for a wrong number of intense days.

### Approved wording

Approved by the owner on 2026-12-28. Use it exactly; any other new line needs approval (`context/foundation/lessons.md`).

| Where                                                     | Text                                                                                      |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Training days, question                                   | Which four or five days do you plan to train?                                             |
| Training days, note with 0–3 ticked                       | `{n} chosen. Choose four or five.`                                                        |
| Training days, note with 4 ticked                         | 4 chosen. You can add one more.                                                           |
| Training days, note with 5 ticked                         | 5 of 5 chosen — uncheck a day to swap it. _(unchanged)_                                   |
| Training days, error (form and server)                    | Choose four or five different training days.                                              |
| Intense days, question                                    | Which two of your training days do you have the most in you?                              |
| Intense days, hint before enough training days are ticked | Choose four or five training days first; then pick two of those days for harder sessions. |
| Intense days, error when one is not a training day        | Intense days must be two of your training days.                                           |
| Intense days, other notes and error                       | _(unchanged)_                                                                             |
| Rest reason `weekly_cap`, four training days              | Your week already has as many sessions as you planned. Take today to recover.             |
| Rest reason `weekly_cap`, five training days              | You already have at least six sessions this week. Take today to recover. _(unchanged)_    |
| Home page, step 1                                         | Say which four or five days you train, how long you have, and whether you can jump.       |
| Home page, last section                                   | HomeFit plans four or five training days a week, for weight loss.                         |

## Critical Implementation Details

- **State sequencing** — T10 runs after the gates and T8's second pass runs before them. Applying T10 first would leave needless light strength in every week whose `C-I` the gates reduced.
- **State sequencing** — an own workout on a day that the person then drops from their training days becomes off-plan, so M1 can answer the next day with rest. This follows from the definitions in the specification and needs no special case.
- **Timing & lifecycle** — from phase 1 until production has the migration, `npm run release-build` fails at its last step, `migration-record-check`. The phases therefore name the single checks instead of that script.

## Phase 1: Database accepts four or five days

### Overview

The database stores four or five different training days and still refuses every other number. Nothing changes for people yet, because the survey still asks for five.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<timestamp>_allow_four_training_days.sql`

**Intent**: Replace the rule for exactly five training days with one that allows four or five. It is committed alone (`context/foundation/lessons.md`).

**Contract**: In one `alter table public.profiles`, drop `profiles_training_days_five_distinct` and add `profiles_training_days_count_distinct`: `training_days` is null, or its `cardinality` is 4 or 5 and `public.array_is_distinct(training_days)` holds. The name carries no number, so `S-12` can keep it. The rule for intense days and the two rules for flat lists stay. Update the comments on `training_days` and `intense_days`, which say "exactly five" and "newly chosen five".

#### 2. Isolation check

**File**: `scripts/rls-check.mjs`

**Intent**: Prove the new limits against a real database.

**Contract**: In `checkSurveyConstraints`, four weekdays are accepted and stored, three and six are refused by `profiles_training_days_count_distinct`, and five are still accepted. The case for a repeated weekday uses the new name and must fail only because of the repeat. A four-day week refuses an intense day outside its training days. Restore the row the later checks expect.

### Success Criteria:

#### Automated Verification:

- Migrations apply to a clean local database: `npm run db:reset`
- Generated types are up to date: `npm run db:types` leaves no difference in `src/db/database.types.ts`
- Database rules and isolation hold: `npm run rls-check`
- Production lacks only the new migration: `npm run migration-check` is blocked and names only it
- The migration is in a commit of its own

---

## Phase 2: Coaching code plans four days

### Overview

The coaching code gives a four-day person the week, the daily answers and the unplanned-day advice of the specification. The survey still accepts only five days, so nobody sees it yet.

### Changes Required:

#### 1. Placement and light strength

**File**: `src/lib/services/coaching-week.ts`

**Intent**: Build the four-day week (T8) and make strength light on the day after intense cardio (T10), as the reference in `scripts/week-check.mjs` does.

**Contract**: `placeTemplate` repeats T3 without the exclusion of the day after `C-I` when the first pass finds no day, for four training days only. After `applyGates`, a week of four days turns an `S-M` on the cyclic successor of a remaining `C-I` into `S-L`. `baseSlots` throws unless there are four or five training days and two intense days. The rule IDs in the comments name T8, T10 and U8.

#### 2. Room for an extra session

**File**: `src/lib/services/coaching-week.ts`

**Intent**: In a four-day week, stop recommending an extra session once the week holds as many sessions as the person planned (U8).

**Contract**: In `dayPaths`, five training days keep the limit of 6 recorded sessions. With four, there is room while the sessions before today in this week plus `later.length` are fewer than four. The reason code stays `weekly_cap`. The move and the extra session stay on offer (U7).

#### 3. Rest reason for a four-day week

**File**: `src/lib/copy.ts`, `src/types.ts`, `src/lib/services/todays-pick.ts`, `src/components/today/DayPaths.astro`

**Intent**: Show the approved text for a four-day week instead of "at least six sessions", which would be false.

**Contract**: `TodayPaths` also carries the number of training days, set where `loadToday` builds it. A function in `copy.ts` returns the reason text for a reason code and that number, and `DayPaths.astro` uses it. Only `weekly_cap` differs between four and five.

#### 4. Tests

**File**: `src/lib/services/coaching-week.test.ts`, `src/lib/services/get-today.test.ts`, `src/pages/api/_day-path.test.ts`

**Intent**: Run the waiting examples, check every four-day choice, and fix the answer to a change of days in the middle of a week.

**Contract**:

- `SUPPORTED_WEEK_LENGTHS` becomes `[4, 5]`, and the count of cases becomes 43 five-day plus 10 four-day, asserted separately.
- T7 and P9 run over all 210 four-day choices as well. T7 expects `S-I`, `C-I`, `S-M`, `C-M`, or `S-L` in place of `S-M`. `S-L` appears in exactly 21 choices for a regularly active person, always on the day after `C-I`.
- Three training days still throw.
- Change in the middle of a week, regularly active, Mon–Fri with Mon and Tue intense, `S-I`, `C-I` and `C-M` done on Mon, Tue and Wed. Without Wednesday, Thursday is `S-M` and Friday `C-M`. Without Friday, Thursday is `S-M` and Friday has no session.
- The same change from four days to five works.
- `getToday` on a free day of a full four-day week recommends rest, and the text for it is the approved line. The five-day text is unchanged.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, with the 10 four-day examples and all 210 four-day choices: `npm test`
- Examples still satisfy the specification: `npm run week-check`
- Types and lint are clean: `npx astro check` and `npm run lint`
- Five-day weeks are unchanged: a throwaway script finds no difference between the old and the new code in `weekTemplate` for all 210 choices, 80 activity and experience answers and progression weeks 1–6
- Mutation run on the changed lines of `coaching-week.ts` leaves no surviving mutant that a person could notice

---

## Phase 3: Survey and wording

### Overview

People can tick four or five days. Every line that says "five" uses the approved wording.

### Changes Required:

#### 1. Allowed numbers and the server check

**File**: `src/types.ts`, `src/lib/services/survey.ts`

**Intent**: Accept four or five training days on the server, from one shared list.

**Contract**: `TRAINING_DAY_COUNTS = [4, 5]` in `src/types.ts`. `parseSurveySubmission` accepts those lengths and exactly two intense days within them, with the approved errors.

#### 2. Survey form

**File**: `src/components/survey/SurveyForm.tsx`

**Intent**: Let the person tick four or five days, with the approved question, notes and errors.

**Contract**: Intense days open from four ticked training days and stay open at five. The sixth day is still disabled. Adding a fifth day keeps the intense days; removing a training day removes its intense choice, as today. The section counts as complete with four or five days and two intense days within them. The form uses `TRAINING_DAY_COUNTS`, not its own numbers.

#### 3. Home page

**File**: `src/pages/index.astro`

**Intent**: Tell visitors that four days are possible.

**Contract**: The two approved lines. "Answer nine questions" stays true.

#### 4. Unit and endpoint tests

**File**: `src/lib/services/survey.test.ts`, `src/pages/api/_survey.test.ts`

**Intent**: Cover the new limits where they are decided.

**Contract**: Four days are accepted and stored; three and six are refused. A repeated or unknown day is refused also when four valid days remain. An intense day outside four training days is refused. "The week built from accepted days" covers the 210 choices of each length.

#### 5. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Prove a four-day week through the running app and a real database.

**Contract**: The refusal step sends three days instead of four, with both intense days still among them. A new survey with four training days including today is stored exactly as sent, and the dashboard shows three videos that stay the same on reload. Another without today gives one recommended path and no videos. Both work on any weekday. Later steps keep the account state they need.

#### 6. Browser walks

**File**: `tests/e2e/main-path.spec.ts`, `tests/e2e/account-phone.spec.ts`

**Intent**: Follow the new labels, and check the part only a browser runs: the form with four days.

**Contract**: Both walks use the new questions. `main-path.spec.ts` keeps its five-day journey, and also checks that intense days cannot be ticked with three training days and can with four, before the fifth is added. `account-phone.spec.ts` saves four days and finds four after reopening the survey.

### Success Criteria:

#### Automated Verification:

- Unit and endpoint tests pass: `npm test`
- Types and lint are clean: `npx astro check` and `npm run lint`
- Browser walks pass twice in a row: `npm run e2e`
- Smoke test passes against a local preview: `BASE_URL=http://localhost:4321 npm run smoke`
- No old wording is left: a search for "five" in `src/` finds only approved lines and comments

#### Manual Verification:

- The survey reads well at three, four and five ticked days, on a phone and on a wide screen
- A stored five-day person sees the same plan on the dashboard before and after the change
- On a free day of a full four-day week, the dashboard recommends rest with the approved text and still offers the extra session
- Changing a started week from five days to four keeps the sessions already done and shows the new days at once

**Implementation Note**: The agent carries out these checks itself with local data and the browser, and shows the owner the result. Only the approvals in phase 4 wait for a person.

---

## Phase 4: Documents and release

### Overview

The documents describe what the app now does, production gets the migration, and the code goes live after it.

### Changes Required:

#### 1. Product requirements and survey specification

**File**: `context/foundation/prd.md`, `context/foundation/survey-spec.md`

**Intent**: Replace the statements that a week always has five training days.

**Contract**: PRD: FR-003, FR-012, FR-014, FR-015, the criteria of US-03, Business Logic and the Non-Goal about a sixth session say four or five days, and that the app never adds a session beyond the planned number on its own. FR-012 says that four days shipped and three are planned (`S-12`). Survey specification: the rows for `training_days` and `intense_days`, the rule about the newly chosen days, and that a changed survey reshapes the current week at once.

#### 2. Coaching specification and agent rules

**File**: `context/foundation/coaching-week-spec.md`, `AGENTS.md`, `context/foundation/test-plan.md`

**Intent**: Remove the notes that four days wait for `S-11`, and record the decision about a change in the middle of a week.

**Contract**: The specification says that the survey and database accept four or five days, that the app's tests skip only the three-day examples, and, under Inputs, that new answers apply at once and recorded sessions still count. The note about the wording of `weekly_cap` says which text goes with which week. No rule changes and version 5 stays. `AGENTS.md` updates the sentences about `SUPPORTED_WEEK_LENGTHS` and the smoke test. The test plan gets a short entry only where its statements changed.

#### 3. Production migration and release

**File**: `supabase/production-migrations.json`

**Intent**: Give production the migration before the code that needs it (`context/foundation/test-plan.md` §6.4).

**Contract**: Push the commits to the `candidate` branch and wait for `smoke`. Ask the owner to approve `npm run db:push`. Then `npm run migration-check`, `npm run migration-record`, and commit the record. Push the final commit to `candidate`, wait for `ci` and `smoke`, ask the owner, and push the same commit to `main`.

### Success Criteria:

#### Automated Verification:

- All checks without Supabase pass: `npm run release-build`
- Production has every migration: `npm run migration-check`
- `ci` and `smoke` pass for the commit that goes to `main`
- "Workers Builds: home-fit" succeeds for that commit

#### Manual Verification:

- The owner approves the production migration before it is applied
- The owner approves the push to `main`
- The live home page shows the new lines, and a four-day survey saved with a test account in production gives a four-day week

---

## Testing Strategy

### Unit Tests:

- Every four-day example, and all 210 four-day choices for composition, spacing and replay
- The limits of the survey: three, four, five and six days
- A change of days in the middle of a week, in both directions
- The rest reason for four and for five days

### Integration Tests:

- `rls-check` for the database limits, `smoke` for storing and planning a four-day week, two browser walks for the form

### Manual Testing Steps:

1. Tick three, four, five and then four days in the survey, and watch the notes and the intense days.
2. Save Mon, Tue, Wed, Thu with Mon and Wed intense as a regularly active person. The week shows light strength on Thursday.
3. With four sessions done or ahead, open a free day and read the recommendation.
4. Save five days, record a session, then save four. The recorded session stays and the coming days change.

## Performance Considerations

None. The four-day placement does at most one extra pass over four days.

## Migration Notes

- The new rule allows more than the old one, so every stored profile stays valid and the live app keeps working between the migration and the release.
- Rolling back the code after someone saved four days is unsafe for them: the old code fails for 21 of the 210 choices and shows the wrong rest reason. Prefer a fix forward. If a rollback is needed, first check whether any profile has four training days.
- The database rule cannot go back to exactly five while a four-day profile exists.

## References

- Rules and examples: `context/foundation/coaching-week-spec.md` (T8, T10, U8, WE-5), `context/foundation/coaching-week-fixtures.json` (`WE-5`, `4D-*`)
- Research: `context/archive/2026-12-22-shorter-week-coaching-rules/research.md`
- Reference implementation: `scripts/week-check.mjs:128-195`
- Release order: `context/foundation/test-plan.md` §6.4; `README.md`, "Releasing a commit"

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Database accepts four or five days

#### Automated

- [x] 1.1 Migrations apply to a clean local database: `npm run db:reset` — a42ecc7
- [x] 1.2 Generated types are up to date: `npm run db:types` leaves no difference in `src/db/database.types.ts` — a42ecc7
- [x] 1.3 Database rules and isolation hold: `npm run rls-check` — a42ecc7
- [x] 1.4 Production lacks only the new migration: `npm run migration-check` is blocked and names only it — a42ecc7
- [x] 1.5 The migration is in a commit of its own — 42e504c

### Phase 2: Coaching code plans four days

#### Automated

- [x] 2.1 Unit tests pass, with the 10 four-day examples and all 210 four-day choices: `npm test` — 4e474e1
- [x] 2.2 Examples still satisfy the specification: `npm run week-check` — 4e474e1
- [x] 2.3 Types and lint are clean: `npx astro check` and `npm run lint` — 4e474e1
- [x] 2.4 Five-day weeks are unchanged: a throwaway script finds no difference between the old and the new code in `weekTemplate` for all 210 choices, 80 activity and experience answers and progression weeks 1–6 — 4e474e1
- [x] 2.5 Mutation run on the changed lines of `coaching-week.ts` leaves no surviving mutant that a person could notice — 4e474e1

### Phase 3: Survey and wording

#### Automated

- [x] 3.1 Unit and endpoint tests pass: `npm test` — d5057fd
- [x] 3.2 Types and lint are clean: `npx astro check` and `npm run lint` — d5057fd
- [x] 3.3 Browser walks pass twice in a row: `npm run e2e` — d5057fd
- [x] 3.4 Smoke test passes against a local preview: `BASE_URL=http://localhost:4321 npm run smoke` — d5057fd
- [x] 3.5 No old wording is left: a search for "five" in `src/` finds only approved lines and comments — d5057fd

#### Manual

- [x] 3.6 The survey reads well at three, four and five ticked days, on a phone and on a wide screen — d5057fd
- [x] 3.7 A stored five-day person sees the same plan on the dashboard before and after the change — d5057fd
- [x] 3.8 On a free day of a full four-day week, the dashboard recommends rest with the approved text and still offers the extra session — d5057fd
- [x] 3.9 Changing a started week from five days to four keeps the sessions already done and shows the new days at once — d5057fd

### Phase 4: Documents and release

#### Automated

- [x] 4.1 All checks without Supabase pass: `npm run release-build` — 58eeb44
- [x] 4.2 Production has every migration: `npm run migration-check` — 58eeb44
- [x] 4.3 `ci` and `smoke` pass for the commit that goes to `main` — 58eeb44
- [x] 4.4 "Workers Builds: home-fit" succeeds for that commit — 58eeb44

#### Manual

- [x] 4.5 The owner approves the production migration before it is applied — 58eeb44
- [x] 4.6 The owner approves the push to `main` — 58eeb44
- [ ] 4.7 The live home page shows the new lines, and a four-day survey saved with a test account in production gives a four-day week
