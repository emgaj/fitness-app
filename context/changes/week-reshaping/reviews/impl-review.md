<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Week Reshaping Implementation Plan

- **Plan**: context/changes/week-reshaping/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4, 5, 6
- **Date**: 2026-12-20
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Evidence

- Two independent reviewers read `ca3901f..898939a`: one against the plan, one for safety and patterns.
- Re-run for this review: `npm run release-build` (805 tests), `rls-check`, `catalogue-check`, `migration-check`. `smoke` was not re-run; it passed in CI for 898939a.
- Step 6.6 was checked on 2026-12-20 in production with the owner's account: light cardio logged for Saturday changed Sunday from cardio · moderate to strength · moderate, it survived a reload, and removing the entry restored the plan.
- F1 was reproduced with `weekPlan`. F2 was confirmed by reading the code, not by running it.

## Findings

### F1 — A late-logged workout can put strength on two days in a row

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/coaching-week.ts:271 (`recompute`), src/lib/services/recorded-sessions.ts:38
- **Detail**: A past day that has not been answered is assumed done with the recomputed session, not the one the app stored and showed. Reproduced: regularly active, w = 5, Mon–Fri, intense Mon and Tue. Thursday showed S-M and is unanswered. On Friday the person logs Wednesday as S-L. The engine now assumes Thursday was C-M and answers S-M for Friday, which breaks H1. Answering "Yes" for Thursday corrects Friday to C-M. The code follows the letter of spec P4, so the gap is in the spec. The reviewer counted 183 of 3,000 combinations that propose strength after a stored strength day.
- **Fix**: Pass the stored proposals of past unanswered days to `weekPlan` and assume those slots instead of recomputed ones; amend spec P4/P8 and add a fixture.
  - Strength: The plan then follows what the person was actually shown, and an honest "Yes" no longer changes it.
  - Tradeoff: Touches the spec, its checker and the engine.
  - Confidence: HIGH — reproduced, and the stored rows are already read.
  - Blind spot: Days whose row was never created still use the recomputed session.
- **Decision**: FIXED — differently from the proposal: the day still being asked about counts as done with the slot that was shown, so the engine is unchanged (spec P8, version 3). Older unanswered days stay as they were, because the app shows them as "No session".

### F2 — Logging an earlier day replaces today's session, even if it is already done

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/todays-pick.ts:176 (`todayRowAction`), :435 (update)
- **Detail**: Someone does today's S-I in the morning and logs yesterday's strength in the evening. Today's row is rewritten to C-I with other videos, and tomorrow the app asks about a cardio session they did not do. The original is not kept. Replanning at once is what the plan asked for, but the plan did not consider a session that is already done. Workaround: log today's session as an own workout.
- **Fix A ⭐ Recommended**: Add a short hint to the form: log today's workout first if it is already done.
  - Strength: Small, no new data or rules; logging today already protects the day.
  - Tradeoff: Relies on people reading it. Needs approved wording.
  - Confidence: MED — correct, but depends on behaviour.
  - Blind spot: None significant.
- **Fix B**: Let people confirm today's proposed session the same day, and freeze the row once confirmed.
  - Strength: Removes the problem.
  - Tradeoff: New screen state, rules, wording and tests; closer to a feature than a fix.
  - Confidence: MED — changes the S-03 rule that only earlier days can be answered.
  - Blind spot: Interaction with S-06.
- **Decision**: FIXED via Fix A — hint on the form, wording approved on 2026-12-20

### F3 — No test that unopened past days show the reshaped week

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/services/todays-pick.ts:305, src/lib/services/get-today.test.ts
- **Detail**: The code is correct, but passing the template instead of the reshaped week there leaves every test green.
- **Fix**: Add one `getToday` test with an unopened past day whose answer differs from the template.
- **Decision**: FIXED — `get-today.test.ts`; seen to fail when the template is passed instead

### F4 — Changing training days changes how past own workouts count

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/coaching-week.ts:173 (`isOffPlan`)
- **Detail**: "Off-plan" is judged against the current survey, so a survey edit can add or remove an advised rest day.
- **Fix**: Accept it and list it as a known gap in test-plan.md §6.6.
- **Decision**: ACCEPTED — listed in test-plan.md §6.6

### F5 — "Remove" in an old tab can delete a newer entry

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/own-workout.ts (delete by `user_id` and `local_date`)
- **Detail**: If another tab replaced the entry, removing the old one deletes the new one. One row, easily entered again.
- **Fix**: Accept it and list it as a known gap in test-plan.md §6.6.
- **Decision**: ACCEPTED — listed in test-plan.md §6.6

### F6 — Moving to a time zone further west can hide today's entry for a day

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/recorded-sessions.ts:63 (`readOwnWorkouts`)
- **Detail**: An entry dated tomorrow in the new zone is hidden, then shows "Done for today" when that date arrives. It can be removed then.
- **Fix**: Accept it and list it as a known gap in test-plan.md §6.6.
- **Decision**: ACCEPTED — listed in test-plan.md §6.6
