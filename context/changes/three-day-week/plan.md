# Three-Day Week Implementation Plan

## Overview

A person can tick three training days in the survey, besides four or five, and gets a week, a daily answer and unplanned-day advice built for three days (roadmap S-12, FR-012). The coaching rules already exist (T9, T10 and U8 in `context/foundation/coaching-week-spec.md`, version 5). This change builds the app against them. The plan and advice for four and five training days stay the same.

## Current State Analysis

- **Database:** `profiles_training_days_count_distinct` allows four or five days (`supabase/migrations/20261228095240_allow_four_training_days.sql`). `profiles_intense_days_two_of_training_days` asks for exactly two intense days (`supabase/migrations/20260930100000_add_survey_answers_to_profiles.sql`), so it refuses the single intense day of a three-day week.
- **Coaching code:** `baseSlots` in `src/lib/services/coaching-week.ts` throws for any number of training days other than four or five, and for any number of intense days other than two. T9 is not built. T10 and U8 are built but tied to four days (`SHORTER_WEEK`) in two places: the repeated T3 pass and the call to `lightenAfterCardio`. U8 already compares with the number of training days.
- **Survey:** `TRAINING_DAY_COUNTS = [4, 5]` (`src/types.ts:47`) sets the limits in the form and on the server. The number two for intense days is typed into both (`src/components/survey/SurveyForm.tsx`, `src/lib/services/survey.ts`), and `trainingDaysNote` has 4 and 5 typed in.
- **Wording:** the survey and two lines on the home page (`src/pages/index.astro:75,108`) name four or five days. The rest reason for a full shorter week in `src/lib/copy.ts:113` is already used for fewer than five days and is true for three.
- **Examples:** `context/foundation/coaching-week-fixtures.json` holds 13 three-day cases. `src/lib/services/coaching-week.test.ts:30` skips them through `SUPPORTED_WEEK_LENGTHS`.

## Desired End State

A person ticks three days and one intense day, saves, and sees the week that the specification gives for those days. On a free day, the app stops recommending an extra session once the sessions done and still ahead reach three. The 13 three-day examples and all 105 three-day choices pass in the app's own tests, every four- and five-day week is the same as today, and the change is live in production.

### Key Discoveries:

- `scripts/week-check.mjs:111-126` (`placeThreeDays`) is a checked reference for T9. The app's code was ported from this file before.
- A three-day week has one intense day, and four and five days have two. This is the main difference from the four-day change: it reaches the database, the form and the server check.
- The plan is always worked out from the current answers and the recorded history (`deriveWeek`, `src/lib/services/todays-pick.ts`), so a saved survey reshapes the current week with no extra code.
- `applyGates`, the map (M1–M12) and `dayPaths` name no number of intense days. `npm run week-check` proves the rules for all 105 choices.

## What We're NOT Doing

- **No change to a coaching rule or to an example's answer.** The specification keeps version 5.
- **No automatic choice of the intense day.** When someone goes down to three days with two intense days ticked, both stay ticked and the form asks to uncheck one.
- **No limit on the week in which someone changes their days.** New days apply at once and sessions already done count (decided in `S-11`), so that week can hold more than three sessions.
- **No separate "how many days?" question** and no stored number of days.
- **No message that a shorter week gives less exercise.** The specification lists it as an accepted risk; the app promises no result.
- **No weeks of one, two, six or seven days.**
- **No test survey saved in production.** The owner chose to check only the live home page there. The `smoke` job proves saving and planning three days on the released commit.

## Implementation Approach

Work from the inside out, so that nobody can save a three-day week before the app can plan it: the database first, then the coaching code, then the survey that opens the door. All of it is released together after the production migration.

`TRAINING_DAY_COUNTS` becomes `[3, 4, 5]`. Beside it in `src/types.ts`, one function gives the number of intense days for a number of training days: one for three, two for four and five. The form and the server both use it. The coaching code keeps its own check and throws for a combination it cannot plan.

### Approved wording

Approved by the owner on 2026-12-28. Use it exactly; any other new line needs approval (`context/foundation/lessons.md`).

| Where                                                                 | Text                                                                                                                          |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Training days, question                                               | Which three to five days do you plan to train?                                                                                |
| Training days, note with 0–2 ticked                                   | `{n} chosen. Choose three to five.`                                                                                           |
| Training days, note with 3 ticked                                     | 3 chosen. You can add one or two more.                                                                                        |
| Training days, note with 4 ticked                                     | 4 chosen. You can add one more. _(unchanged)_                                                                                 |
| Training days, note with 5 ticked                                     | 5 of 5 chosen — uncheck a day to swap it. _(unchanged)_                                                                       |
| Training days, error (form and server)                                | Choose three to five different training days.                                                                                 |
| Intense days, question                                                | Which of your training days do you have the most in you?                                                                      |
| Intense days, hint before three training days are ticked              | Choose at least three training days first. Then pick one of them for a harder session, or two if you train four or five days. |
| Three training days, note with no intense day                         | 0 of 1 chosen.                                                                                                                |
| Three training days, note with one intense day                        | 1 of 1 chosen — uncheck the day to swap it.                                                                                   |
| Three training days, note with two intense days                       | 2 chosen, but a three-day week has one. Uncheck one.                                                                          |
| Three training days, error for a wrong number of intense days         | Choose exactly one intense day.                                                                                               |
| Three training days, error when the intense day is not a training day | Your intense day must be one of your training days.                                                                           |
| Four or five training days, intense-day notes and errors              | _(unchanged)_                                                                                                                 |
| Rest reason `weekly_cap`, three training days                         | Your week already has as many sessions as you planned. Take today to recover. _(unchanged, now also for three)_               |
| Home page, step 1                                                     | Say which three to five days you train, how long you have, and whether you can jump.                                          |
| Home page, last section                                               | HomeFit plans three to five training days a week, for weight loss.                                                            |

## Critical Implementation Details

- **State sequencing** — T10 runs after the gates. In a three-day week it matters only for three days in a row with the middle one intense, and only while that day still holds `C-I`.
- **User experience spec** — with too many intense days ticked, the ticked boxes must stay enabled so one can be unticked, and the unticked ones stay disabled. Saving is refused until one is left.
- **User experience spec** — while the number of training days is not allowed, the right number of intense days is unknown. The form and the server then report only the training-days error, not an intense-days error as well.
- **Timing & lifecycle** — from phase 1 until production has the migration and the record is committed, `npm run release-build` fails at its last step, `migration-record-check`. The phases therefore name the single checks instead of that script.

## Phase 1: Database accepts three days

### Overview

The database stores three, four or five different training days, with one intense day for three and two for four or five. Nothing changes for people yet, because the survey still asks for four or five.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<timestamp>_allow_three_training_days.sql`

**Intent**: Allow a three-day week with its single intense day. The migration is committed alone (`context/foundation/lessons.md`).

**Contract**: In one `alter table public.profiles`, replace two rules:

- `profiles_training_days_count_distinct` keeps its name and allows a `cardinality` of 3, 4 or 5.
- `profiles_intense_days_two_of_training_days` is dropped for `profiles_intense_days_count_of_training_days`. `intense_days` is null, or `training_days` is not null, the days are distinct and within `training_days`, and their number is 1 when there are three training days and 2 otherwise.

"Otherwise" matters: a row with a wrong number of training days then breaks only the rule for training days. The two rules for flat lists stay. Update the comments on both columns.

#### 2. Isolation check

**File**: `scripts/rls-check.mjs`

**Intent**: Prove the new limits against a real database.

**Contract**: In `checkSurveyConstraints`, three weekdays with one intense day are accepted and stored; four and five with two still are. Two and six weekdays are refused by `profiles_training_days_count_distinct`. The new intense-day rule refuses two intense days with three training days, one with four and with five, three with five, a repeated day, and a day outside three training days as well as four and five. Each refused case breaks one rule only. Restore the row the later checks expect.

### Success Criteria:

#### Automated Verification:

- Migrations apply to a clean local database: `npm run db:reset`
- Generated types are up to date: `npm run db:types` leaves no difference in `src/db/database.types.ts`
- Database rules and isolation hold: `npm run rls-check`
- Production lacks only the new migration: `npm run migration-check` is blocked and names only it
- The migration is in a commit of its own

---

## Phase 2: Coaching code plans three days

### Overview

The coaching code gives a three-day person the week, the daily answers and the unplanned-day advice of the specification. The survey still accepts only four or five days, so nobody sees it yet.

### Changes Required:

#### 1. Placement for three days

**File**: `src/lib/services/coaching-week.ts`

**Intent**: Build the three-day week (T9) as `placeThreeDays` in `scripts/week-check.mjs` does, and make strength light after intense cardio (T10) in every shorter week.

**Contract**: Three training days with one intense day follow the three steps of T9. `lightenAfterCardio` runs for three and four days. The repeated T3 pass stays for four days only. `baseSlots` throws unless there are three training days with one intense day, or four or five with two. The comments that say T9 is not built are updated.

#### 2. Tests

**File**: `src/lib/services/coaching-week.test.ts`, `src/lib/services/get-today.test.ts`, `src/pages/api/_day-path.test.ts`

**Intent**: Run the waiting examples, check every three-day choice, and fix the answer to a change of days in the middle of a week.

**Contract**:

- The filter `SUPPORTED_WEEK_LENGTHS` goes away, because every example now runs. The counts stay asserted: 43 five-day, 10 four-day and 13 three-day cases.
- T7 for three days runs over all 105 choices for a regularly active person: two strength sessions and one cardio session, never strength on two days in a row (Sunday to Monday included), and `I` on the intense day only. 42 choices hold `C-I` with two `S-M`, 56 hold `S-I`, `S-M` and `C-M`, and 7 hold `C-I`, `S-M` and `S-L`, with `S-L` on the day after `C-I`.
- P9 runs over the 105 choices as well.
- Two training days throw. So do three training days with two intense days, and four or five with one.
- Change in the middle of a week, regularly active, progression week 5:
  - From Mon–Fri with Mon and Tue intense, `S-I` and `C-I` done on Mon and Tue, to Mon, Wed, Fri with Wed intense: Wednesday is `C-M`, because intense cardio was yesterday, and Friday is `S-M`.
  - From Mon, Wed, Fri with Wed intense, `S-M` done on Mon, to Mon–Fri with Mon and Tue intense: Tuesday to Friday are `C-I`, `C-M`, `S-M`, `C-M`.
- `getToday` on a free day of a full three-day week recommends rest with the approved line. With one session missed, it recommends an extra session.
- The extra session can still be chosen in a full three-day week.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, with the 13 three-day examples and all 105 three-day choices: `npm test`
- Examples still satisfy the specification: `npm run week-check`
- Types and lint are clean: `npx astro check` and `npm run lint`
- Four- and five-day weeks are unchanged: a throwaway script finds no difference between the old and the new code in `weekTemplate` for all 420 choices, 80 activity and experience answers and progression weeks 1–6
- Mutation run on the changed lines of `coaching-week.ts` leaves no surviving mutant that a person could notice

---

## Phase 3: Survey and wording

### Overview

People can tick three, four or five days. Every line that names the number of days uses the approved wording.

### Changes Required:

#### 1. Allowed numbers and the server check

**File**: `src/types.ts`, `src/lib/services/survey.ts`

**Intent**: Accept three training days with one intense day on the server, from one shared source.

**Contract**: `TRAINING_DAY_COUNTS = [3, 4, 5]`, and next to it a function from the number of training days to the number of intense days. `parseSurveySubmission` uses both, with the approved errors. With a wrong number of training days it reports only the training-days error.

#### 2. Survey form

**File**: `src/components/survey/SurveyForm.tsx`

**Intent**: Let the person tick three days and one intense day, and guide someone who has one intense day too many.

**Contract**: Intense days open from three training days. Their limit follows the number of training days ticked now: one for three, two for four and five. Going from three to four days keeps the one intense day and asks for a second. Going from four to three keeps both, shows the approved note and refuses to save until one is unticked. Removing a training day still removes its own intense choice. The section counts as complete only with the right number of intense days. The form types in no limits of its own.

#### 3. Home page

**File**: `src/pages/index.astro`

**Intent**: Tell visitors that three days are possible.

**Contract**: The two approved lines. "Answer nine questions" stays true.

#### 4. Unit and endpoint tests

**File**: `src/lib/services/survey.test.ts`, `src/pages/api/_survey.test.ts`

**Intent**: Cover the new limits where they are decided.

**Contract**: Three days with one intense day are accepted and stored. Two and six days are refused, also when a repeated or unknown day would bring two valid days to three. Two or no intense days with three training days, one with four or five, and an intense day outside three training days are refused with the approved errors. A wrong number of training days gives one error. "The week built from accepted days" also covers the 105 three-day choices.

#### 5. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Prove a three-day week through the running app and a real database.

**Contract**: The refusal step sends two training days with both intense days among them, instead of three. A survey with three training days including today and one intense day is stored exactly as sent, the week strip shows sessions on exactly those days, and the dashboard shows three videos that stay the same on reload. Another without today gives one recommended path and no videos. The four-day steps stay. Everything works on any weekday, and later steps keep the account state they need.

#### 6. Browser walks

**File**: `tests/e2e/main-path.spec.ts`, `tests/e2e/account-phone.spec.ts`

**Intent**: Follow the new labels, and check what only a browser runs: the changing limit on intense days.

**Contract**: Both walks use the new questions. `main-path.spec.ts` keeps its five-day journey, and checks that intense days are closed with two training days and open with three, and that one intense day is the limit until a fourth training day is ticked. `account-phone.spec.ts` ticks four days and two intense days, then unticks a normal day: both intense days stay ticked, the approved note shows, and saving is refused. After one is unticked, the survey saves, and reopening it shows three training days and one intense day.

### Success Criteria:

#### Automated Verification:

- Unit and endpoint tests pass: `npm test`
- Types and lint are clean: `npx astro check` and `npm run lint`
- Browser walks pass twice in a row: `npm run e2e`
- Smoke test passes against a local preview: `BASE_URL=http://localhost:4321 npm run smoke`
- No old wording is left: a search for "four or five" and "which two" in `src/` and `tests/` finds only approved lines and comments that are still true

#### Manual Verification:

- The survey reads well at two, three, four and five ticked days, and with one intense day too many, on a phone and on a wide screen
- Stored four-day and five-day people see the same plan on the dashboard before and after the change
- On a free day of a full three-day week, the dashboard recommends rest with the approved text and still offers the extra session
- Changing a started week from five days to three keeps the sessions already done and shows the new days at once

**Implementation Note**: The agent carries out these checks itself with local data and the browser, and shows the owner the result. Only the approvals in phase 4 wait for a person.

---

## Phase 4: Documents and release

### Overview

The documents describe what the app now does, production gets the migration, and the code goes live after it.

### Changes Required:

#### 1. Product requirements and survey specification

**File**: `context/foundation/prd.md`, `context/foundation/survey-spec.md`

**Intent**: Replace the statements that a week has four or five training days and always two intense days.

**Contract**: PRD: US-03, FR-003, FR-012, FR-014, FR-015, Business Logic and the Non-Goal about growing the week say three to five days; FR-003 also says one intense day for three training days and two otherwise. FR-012 says that the three-day week shipped with `S-12`. History in the "Socratic" notes stays. Survey specification: the rows for `training_days` and `intense_days`, with the new questions, and any other sentence that names the numbers.

#### 2. Coaching specification, agent rules, test plan and rollback note

**File**: `context/foundation/coaching-week-spec.md`, `AGENTS.md`, `context/foundation/test-plan.md`, `README.md`

**Intent**: Remove the notes that three days wait for `S-12`, and warn about a rollback.

**Contract**: The specification says that the survey and database accept three to five days, and that the app's tests run every example. No rule changes and version 5 stays. `AGENTS.md` updates the sentences about supported week lengths and the smoke test. The test plan changes only where its statements changed. The README's "Rollback" section adds that code from before this release cannot plan a three-day week, with the query for profiles with three training days, and names the commit.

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
- The live home page shows the two new lines

#### Manual Verification:

- The owner approves the production migration before it is applied
- The owner approves the push to `main`

---

## Testing Strategy

### Unit Tests:

- Every three-day example, and all 105 three-day choices for composition, spacing and replay
- The limits of the survey: two, three and six training days, and the number of intense days for each length
- A change of days in the middle of a week, in both directions
- Rest and the extra session on a free day of a three-day week

### Integration Tests:

- `rls-check` for the database limits, `smoke` for storing and planning a three-day week, two browser walks for the form

### Manual Testing Steps:

1. Tick two, three, four and five days in the survey, then go back to three, and watch the notes and the intense days.
2. Save Mon, Tue, Wed with Tue intense as a regularly active person in progression week 1. The week shows strength, intense cardio and light strength.
3. With three sessions done or ahead, open a free day that does not follow an intense session, a run of three days or, for a beginner, any session, and read the recommendation. No session may be left that can move to that day.
4. Save five days, record a session, then save three. The recorded session stays and the coming days change.

## Performance Considerations

None. T9 looks at three days once.

## Migration Notes

- The new rules allow more than the old ones, so every stored profile stays valid and the live app keeps working between the migration and the release.
- Rolling back the code after someone saved three days is unsafe for them: the old code throws for every three-day week, so their dashboard fails. Prefer a fix forward. If a rollback is needed, first check whether any profile has three training days.
- The database rules cannot go back while a three-day profile exists.

## References

- Rules and examples: `context/foundation/coaching-week-spec.md` (T9, T10, U8, WE-6), `context/foundation/coaching-week-fixtures.json` (`WE-6`, `3D-*`)
- Same change for four days: `context/archive/2026-12-23-four-day-week/plan.md` and its `reviews/impl-review.md`
- Reference implementation: `scripts/week-check.mjs:111-126`
- Roadmap item: `context/foundation/roadmap.md`, S-12
- Release order: `context/foundation/test-plan.md` §6.4; `README.md`, "Releasing a commit"

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Database accepts three days

#### Automated

- [x] 1.1 Migrations apply to a clean local database: `npm run db:reset` — afa193b
- [x] 1.2 Generated types are up to date: `npm run db:types` leaves no difference in `src/db/database.types.ts` — afa193b
- [x] 1.3 Database rules and isolation hold: `npm run rls-check` — afa193b
- [x] 1.4 Production lacks only the new migration: `npm run migration-check` is blocked and names only it — afa193b
- [x] 1.5 The migration is in a commit of its own — 314f47d

### Phase 2: Coaching code plans three days

#### Automated

- [x] 2.1 Unit tests pass, with the 13 three-day examples and all 105 three-day choices: `npm test` — 1d215f3
- [x] 2.2 Examples still satisfy the specification: `npm run week-check` — 1d215f3
- [x] 2.3 Types and lint are clean: `npx astro check` and `npm run lint` — 1d215f3
- [x] 2.4 Four- and five-day weeks are unchanged: a throwaway script finds no difference between the old and the new code in `weekTemplate` for all 420 choices, 80 activity and experience answers and progression weeks 1–6 — 1d215f3
- [x] 2.5 Mutation run on the changed lines of `coaching-week.ts` leaves no surviving mutant that a person could notice — 1d215f3

### Phase 3: Survey and wording

#### Automated

- [x] 3.1 Unit and endpoint tests pass: `npm test` — 3377c83
- [x] 3.2 Types and lint are clean: `npx astro check` and `npm run lint` — 3377c83
- [x] 3.3 Browser walks pass twice in a row: `npm run e2e` — 3377c83
- [x] 3.4 Smoke test passes against a local preview: `BASE_URL=http://localhost:4321 npm run smoke` — 3377c83
- [x] 3.5 No old wording is left: a search for "four or five" and "which two" in `src/` and `tests/` finds only approved lines and comments that are still true — 3377c83

#### Manual

- [x] 3.6 The survey reads well at two, three, four and five ticked days, and with one intense day too many, on a phone and on a wide screen — 3377c83
- [x] 3.7 Stored four-day and five-day people see the same plan on the dashboard before and after the change — 3377c83
- [x] 3.8 On a free day of a full three-day week, the dashboard recommends rest with the approved text and still offers the extra session — 3377c83
- [x] 3.9 Changing a started week from five days to three keeps the sessions already done and shows the new days at once — 3377c83

### Phase 4: Documents and release

#### Automated

- [x] 4.1 All checks without Supabase pass: `npm run release-build` — 43724a3
- [x] 4.2 Production has every migration: `npm run migration-check` — 43724a3
- [x] 4.3 `ci` and `smoke` pass for the commit that goes to `main` — 43724a3
- [x] 4.4 "Workers Builds: home-fit" succeeds for that commit — 43724a3
- [x] 4.5 The live home page shows the two new lines — 43724a3

#### Manual

- [x] 4.6 The owner approves the production migration before it is applied — 43724a3
- [x] 4.7 The owner approves the push to `main` — 43724a3
