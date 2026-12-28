# Changed Weeks, Rollback and the Calendar by Keyboard Implementation Plan

## Overview

Phase 5 of `context/foundation/test-plan.md`: add the tests that are missing for people who change their number of training
days, prove that the calendar works without a mouse, and make the rollback instruction hard to misread. No app behaviour
changes.

## Current State Analysis

The app follows the spec in every case inspected, but three small faults in the week's history pass all service tests, no
walk edits a saved survey, no walk uses the keyboard, and the rollback warning stands after the command
(`research.md`).

## Desired End State

Each named fault below makes at least one test fail for the right reason. A person who rolls back reads the check first and
can tell which commit a Cloudflare version is. The Phase 5 row says `complete`.

### Key Discoveries:

- `getToday` with the fake client is the cheapest layer that joins survey, stored days and marks: `src/lib/services/get-today.test.ts`.
- Expected values come from `coaching-week-spec.md` (P6, P8, P10, M4, M10, H2, T2, T3, T8, T9) and, for marks, from the table in
  `context/archive/2026-12-19-session-confirmation/plan.md:64-77`.
- `page.getByRole(...).click()`, `check()`, `fill()`, `focus()` and `press()` skip the tabbing; only `page.keyboard` proves it.

## What We're NOT Doing

- No change of app behaviour. If a test shows a fault, stop and ask.
- No script for the rollback check (the owner's decision, 2026-12-28).
- No change to the rule that a dropped, unanswered day stops counting once a newer day is opened. It is noted as accepted
  (the owner's decision, 2026-12-28).
- No password-reset gaps, no Safari or Firefox, no change to P6's wording.
- No push to `main` without the owner's yes, and no `npm run db:push`.

## Implementation Approach

Cheapest layer first, in the order of the test plan. Each test is written from the spec, seen to pass, then seen to fail with
its named fault, which is removed again.

## Phase 1: Changed weeks

### Overview

Prove that the plan and the calendar are right for a person with stored history after the number of days changes.

### Changes Required:

#### 1. getToday tests

**File**: `src/lib/services/get-today.test.ts`

**Intent**: A new group, "a change in the number of training days", with the three worked examples of `research.md` A, B and C.

**Contract**:

- **A.** Five days to Monday, Wednesday, Friday, saved on Tuesday evening. Tuesday's `C-I` was opened. On Wednesday the app asks
  about Tuesday; the session is `C-M` while unanswered and after a yes, and `C-I` after a no. Fault A1: ignore proposals on
  dropped days.
- **B.** Thursday's `S-M` moved to Wednesday, then Thursday dropped. On Friday the session is `C-M`, Thursday is rest and
  Wednesday shows `S-M`; after a no, Friday is `S-M` and Thursday stays rest. Fault B1: ignore a move from a dropped day.
- **C.** Viewed on Thursday: Monday `S-M` without a mark, Tuesday `C-I` `Done`, Wednesday `S-L` `No session` (M6, M7). Fault C3: fill in past days
  without the sessions on dropped days.

### Success Criteria:

#### Automated Verification:

- The new tests pass: `npx vitest run src/lib/services/get-today.test.ts`
- Each of the faults A1, B1 and C3 makes its test fail for the right reason, and is removed
- All tests, lint and types pass: `npm test`, `npm run lint`, `npx astro check`

---

## Phase 2: Browser walks

### Overview

Prove the two things only a browser runs: editing a saved survey, and using the calendar by keyboard.

### Changes Required:

#### 1. Reducing a saved survey

**File**: `tests/e2e/survey-reduce.spec.ts`

**Intent**: Risks #3 and #4. Save five days with two intense days over HTTP, reopen the survey in the browser and reduce it twice.

**Contract**: Drop an intense day: its intense tick goes, a second one must be chosen, and four days are saved. Then drop another
day: with two intense days left the save is refused with "Choose exactly one intense day."; after unticking one, three days are
saved. After each save, the reopened form shows exactly the days chosen, and the untouched answers are unchanged. Fault D1: the form
also keeps the saved intense days.

#### 2. The calendar by keyboard

**File**: `tests/e2e/dashboard-keyboard.spec.ts`

**Intent**: Risk #9. Reach every shown day, open yesterday, log a workout and read it back, with the keyboard only.

**Contract**: After setup, input is only `page.keyboard`, and each element is asserted focused before a key acts on it. Tabbing has an
upper limit instead of a fixed count. Works on every weekday, also on a Monday, when yesterday is in last week. The workout is read
back in yesterday's form. Fault F1: `tabindex="-1"` on the day link. Second fault: the form heading loses its `tabindex`.

#### 3. Shared helpers

**File**: `tests/e2e/support/`

**Intent**: Move the date and survey setup that `dashboard-calendar.spec.ts` and the new walk share into one place, if both need it unchanged.

**Contract**: `dashboard-calendar.spec.ts` keeps its assertions.

### Success Criteria:

#### Automated Verification:

- All walks pass, the new ones twice: `npm run e2e`
- Faults D1 and F1, and the heading fault, each make the new walk fail for the right reason, and are removed
- The keyboard walk passes with the clock on a Monday and on another weekday
- Lint and types pass: `npm run lint`, `npx astro check`

---

## Phase 3: Rollback instruction

### Overview

Make the check the first step of a rollback.

### Changes Required:

#### 1. README, "Rollback"

**File**: `README.md`

**Intent**: Before the command: find the commit behind the version, run the query, apply the rule. Say what people would see and that rolling
forward undoes it.

**Contract**: The commit is found through GitHub's check "Workers Builds: home-fit" (Version ID). The rule: anyone with three days, not
before `1d215f3`; anyone with four, not before `58eeb44`; before `fa9ade3`, moved and extra sessions are misread.
(Corrected while building: the README names `4e474e1` for four days, the first code that plans them. `58eeb44` only records the
migration.) The warnings about
secrets, migrations and settings stay.

#### 2. Release guidance

**File**: `context/foundation/test-plan.md` §6.4

**Intent**: A change that lets the database store a new kind of survey answer updates the README's rule.

**Contract**: One short paragraph after "A migration that adds something".

### Success Criteria:

#### Automated Verification:

- The query runs on local Supabase and counts a three-day and a four-day person
- The commits in the rule are the ones that `git log` and the old code confirm, and a version id is found with the described steps
- Formatting passes: `npx prettier --check README.md context/foundation/test-plan.md`

---

## Phase 4: Test plan and full checks

### Overview

Record what shipped, and prove the whole set on a pushed branch.

### Changes Required:

#### 1. Test plan

**File**: `context/foundation/test-plan.md`

**Intent**: §2 (#11: a documented manual step instead of a release check; #9 names the new walk), §3 (Phase 5 row and list), §4 (file count),
§6.6 (a Phase 5 note with the accepted gap), §6.8 (keyboard walks).

**Contract**: No file anchors in §2's Source column. `complete` only when the checks below pass.

#### 2. Other documents

**File**: `README.md`, `AGENTS.md`

**Intent**: Mention the new walks where the existing ones are listed.

**Contract**: One phrase each, only where a list would otherwise be wrong.

### Success Criteria:

#### Automated Verification:

- `npm run release-build` passes
- `npm run e2e` passes
- `npm run smoke` passes against the production preview
- `ci` and `smoke` pass on GitHub for the pushed branch

#### Manual Verification:

- The owner decides about the push to `main`

---

## Testing Strategy

### Unit Tests:

- The three groups of Phase 1, through the real client with the fake `fetch`

### Integration Tests:

- The two walks of Phase 2, against local Supabase

### Manual Testing Steps:

1. Run the README query on local Supabase
2. Find a version's commit with the steps in the README

## References

- Research: `context/changes/testing-changed-weeks-and-rollback/research.md`
- Similar tests: `src/lib/services/get-today.test.ts:1052`, `tests/e2e/dashboard-calendar.spec.ts`, `tests/e2e/main-path.spec.ts`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Changed weeks

#### Automated

- [x] 1.1 The new tests pass — c05474e
- [x] 1.2 Each of the faults A1, B1 and C3 makes its test fail for the right reason, and is removed — c05474e
- [x] 1.3 All tests, lint and types pass — c05474e

### Phase 2: Browser walks

#### Automated

- [x] 2.1 All walks pass, the new ones twice — cc65d6f
- [x] 2.2 Faults D1 and F1, and the heading fault, each make the new walk fail for the right reason, and are removed — cc65d6f
- [x] 2.3 The keyboard walk passes with the clock on a Monday and on another weekday — cc65d6f
- [x] 2.4 Lint and types pass — cc65d6f

### Phase 3: Rollback instruction

#### Automated

- [x] 3.1 The query runs on local Supabase and counts a three-day and a four-day person — e5689d8
- [x] 3.2 The commits in the rule are confirmed, and a version id is found with the described steps — e5689d8
- [x] 3.3 Formatting passes — e5689d8

### Phase 4: Test plan and full checks

#### Automated

- [x] 4.1 `npm run release-build` passes — d066250
- [x] 4.2 `npm run e2e` passes — d066250
- [x] 4.3 `npm run smoke` passes against the production preview — d066250
- [x] 4.4 `ci` and `smoke` pass on GitHub for the pushed branch — d066250

#### Manual

- [x] 4.5 The owner decides about the push to `main` — 09b5dac
