<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Test Plan Refresh

- **Plan**: context/changes/test-plan-refresh-2026-12-28/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-28
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Reviewed: `9f3c21d..fb6862a`. For a change of documents, "Safety & Quality" means that each statement is true and safe to follow.

Checks run again, all passed: formatting, `astro sync`, lint, `astro check`, `week-check`, 1569 tests, build and `migration-record-check`. CI passed on `12973bf`, the Cloudflare build succeeded and the live home page opened.

Plan drift: nothing planned is missing, no existing number changed, and nothing from "What We're NOT Doing" was done. The document says that `smoke` failed "between 10:00 and 11:00 UTC", where the plan said "from 10:00 UTC". The document is right (`dd1ec98`).

## Findings

### F1 — Phase 5 cites a rule that does not say what is claimed

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:95
- **Detail**: The list says that asking about a dropped day is accepted by "rule P10 of `coaching-week-spec.md`". P10 says only that a declined day breaks a run and that an unanswered day still counts. The rule about a day that is still being asked about is P8, and it does not mention dropped days. That it is accepted stands only in §6.6, "Unplanned day paths". A test written from P10 would have the wrong source for its expected value. The plan and the research contain the same mistake.
- **Fix**: Cite §6.6 for the question, and P8 for the rule that the day counts as done until it is answered.
- **Decision**: FIXED — §3 cites §6.6 and P8; `research.md` corrected too. The plan keeps its text, because its phases are not edited after approval

### F2 — "No test covers" is too broad for two of the four cases

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:94-98
- **Detail**: Two of the cases are partly tested:
  - **A dropped day, opened but not answered:** on the same day, `smoke` (surveys E to F and G to H), `_day-path.test.ts:293` and `get-today.test.ts:1333` cover it. Being asked about it on a later day is not covered.
  - **Past days that were never opened:** `smoke` checks which days rest after a change, except on a Monday, when the week has no past days. It does not check which session or mark those days show.
- **Fix**: Narrow the two cases to what is untested.
- **Decision**: FIXED — both cases narrowed

### F3 — The rule for saves leaves out the one save that works differently

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:409-414 (§6.5, rule 4)
- **Detail**: The rule says to end the write with `.select(…).single()`. Today's row and a chosen path are written without it and then read back, because two tabs may write at once (`storeProposal`, `src/lib/services/todays-pick.ts:582-627`). Someone who follows the rule there would break that protection. It also does not fit §6.2, which describes the read-back. The research and the plan leave out this exception too.
- **Fix**: Add the exception to rule 4 and name `storeProposal`.
- **Decision**: FIXED — exception added, naming `storeProposal`

### F4 — The clock rule does not fit tests of time limits

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:447 (§6.5, rule 14)
- **Detail**: "Fake only `Date` and let timers run" is right for dates. `_password-reset.test.ts` and `auth-timeout.test.ts` fake the timers too, because they test time limits and delays.
- **Fix**: Add that a test of a time limit fakes the timers as well, as `src/auth-timeout.test.ts` does.
- **Decision**: FIXED — time limits added to rule 14

### F5 — An old line contradicts a new one about the account pages

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:663-668 (§6.6, "Browser walks")
- **Detail**: The old line says that "the other account pages are walked on a desktop screen only". The new one says that no walk opens the sign-up page, which is right.
- **Fix**: Change the old line to "the password-reset pages".
- **Decision**: FIXED — now "the password-reset pages"

### F6 — "The push is blocked" holds only for `main`

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:320-322 (§6.4)
- **Detail**: Without the Supabase login or link, only a push to `main` is blocked. For any other branch the script stops before it reads production (`scripts/assert-migrations.mjs:71-72`).
- **Fix**: Write "a push to `main` is blocked".
- **Decision**: FIXED — now "a push to `main`"

### F7 — Five details are not exact

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/test-plan.md:30, 73, 164, 666, 699
- **Detail**:
  - §1: "Reviews of five changes" leaves out a sixth, the clickable calendar (F5 of its review).
  - Risk #10: the dark-mode test opens only the survey, not sign-in.
  - §6.1: `todays-pick.test.ts` tests most of `local-date.ts`, but not `isIsoDate`.
  - §6.6: the list of dashboard states not checked at phone width leaves out a workout logged for today.
  - §6.6: saving a three-day week in production was left out on purpose. The note does not say so.
- **Fix**: Correct the five details.
- **Decision**: FIXED — all five corrected
