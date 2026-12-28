<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Four-Day Week

- **Plan**: context/changes/four-day-week/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-28
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 2 observations

Done in one pass by the session that wrote the code, without separate review agents.

Checks rerun for this review: `npm test` (1423 pass), `npm run lint`, `npx astro check`, `npm run week-check` (66 cases), `npm run migration-check`. Not rerun: `rls-check`, the browser walks and `smoke`; both CI jobs passed on the released commit `58eeb44`, where the Cloudflare build also succeeded.

Pending: the second half of 4.7, a four-day survey saved in production. The owner skipped it.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — The rollback instructions do not warn about four-day profiles

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: README.md:326
- **Detail**: Once someone has saved four days, code from before `58eeb44` fails for 21 of the 210 four-day choices and gives the wrong rest reason. Only the plan's Migration Notes say so, and the plan will be archived. Someone rolling back in a hurry reads the README, which has only the general rule about migrations.
- **Fix**: Add one line to the README's "Rollback" section: before going back past `58eeb44`, check that no profile has four training days; otherwise fix forward.
- **Decision**: FIXED — one line in the README, "Rollback"

### F2 — The endpoint tests have no four-day case

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/pages/api/\_survey.test.ts, src/pages/api/\_day-path.test.ts
- **Detail**: The plan lists both files, but neither changed and the skip was not recorded. The behaviour is covered elsewhere: `survey.test.ts` checks the parsing and the stored row, `get-today.test.ts` the full four-day week, and `smoke` saves four days through the real endpoint. No test chooses the extra session in a four-day week.
- **Fix**: Add one four-day case to each file: a four-day survey is stored, and the extra session can be chosen in a full four-day week.
- **Decision**: FIXED — one four-day case in each file

### F3 — The survey note and the rest reason have their own fours and fives

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/survey/SurveyForm.tsx:714, src/lib/copy.ts:116
- **Detail**: The plan says that the form uses `TRAINING_DAY_COUNTS`, not its own numbers. Its limits do, but `trainingDaysNote` compares with 4, and `unplannedRestReason` with 5. Both are correct today. When S-12 adds three days, the note would still say "3 chosen. Choose four or five."
- **Fix**: Leave the code and note it for S-12. The texts name the numbers, so they need newly approved wording then anyway.
- **Decision**: FIXED — noted as an unknown of S-12 in `context/foundation/roadmap.md`
