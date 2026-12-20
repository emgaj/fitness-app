<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Browser Test Foundation

- **Plan**: context/changes/browser-test-foundation/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 1 warning, 3 observations

Two independent reviewers read the work, one against the plan and one for safety, quality and patterns. The session that wrote the code then checked each finding below before recording it.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | WARNING |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Success criteria, run again for this review: the release build passes with 1,137 unit tests, the three browser tests pass twice in a row, and the plan's four documents are formatted. The reviewer confirmed the CI, throwaway-branch and deploy claims on GitHub. The fault checks were not repeated.

## Findings

### F1 — The local-database guard misses CLOUDFLARE_ENV

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tests/e2e/support/local-supabase.ts:13, playwright.config.ts:31
- **Detail**: If `CLOUDFLARE_ENV=staging` is set and `.dev.vars.staging` exists, the app uses that file instead of `.dev.vars`, which is the one the guard checks. Reproduced with Wrangler on temporary files: the hosted address was returned although `.dev.vars` was local. The tests would then create accounts in a hosted project. Not reachable today: the variable is unset, the file does not exist, and `wrangler.jsonc` has no environments. The guard's comment is also inaccurate: while `.dev.vars` exists, only that file decides what the running app uses.
- **Fix**: Set `CLOUDFLARE_ENV: ""` in `webServer.env`, which overrides the shell and the env files, and correct the comment.
- **Decision**: FIXED. Checked with a temporary `.dev.vars.staging`: without the fix all three sign-ups went to its address, with it the tests passed on local Supabase.

### F2 — The plan does not mention the sign-in fix and the third test

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: src/components/auth/FormField.tsx:35, tests/e2e/early-typing.spec.ts
- **Detail**: The plan says "No application changes" and "No third walk". The owner chose to merge the fix, and `change.md` records both additions, but `plan.md` still excludes them.
- **Fix**: Add a short addendum to `plan.md` that points to the note in `change.md`.
- **Decision**: FIXED

### F3 — Four statements are out of date or inaccurate

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md:95, :600 and :625; tests/e2e/support/test.ts:26; change.md:39
- **Detail**:
  - `test-plan.md` §6.6 says a run that crosses midnight can fail, so repeat it. The chosen time zone is always at least 65 minutes from its own midnight, so this advice could hide a real failure. If midnight passes in Warsaw during a run, that run only stops noticing a lost time zone.
  - §6.8 says each test's header names a risk from §2, and §4 lists only risks #3, #4 and #7. `early-typing.spec.ts` protects a fixed defect and names no risk.
  - The comment on `waitUntilInteractive` says forms lose early typing. Since the fix, that is true only of the survey.
  - `change.md` says the other account forms "were not tried". The session that made the fix saw the fault in all four. The fault check of `early-typing.spec.ts` is also not recorded there; it failed without the fix.
- **Fix**: Correct the four statements.
- **Decision**: FIXED

### F4 — The reset test leaves its extra browser windows open

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: tests/e2e/password-reset.spec.ts:24, :41 and :45
- **Detail**: Three `browser.newContext()` calls are never closed. This is harmless with three tests, but S-08 to S-10 will copy the pattern, and after a failure the saved page description may come from the wrong window.
- **Fix**: Add a small `newDevice` fixture that opens a context and closes it after the test.
- **Decision**: FIXED

## Considered and not recorded as findings

- CI builds the app twice in `smoke`. The plan accepted this, and it costs only a few seconds.
- F-04 is still `in-progress` in the roadmap. Archiving the change sets it to done.
