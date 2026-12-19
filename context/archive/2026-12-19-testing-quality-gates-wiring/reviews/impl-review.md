<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Quality-Gates Wiring

- **Plan**: context/changes/testing-quality-gates-wiring/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-19
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 3 observations

Reviewed `5ff8844..5a0f13d` with two independent reviewers. `npm run release-build` passes (522 tests). The live
ruleset was read through the API and matches the plan. The hook was run with real Vitest: exit 0 for a good
`survey.ts`, exit 2 for a broken one.

Not verified again: the Cloudflare dashboard values, the two refused pushes to `main`, the empty bypass list (hidden
from the read-only account), that the record equals production today, and the hook in a new Claude Code session.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

## Findings

### F1 — Two migration files with the same version both count as applied

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/migration-state.mjs, `compare()`
- **Detail**: Files are compared with production by version number only. If a new migration reuses a version that
  production already has, it counts as applied although its SQL never ran. Reproduced: with an added
  `20261217120000_other.sql`, the record check printed "OK - 8 migration(s) checked" and exited 0. The live check uses
  the same function. `smoke` probably fails on such a release (not run), but `npm run deploy` does not run `smoke`. The
  comparison is older than this change, which extends it to the deploy build.
- **Fix**: In `compare()`, report files that share a version before looking at production, with a message of their own,
  and add tests.
- **Decision**: FIXED

### F2 — The release steps do not say to check that the deploy succeeded

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: README.md, "Releasing a commit"; context/foundation/test-plan.md §6.6, Phase 4
- **Detail**: For `075a910`, `ci` and `smoke` passed and the push to `main` was accepted, but the Cloudflare build failed,
  so the commit was not deployed. `5a0f13d` fixed it. The README steps end at `git push origin main`, and its problem
  table has no row for this case. The test plan does not mention the incident.
- **Fix**: Add a step to check the "Workers Builds: home-fit" result and a row to the problem table in the README, and a
  line to §6.6.
- **Decision**: FIXED

### F3 — A forgotten `it.only` passes the local release script

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: vitest.config.ts, the `test` block
- **Detail**: Vitest refuses `.only` only when `CI` is set. Reproduced: a file with `it.only` next to a failing test exits 0
  without `CI` and 1 with it. GitHub Actions sets `CI`, so `main` is protected. A manual `npm run deploy` is not.
- **Fix**: Set `allowOnly: false`. Using `.only` while debugging then needs `--allowOnly`.
- **Decision**: FIXED

### F4 — The CI workflow does not limit its token

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: .github/workflows/ci.yml
- **Detail**: There is no `permissions:` block, so the jobs get the repository's default token rights, which could not be
  read. The workflow now runs on every branch and runs install scripts from npm packages. The missing block is older
  than this change.
- **Fix**: Add `permissions: contents: read` at the top level.
- **Decision**: FIXED

### F5 — Two texts still describe the old situation

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/deployment-plan.md:383; scripts/assert-migrations.mjs:3
- **Detail**: The deployment plan's table calls `ci` and `smoke` "advisory only", against the new note on D2. The script
  header says CI cannot see a migration that production lacks; CI now checks this against the record.
- **Fix**: Correct both lines.
- **Decision**: FIXED
