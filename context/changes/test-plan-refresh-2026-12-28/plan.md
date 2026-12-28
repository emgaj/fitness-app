# Test Plan Refresh Implementation Plan

## Overview

Bring `context/foundation/test-plan.md` up to date with the app as released on 2026-12-28, and correct four statements about testing in `README.md` and `AGENTS.md`. Only documents change.

## Current State Analysis

The strategy was last reviewed on 2026-12-18. Since then, week reshaping, unplanned days, the password reset, the new look, the clickable calendar and weeks of three and four days have shipped. `research.md` in this folder compares the plan with the repository at `9f3c21d`. In short:

- The evidence, counts and dates in §1–§5 and §8 are old, and the rollback risk is missing.
- The example in §6.2 would fail if copied, four rules in §6.5 and §6.8 are too broad, and some details in §6.3, §6.4 and §6.6 are out of date.
- §6.6 has no notes for `shorter-week-coaching-rules`, `four-day-week`, `three-day-week` or `mutation-testing-baseline`, and does not list the password-reset findings that were skipped.
- The tool versions in §4 and the gates in §5 are correct.

## Desired End State

A person or agent who reads the test plan finds the risks, tools, patterns and known gaps of the app as it is now. The §6.2 example passes when copied. §3 shows Phase 5 as `not started`, so `/10x-test-plan` offers it next. `README.md` and `AGENTS.md` do not contradict the plan on the four corrected points.

### Key Discoveries:

- `getToday` reads five things: the profile, videos, proposals, answers and own workouts (`src/lib/services/todays-pick.ts:453-469`). The §6.2 example answers three. The fake records a request without an answer as unexpected (`src/lib/services/testing/fake-supabase.ts:88-90`).
- `CREATE` in `src/lib/services/get-today.test.ts:95-102` shows the full set of answers.
- Other files refer to the plan by number: the browser walks to risks #3, #4 and #7 to #10 and to "§6.8 rule 2" (`tests/e2e/dashboard-phone.spec.ts:2-5`), `scripts/rls-check.mjs:256` to §6.3, `AGENTS.md` to §6.3, §6.4 and §6.8, and `README.md:221` to §6.4.
- `/10x-test-plan` reads the §3 table and its status words, so the new row must use the same columns and `not started`.
- The Source column in §2 holds evidence, never a file and line (§1, principle 3).

## What We're NOT Doing

- No new or changed tests, app code, wording in the app, migrations or CI. The missing tests become Phase 5 of §3, with a change of its own.
- No fix for the password-reset findings F6 to F9. They are listed as known gaps.
- No change to the three exclusions in §7, apart from one note about dark mode.
- No other corrections in `README.md` or `AGENTS.md`. For example, `README.md:58` and `:350` still describe `smoke` as a test of the auth flow.
- No renumbering of risks, sections or numbered rules.
- No new check of outside facts, such as whether Astro's Container API is still experimental. Their `checked:` dates stay as they are.

## Implementation Approach

Edit in place, from strategy to cookbook to the other documents, with one commit per phase. Every fact comes from `research.md`. Before writing a sentence that names a file, function or count, look it up again in the repository, because it may have changed since.

## Critical Implementation Details

- **Numbers are referenced from code.** Add new risks, rules and rows at the end of their list. If a rule in §6.5 or §6.8 needs more detail, extend that rule instead of inserting one.
- **Dates.** Use the date on which the edit is made for "last updated" and "last reviewed". Change a `checked:` or "verified" date only for something that was checked again that day.

## Phase 1: Strategy and rollout

### Overview

Update §1–§5, §7 and §8 of `context/foundation/test-plan.md`.

### Changes Required:

#### 1. Principles and hot spots

**File**: `context/foundation/test-plan.md` (§1)

**Intent**: Make "a check counts only after it has been seen to fail" a principle, because the reviews of five changes found checks that could not fail or proved too little. Replace the old commit count.

**Contract**: "three non-negotiable principles" becomes four, and the new one is number 4. The hot-spot line gives the number of non-merge commits in the 30 days before the edit, per directory: `src/lib/services/`, `src/pages/api/`, `src/components/today/`, `src/components/survey/` and `supabase/migrations/`, without the generated types.

#### 2. Risk map

**File**: `context/foundation/test-plan.md` (§2, both tables)

**Intent**: Show today's evidence and the owner's answers of 2026-12-28, and add the rollback risk.

**Contract**:

- **#1 to #7**: update the commit counts and remove statements about the future that have come true, such as "upcoming slices" and "roadmap S-10 will change these pages". #7 keeps the lockout of 2026-12-20 as its reason and no longer says that the link's script was checked only by hand.
- **#4**: impact goes from Medium to High. The risk names a change in the number of training days as a cause. Source: owner's answer of 2026-12-28, roadmap S-11 and S-12. Its guidance adds that the plan stays right after such a change for a person with stored history.
- **#10**: the risk and its guidance add that a phone set to dark shows the same light look. Source: the fault that reached production (survey-and-account-pages-redesign review, F1).
- **#11** (new): "After a rollback, the dashboard fails for people who saved a week that the older version cannot plan". Impact High, likelihood Low. Source: four-day-week review (F1) and three-day-week plan, "Migration Notes".

  | Guidance column                     | Content for #11                                                                                                     |
  | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
  | What would prove protection         | Before a rollback, the person doing it learns whether anyone has saved answers that the older version cannot plan   |
  | Must challenge                      | Going back to a version that worked is safe                                                                         |
  | Context `/10x-research` must ground | Which stored values each older version fails on; what can read production without giving a pipeline new credentials |
  | Likely cheapest layer               | release check                                                                                                       |
  | Anti-pattern to avoid               | Testing only today's code with today's data                                                                         |

#### 3. Phase 5 of the rollout

**File**: `context/foundation/test-plan.md` (§3)

**Intent**: Record the missing tests as the next rollout phase.

**Contract**: One row: number 5, name "Changed weeks and rollback", risks #4, #9 and #11, test types "unit + integration + e2e + release check", status `not started`, change folder `—`. The goal says: prove that the plan stays right when a person with history changes the number of training days, that a rollback is not made blindly, and that the calendar works by keyboard. Below the table, a short list gives the order and the cases:

1. **Changes of day count (#4), first:** a dropped day that was opened but not answered; a moved session whose source day is dropped; past days that were never opened; a saved five-day survey reopened in the browser and reduced.
2. **Rollback (#11):** research first decides whether the query in `README.md`, "Rollback", becomes a check or stays an instruction.
3. **Keyboard (#9):** a day of the calendar is reached, opened and logged without a mouse.

The list says that asking about a dropped day is accepted behaviour (rule P10 of the coaching spec and §6.6, "Unplanned day paths"), so a test must expect it.

#### 4. Stack, exclusions and ledger

**File**: `context/foundation/test-plan.md` (§4, §7, §8 and the "Last updated" line)

**Intent**: Correct the counts, lists and dates.

**Contract**:

- **§4**: the date and the number of test files per directory (21 on 2026-12-28: nine in `src/lib/services/`, four in `scripts/`, five under `src/pages/api/`, three directly in `src/` and `src/lib/`). The word "sparse" goes. The endpoint row adds `POST /api/day-path`. The e2e row names risks #3, #4 and #7 to #10.
- **§7**: the source line also names the owner's confirmation of 2026-12-28. The snapshot row notes that a visual fault that reaches users gets a targeted check, as the dark-mode fault did in `account-phone.spec.ts`.
- **§8**: the strategy review and the stack versions get new dates. The AI-native date stays. The trigger about roadmap S-04 is replaced by a general one: a new top-3 risk from the roadmap or archive.

### Success Criteria:

#### Automated Verification:

- Formatting passes: `npx prettier --check context/foundation/test-plan.md`
- Risks #1 to #11 each appear once in the risk map and once in the guidance table, and #1 to #10 keep their subject
- The §3 row for Phase 5 has the same seven columns as the others and the status `not started`
- The number of test files in §4 equals a count of the tracked `*.test.ts` files in `src/` and `*.test.mjs` files in `scripts/`
- The versions in §4 equal the installed packages

#### Manual Verification:

- The owner agrees with the new wording of §1 and §2

**Implementation Note**: After completing this phase and all automated verification passes, pause for the owner's confirmation before the next phase.

---

## Phase 2: Cookbook

### Overview

Correct §6 of `context/foundation/test-plan.md` and add the missing patterns, notes and known gaps.

### Changes Required:

#### 1. The failure example and dates

**File**: `context/foundation/test-plan.md` (§6.1, §6.2, §6.5)

**Intent**: Make the example work when copied, and explain how to test dates in endpoints.

**Contract**:

- **§6.2 example**: add `"GET session_confirmations": [rows([])]` and `"GET own_workouts": [rows([])]`. Mention that an answer can be a function of the requests so far, for a read-back.
- **§6.1**: a rule about local dates is tested through its caller, as in `todays-pick.test.ts`, because `local-date.ts` has no test file.
- **§6.5**: a new rule 14 at the end, under a heading "Dates": an endpoint reads the clock itself, so fake only `Date`, and cover 23:30 UTC, when the local date is already tomorrow. Reference: `src/pages/api/_own-workout.test.ts`.
- **§6.5, same rule**: a test must give the same result on every weekday and at every hour. Name the two that did not: the calendar walk on Mondays and `smoke` from 10:00 UTC.

#### 2. Rules that are too broad

**File**: `context/foundation/test-plan.md` (§6.5 rules 2 and 4, §6.8 introduction and rule 2)

**Intent**: Say when each rule applies.

**Contract**:

- **§6.5 rule 2**: a missing time zone is left out of the update. Missing trainers are stored as no preference, unless the form says that it could not load the saved ones.
- **§6.5 rule 4**: the write must return what was saved, and the code compares it. The survey returns `id`; own workouts and session answers return the saved columns. For a delete, an empty list is a success and a missing list is unconfirmed.
- **§6.8 introduction**: usually one test per file; a second one is fine for the same page and risk, as in `account-phone.spec.ts`.
- **§6.8 rule 2**: find elements by role and text, never by position. A walk may measure positions or colours when that is the risk itself. The sentence about the coming redesign goes.
- **§6.8 helpers**: add `newDevice`, saving a survey through `page.request.post` when the form is not the risk, and checking the edge of each element at phone width, because the page hides sideways overflow.

#### 3. Isolation and migrations

**File**: `context/foundation/test-plan.md` (§6.3, §6.4)

**Intent**: Cover tables whose owner may delete rows, and correct the notes on dates, hooks and blocked releases.

**Contract**:

- **§6.3**: for a table whose owner may delete rows, another person's delete is `zeroRows`, and the own-row check removes a row and reads back that it is gone. Reference: `own_workouts` and `checkOwnWorkouts`.
- **§6.3 step 7**: `with check (true)` also removes the date window, so the checks for dates outside it fail too.
- **§6.3 "Dates"**: deletes have the same window, and only for a row that is not planned.
- **§6.3**: one sentence on `scripts/rls-catalog.sql`. It lists policies and grants, to compare local with hosted Supabase, and a new table must be added to its list by hand.
- **§6.4**: without `npm install`, a push is not checked and prints nothing. With the hooks but without a login or link, it is blocked.
- **§6.4 "If the release is blocked"**: two rows: files that share a version number (give the new one a later version), and a record that is missing or cannot be used (`npm run migration-record`).

#### 4. Notes and known gaps

**File**: `context/foundation/test-plan.md` (§6.6)

**Intent**: Add notes for changes that have none, list the open gaps, and correct notes that are out of date.

**Contract**:

- **New note "Shorter weeks"** for `shorter-week-coaching-rules`, `four-day-week` and `three-day-week`: what the fixtures, the survey tests (105, 210 and 210 choices), `get-today.test.ts` and `smoke` cover. Known gaps:
  - rollback, with a pointer to risk #11
  - the untested changes of day count, with a pointer to Phase 5
  - a week in which days change can hold more sessions than the new number
  - three four-day choices can end with one strength session, which the coaching spec accepts
  - saving a shorter week was not checked in production
- **New note "Mutation tests"** for `mutation-testing-baseline`: 14 unprotected behaviours were found and are now tested.
- **"Password reset"**: add the skipped findings F6 to F9 by their effect, not only their number. For F6, name all five auth endpoints that do not catch a body that is not a form, including sign-in and sign-up. Add the two faults that were found in review and fixed (F1, F2).
- **"Week reshaping"**: add that logging an earlier day can replace today's session even if it is already done, and that a hint on the form is the only protection.
- **"Session confirmation"**: `smoke` now reads which days rest. The marks in the calendar are still not checked there; the calendar walk sees "Done".
- **"Phase 3"**: the 210 choices were those of the five-day week.
- **"Browser walks"**: add the dark-mode check and what is still missing at phone width. Add that an unusual `?day=` while the calendar cannot load has no test.

### Success Criteria:

#### Automated Verification:

- Formatting passes: `npx prettier --check context/foundation/test-plan.md`
- The corrected §6.2 example passes as a temporary test, and fails at `unexpected` without the two added lines. The temporary file is then deleted
- Each file, function, fixture and npm script that this phase names exists in the repository
- The numbers of the sections, of the rules in §6.5 (1 to 13) and of the rules in §6.8 (1 to 6) still belong to the same rules
- Every finding in `research.md`, sections D and E, is in the test plan or under "What We're NOT Doing" above

#### Manual Verification:

- The owner agrees with the known gaps as they are written

**Implementation Note**: After completing this phase and all automated verification passes, pause for the owner's confirmation before the next phase.

---

## Phase 3: README, AGENTS.md and release

### Overview

Correct the four statements about testing, run every check and release the documents.

### Changes Required:

#### 1. README

**File**: `README.md` ("Smoke test", "Browser tests", "CI")

**Intent**: Describe the tests as they are.

**Contract**:

- **"Smoke test"**: the note no longer says that the script mainly guards the starter or that proper tests must be added. It says that `smoke` is one of several layers and points to `context/foundation/test-plan.md`.
- **"Browser tests"**: the list adds the calendar and the phone walks.
- **"CI"**: the `smoke` job adds `rls-check`, `catalogue-check` and the check that the generated database types are current.

#### 2. AGENTS.md

**File**: `AGENTS.md` ("Commands" and "Testing")

**Intent**: Stop calling `catalogue-check` dependency-free, because it uses the Supabase library.

**Contract**: Both places that call it dependency-free change. The other facts in those sentences stay, and so does the count of checks in "Testing".

#### 3. Release

**File**: none

**Intent**: Get the documents onto `main` the usual way.

**Contract**: Push the commits to a branch, wait for `ci` and `smoke`, then ask the owner before the same commit goes to `main` (`README.md`, "Releasing a commit"). A push to `main` deploys, although the app does not change.

### Success Criteria:

#### Automated Verification:

- Formatting passes: `npx prettier --check README.md AGENTS.md context/foundation/test-plan.md`
- All release checks pass: `npm run release-build`
- `git diff --stat` against the starting commit lists only `README.md`, `AGENTS.md`, `context/foundation/test-plan.md` and this change folder
- `ci` and `smoke` pass on the branch

#### Manual Verification:

- The owner approves the push to `main`
- After the push, "Workers Builds: home-fit" succeeds and the live home page opens

---

## Testing Strategy

### Unit Tests:

- None are added. The temporary test of the §6.2 example is deleted after it has passed and has been seen to fail.

### Integration Tests:

- None are added. `smoke`, `rls-check` and the browser walks run in CI without changes.

### Manual Testing Steps:

1. Ask a fresh agent session: "Read the project rules and `context/foundation/test-plan.md`. What should I test first for a change to the training days, and why?" It should name risk #4, the cases of Phase 5 and §6.1 or §6.2.
2. Run `/10x-test-plan --status`. It should show Phase 5 as the next phase.

These steps are optional and not needed to finish the plan.

## Migration Notes

None. A wrong statement is corrected with another commit.

## References

- Related research: `context/changes/test-plan-refresh-2026-12-28/research.md`
- Refresh rules: `.claude/skills/10x-test-plan/SKILL.md:573-580`
- Skipped findings: `context/archive/2026-12-20-password-reset/reviews/impl-review.md`, F6 to F9
- Rollback: `README.md:330`, `context/archive/2026-12-28-three-day-week/plan.md:313-314`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Strategy and rollout

#### Automated

- [x] 1.1 Formatting passes: `npx prettier --check context/foundation/test-plan.md` — 933b5a9
- [x] 1.2 Risks #1 to #11 each appear once in the risk map and once in the guidance table, and #1 to #10 keep their subject — 933b5a9
- [x] 1.3 The §3 row for Phase 5 has the same seven columns as the others and the status `not started` — 933b5a9
- [x] 1.4 The number of test files in §4 equals a count of the tracked `*.test.ts` files in `src/` and `*.test.mjs` files in `scripts/` — 933b5a9
- [x] 1.5 The versions in §4 equal the installed packages — 933b5a9

#### Manual

- [x] 1.6 The owner agrees with the new wording of §1 and §2 — 933b5a9

### Phase 2: Cookbook

#### Automated

- [x] 2.1 Formatting passes: `npx prettier --check context/foundation/test-plan.md` — b0a1602
- [x] 2.2 The corrected §6.2 example passes as a temporary test, and fails at `unexpected` without the two added lines. The temporary file is then deleted — b0a1602
- [x] 2.3 Each file, function, fixture and npm script that this phase names exists in the repository — b0a1602
- [x] 2.4 The numbers of the sections, of the rules in §6.5 (1 to 13) and of the rules in §6.8 (1 to 6) still belong to the same rules — b0a1602
- [x] 2.5 Every finding in `research.md`, sections D and E, is in the test plan or under "What We're NOT Doing" above — b0a1602

#### Manual

- [x] 2.6 The owner agrees with the known gaps as they are written — b0a1602

### Phase 3: README, AGENTS.md and release

#### Automated

- [x] 3.1 Formatting passes: `npx prettier --check README.md AGENTS.md context/foundation/test-plan.md` — 12973bf
- [x] 3.2 All release checks pass: `npm run release-build` — 12973bf
- [x] 3.3 `git diff --stat` against the starting commit lists only `README.md`, `AGENTS.md`, `context/foundation/test-plan.md` and this change folder — 12973bf
- [x] 3.4 `ci` and `smoke` pass on the branch — 12973bf

#### Manual

- [x] 3.5 The owner approves the push to `main` — 12973bf
- [x] 3.6 After the push, "Workers Builds: home-fit" succeeds and the live home page opens — 12973bf
