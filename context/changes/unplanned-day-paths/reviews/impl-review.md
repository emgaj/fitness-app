<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Unplanned Day Paths Implementation Plan

- **Plan**: context/changes/unplanned-day-paths/plan.md
- **Scope**: Full plan; of Phase 6 only the smoke steps and documentation, because the release is pending
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 3 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | WARNING |

## Evidence

- One reviewer read `1d942ce..708496e`: the session that ran the implementation. There was no independent review.
- Success criteria: 6.1, 6.2 and 6.4 to 6.7 are open. They need the production migration and the release, which a person approves.
- Run on 2026-12-20: `npm test` (1118 tests), `astro check`, lint, `week-check`, the build, `rls-check`, `catalogue-check` and `smoke` (48 steps). `release-build` stops only at the migration record check. `migration-check` names only `20261220112818_add_proposal_origin_and_undo.sql`.
- That day was a Sunday, when no move is offered. A temporary copy of `smoke` in a time zone where it was Monday passed the move and its undo.
- Safeguards were broken on purpose and tests failed: the delete policy's origin and owner conditions, the order in which today is derived, the slot of each offer, and a workout logged today.
- Step 2.5 was adapted: removing only the owner condition from the delete policy does not fail `rls-check`, because the read policy still hides the row. It fails once the read policy is open too (test-plan.md §6.6).
- The approved wording was compared in six dashboard states. `none_legal` and `weekly_cap` were compared only in the code.
- `PathCard.astro` is not in the plan. It is one card shared by the recommended path and the others.

## Findings

### F1 — The smoke step for a move depends on the step before it

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs (`moveAndUndo`)
- **Detail**: After midday in Warsaw, today can already hold the "no" given in the time zone steps. Undoing the extra session removes it. Without that, a move would not free its source day and the step would fail.
- **Fix**: Say so in a comment.
- **Decision**: FIXED

### F2 — An undo in an old tab removes a newer choice

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/day-path.ts (`undoPath`)
- **Detail**: The undo names only the date. One row, easily chosen again. The same was accepted for own workouts.
- **Fix**: Accept it and list it as a known gap in test-plan.md §6.6.
- **Decision**: ACCEPTED — listed in test-plan.md §6.6

### F3 — "You moved today's session" stays after today leaves the survey

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/todays-pick.ts (`movedTo` in `deriveWeek`)
- **Detail**: It needs a move, then a survey edit that removes the source weekday, within one week. The paths on offer are correct.
- **Fix**: Accept it and list it as a known gap in test-plan.md §6.6.
- **Decision**: ACCEPTED — listed in test-plan.md §6.6
