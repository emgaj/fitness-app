<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Survey Integrity Implementation Plan

- **Plan**: context/changes/testing-survey-integrity/plan.md
- **Scope**: Full plan (`8373003..22a20ca`)
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-19
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

All automated criteria were re-run on 2026-12-19 and pass: 451 tests, lint, types, build (no route for the test file), unchanged generated types, `rls-check`, `migration-check` and 15 smoke steps. The migration was applied to production by the agent on the user's explicit instruction, after a dry run that listed only this migration.

## Findings

### F1 — An empty reply when loading saved answers still erases the trainers

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/survey.astro:28
- **Detail**: `savedTrainersUnknown` is set only when the load returns an error. An empty 200 or 404 gives neither an error nor data (reproduced with the installed client). The form is then blank with no marker, and saving it without a trainer stores `no_preference` over the saved trainers. This is gap B by another route. The code follows the plan; the plan missed this case. Such replies are unlikely (research, gap E).
- **Fix**: Set `savedTrainersUnknown = true` whenever the load returned no row, not only on an error.
- **Decision**: FIXED

### F2 — An empty reply to the trainer list gives a 500

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/catalogue.ts:7
- **Detail**: Older code, not part of this change. `listTrainers` checks only `error`, so an empty reply returns `data: null` (reproduced). By reading the code: `POST /api/survey` then throws at `trainers.data.map`, and `SurveyForm` throws when it spreads `trainerOptions`. The person gets a 500 instead of a message. Nothing is written.
- **Fix**: Treat missing data as a failure in `listTrainers`, and add an empty-reply case for the trainer list to `_survey.test.ts`.
- **Decision**: FIXED

### F3 — The cause of a failed save is recorded nowhere

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/survey.ts:47
- **Detail**: Hiding the raw error from the person is right, but it was the only place the error appeared. If a constraint or grant mistake makes every save fail, people are told to save again and the Worker logs show no cause.
- **Fix**: In that branch, `console.error` the error code and HTTP status only. Leave out `message` and `details`, which can contain survey answers.
- **Decision**: FIXED

### F4 — Two test titles still say an invalid timezone is saved as null

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/lib/services/todays-pick.test.ts:293
- **Detail**: Phase 2 corrected this claim in the code comments, but the titles at lines 293 and 298 still make it. A null result keeps the stored zone. The assertions are right.
- **Fix**: Rename the titles to "reads an invalid zone as null" and "reads a missing value as null".
- **Decision**: FIXED
