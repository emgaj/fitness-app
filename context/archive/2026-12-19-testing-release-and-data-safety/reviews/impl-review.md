<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Release and Data Safety

- **Plan**: context/changes/testing-release-and-data-safety/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-19
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Success criteria

Run on `0287dae`: 385 tests, lint, type check, build, formatting and `rls-check` (148 assertions) pass. A push to a branch other than `main` exits 0.

Not re-run: `npm run db:reset` (it deletes local data) and the checks that read production (2.6 to 2.8). Their progress rows record that they passed during implementation.

## Findings

### F1 — The push check is silently skipped in a new worktree or on an older branch

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: .husky/pre-push:1; README.md "One-time setup for each clone"; test-plan.md §6.4, §6.6
- **Detail**: Reproduced with throwaway repositories. A push to `main` was blocked from the normal checkout, but went through with no message from (a) a new git worktree, where the gitignored `.husky/_` folder does not exist, and (b) a checkout of a branch from before this change, where `.husky/pre-push` does not exist. The docs say setup is needed once per clone, and this gap is not listed.
- **Fix**: Document both cases in README and §6.6, say that each worktree needs `npm install` and `supabase link`, and hand the gap to rollout Phase 4 with the GitHub merge gap.
  - Strength: Honest now, and a gate inside the deploy build closes all the bypasses together.
  - Tradeoff: Until Phase 4, a push from a fresh worktree still depends on memory.
  - Confidence: HIGH — both cases reproduced.
  - Blind spot: Phase 4's design is not decided.
- **Decision**: FIXED — documented in README, AGENTS.md, §6.4 and §6.6; handed to Phase 4. Verified that the setup makes a new worktree block.

### F2 — rls-check does not verify that it targets local Supabase

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/rls-check.mjs:847
- **Detail**: README tells people who use a hosted project to put its URL in `.env`, the file `rls-check` loads. The script would then create accounts and attempt writes there. Only documentation forbids it. The gap predates this change, but the change adds write attempts. From reading the code; not run against a hosted project.
- **Fix**: Exit before the first sign-up unless the URL's host is `127.0.0.1`, `localhost` or `[::1]`.
- **Decision**: FIXED — stops before the first sign-up unless the host is local.

### F3 — A weakened UPDATE policy alone is not detected, and a comment says otherwise

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: scripts/rls-check.mjs:720; test-plan.md §6.6
- **Detail**: The plan lists "an update policy without the ownership test" as a regression caught. Reproduced: with the `day_proposals` UPDATE policy set to `true`, every assertion passes. The rows stay protected, because a filtered update also needs the SELECT policy and the API refuses one without a filter. The comment says that omitting `.select()` avoids hiding a broken "INSERT or UPDATE policy", which is true only for INSERT. The limit is missing from §6.6.
- **Fix**: Correct the comment and add the limit to §6.6.
- **Decision**: FIXED — comment corrected, limit added to §6.6.

### F4 — A column-level write grant on a shared table is not detected

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: scripts/rls-check.mjs:306, :320
- **Detail**: Reproduced: after `grant update (title) on public.videos to authenticated`, every assertion passes, because the update attempt changes only `is_active`. A permissive policy would also be needed before anyone could change a title.
- **Fix**: For shared tables, attempt the update once per column.
  - Strength: Closes the gap with the existing refusal helper.
  - Tradeoff: More requests, and `change` must give a value for every column.
  - Confidence: HIGH — the gap was reproduced.
  - Blind spot: Column-level INSERT grants need the same thought.
- **Decision**: FIXED — every column is tried alone, for insert as well as update. Values come from an existing row, so none need maintaining. Two column grants now fail the check.

### F5 — A correctly locked-down view would fail the check

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/rls-check.mjs:59; test-plan.md §6.3
- **Detail**: Views must be classified, but Postgres answers "permission denied for view", which the helper does not accept. It fails safe. There are no views today.
- **Fix**: State in §6.3 that views are not supported yet and need a change to the script first.
- **Decision**: FIXED — §6.3 says views are not supported yet.

### F6 — Two small omissions in the cookbook

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: test-plan.md §6.3 step 2, §6.4 removal step 4
- **Detail**: A shared table must also contain at least one row, or the read assertion fails. When pushing a removing migration, the regenerated `database.types.ts` must go with it, or the CI types guard fails.
- **Fix**: Add both to the steps.
- **Decision**: FIXED — both details added.

### F7 — The 60-second limit is not a hard limit and has no test

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/assert-migrations.mjs:92
- **Detail**: With a stand-in that ignores SIGTERM and a 3-second limit, the script waited 12.7 seconds. The result is still "blocked". The timeout and launch-failure branches have no test.
- **Fix**: Add `killSignal: "SIGKILL"` and a test for the launch failure.
- **Decision**: FIXED — SIGKILL added (a stubborn stand-in now stops at the limit) and a launch-failure test. The timeout itself has no committed test.

## Accepted without a finding

- `prepare: husky` fails an install without devDependencies. CI and the deploy build install them.
- A push to `main` of any remote is checked, not only the one that deploys. This is the safe direction.
- The script removes `SUPABASE_PROJECT_ID` and `SUPABASE_WORKDIR` from the CLI's environment. Not in the plan, but justified and tested.
