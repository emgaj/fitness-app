<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Changed Weeks, Rollback and the Calendar by Keyboard

- **Plan**: context/changes/testing-changed-weeks-and-rollback/plan.md
- **Scope**: Full plan (step 4.5, the owner's decision about `main`, is still open)
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-28
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 1 warning, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | PASS    |

## Evidence

- Run again on `1a266d1`: `release-build` passed (1,576 tests), `e2e` 9 passed, `smoke` passed against the preview, Prettier clean. GitHub: `ci` and `smoke` passed on `1a266d1`.
- Faults A1, B1 and C3 injected again: 3, 2 and 1 failures, all for the right reason; restored. The browser faults (D1, F1, heading) were not injected again; the app code has not changed since they were.
- A reviewer worked out the expected values of cases A, B and C from the spec, and they agree with the tests.

## Findings

### F1 — The rollback check says nothing when it finds nothing

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: README.md:324-344
- **Detail**: The search for a version's commit prints nothing for a version older than 50 commits, one from `npm run deploy`, an old `main` or a mistyped ID. `git merge-base ... && echo contains` also prints nothing when the answer is no. The README does not say what an empty answer means, so a person under pressure may skip the check. The command also shows only the three-day commit.
- **Fix**: Add "If nothing is printed, the commit is unknown: do not roll back to that version until you have found it.", and make the second command print an answer both ways, with `<required commit>` in place of `1d215f3`.
- **Decision**: FIXED

### F2 — The plan and research name another commit for four days

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: plan.md:139, research.md:129-134, README.md:335
- **Detail**: The plan and research say `58eeb44`; the README says `4e474e1`. The README is right: `4e474e1` is the first code that plans four days, and `58eeb44` only records a migration. The change is written down nowhere, so a later reader could "correct" the README.
- **Fix**: Add a one-line note to plan.md and research.md.
- **Decision**: FIXED

### F3 — Two outdated statements about Phase 5 in the test plan

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md:88,92
- **Detail**: The Phase 5 row still lists "release check", but the owner decided against a script and none was built. The text says the risks were covered "in this order" with rollback before keyboard; the keyboard walk came first.
- **Fix**: Replace "release check" with "documented manual step" and delete "in this order".
- **Decision**: FIXED

### F4 — The survey walk leaves out two things the plan names

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: tests/e2e/survey-reduce.spec.ts:15-31,63-67
- **Detail**: The plan says a second intense day "must be chosen", but the walk never tries to save with one. The server rule is tested (`src/lib/services/survey.test.ts:188`); the form's own refusal is not. The comment says the second list shows every untouched answer, but the goal is missing. It has only one allowed value, so checking it would prove nothing today.
- **Fix**: Try to save with one intense day and expect "Choose exactly two intense days."; say in the comment why the goal is left out.
- **Decision**: FIXED

### F5 — The phone dashboard walk keeps its own copy of the shared setup

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: tests/e2e/dashboard-phone.spec.ts:16-60
- **Detail**: The time zone choice, survey answers and save request are now in `tests/e2e/support/`, but this older walk still has them inline. The plan allowed that. A new required survey answer would have to be added in both places.
- **Fix**: Use `support/calendar.ts` and `saveSurvey` there, with its assertions unchanged.
- **Decision**: FIXED
