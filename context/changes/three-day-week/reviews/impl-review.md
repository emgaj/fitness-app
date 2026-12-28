<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Three-Day Week

- **Plan**: context/changes/three-day-week/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-28
- **Verdict**: APPROVED
- **Findings**: 0 critical, 0 warnings, 3 observations

Done by the session that wrote the code and by two separate review agents: one compared the work with the plan, the other looked for safety problems and broken patterns.

Checks rerun for this review, all passed: `npm run release-build` (1568 tests, lint, types, build, record check), `npm run rls-check`, `npm run migration-check`, `npm run week-check` (66 cases), `npm run db:types` (no difference), `npm run e2e` twice, and `npm run smoke` against a local preview. On GitHub, `ci`, `smoke` and the Cloudflare build succeeded for the released commit `43724a3`. The live home page shows the two approved lines.

Not rerun: `npm run db:reset`, the comparison of old and new four- and five-day weeks, the mutation run, and the checks by hand 3.6 to 3.9. They passed during implementation. The only later change to the app's code is F3, which does not change what it does.

Not checked in production: saving a three-day survey. The plan leaves this out on purpose.

After the three fixes, `release-build` (1569 tests), `e2e` twice and `smoke` passed again. With a wrong day stored on purpose the phone walk failed, and with a changed error text the new five-day case failed. The fixes are not released.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — The phone walk counts the saved days but does not check which ones

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: tests/e2e/account-phone.spec.ts:102
- **Detail**: After saving, the walk expects three training days and one intense day, but not which ones. If the form saved the wrong intense day, this test would still pass. It is the only browser test that saves a three-day week. Unit and smoke tests check the exact stored days on the server.
- **Fix**: Expect Tue, Wed and Thu as training days and Tue as the intense day.
- **Decision**: FIXED

### F2 — One refused case does not check the error text

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/services/survey.test.ts:153
- **Detail**: The plan asks for the approved error when four or five training days have one intense day. The four-day case checks the text; the five-day case checks only which field is refused. Both use the same line of code.
- **Fix**: Check the text for five training days as well.
- **Decision**: FIXED

### F3 — The number of intense days is written twice in the app code

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/lib/services/coaching-week.ts:159, src/types.ts:49
- **Detail**: Both say "one for three training days, otherwise two". They agree today. The plan lets the coaching code keep its own check, and a test runs all 525 accepted choices through it, so a difference would be noticed.
- **Fix**: Use `intenseDayCount` in `coaching-week.ts`. The check still throws as before.
- **Decision**: FIXED

## Looked at and accepted

- `trainingDaysNote` and `intenseDaysNote` in `SurveyForm.tsx` contain numbers, because the approved texts name them. The limits themselves come from `src/types.ts`.
- The README's rollback query counts profiles for every number of training days, not only three. It covers the planned case and the four-day case with one query.
