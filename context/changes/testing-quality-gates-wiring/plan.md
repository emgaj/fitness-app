# Quality-Gates Wiring Implementation Plan

## Overview

Make the tests and checks built in rollout Phases 1–3 block a production release, whether it arrives by `git push` or
by a merge on GitHub, and give Claude fast test feedback after each edit. This is Phase 4 of
`context/foundation/test-plan.md`.

## Current State Analysis

- A push to `main` starts Cloudflare Workers Builds and GitHub Actions independently. Cloudflare runs lint, types and
  the build, but not the tests, and does not wait for GitHub.
- `main` has no branch protection and no rulesets. Three pushes were deployed although `smoke` had failed.
- The migration check runs only in the local pre-push hook and in `predeploy`. A GitHub merge, or a checkout without
  active hooks, skips it.
- `npm run deploy` runs neither tests, lint nor type checks.
- No Claude Code hook exists in the project.

## Desired End State

- A commit reaches `main` only after `ci` and `smoke` have passed for it. This holds for direct pushes, merges and
  `git push --no-verify`, also from the owner's account.
- The Cloudflare build runs the tests and compares the release's migrations with a tracked record. A failure in
  either leaves the current version live.
- CI, Cloudflare and `npm run deploy` run the same script, `npm run release-build`.
- After Claude edits a file in `src/` or `scripts/`, failures in the related tests are reported to Claude.

Verified by seeing each gate refuse a harmless bad commit once (Phases 2 and 3).

### Key Discoveries:

- `scripts/migration-state.mjs:24-41` already compares files with production as a pure, tested function. Only its
  input format is tied to the Supabase CLI.
- A failing Cloudflare build command keeps the old version live. This was observed for lint
  (`context/foundation/deployment-plan.md`, Gate 5).
- All three past `smoke` failures happened during Supabase setup. `fe5a9ca` hit a rate limit while fetching the CLI;
  `092fdde` and `3d94980` got CLI v3, which rejects `[inbucket]` in `supabase/config.toml`. The pin in
  `.github/workflows/ci.yml:37-40` addresses these causes, and all seven `main` runs since then passed.
- `vitest related --run scripts/assert-migrations.mjs` finds no tests, because its test starts the script as a
  process. Passing the neighbouring test file as well runs all 27.
- `.github/workflows/ci.yml:3-7` runs only for `main` and for pull requests to it, so a commit on another branch
  cannot collect the checks a ruleset needs.

## What We're NOT Doing

- No new credentials: no Supabase token, publishable key or Cloudflare token in any pipeline.
- No deployment from GitHub Actions (decision D1 and `AGENTS.md`).
- No automatic retry when Supabase fails to start in CI. Re-run the job by hand.
- No permanent bypass for the owner. In an emergency the ruleset is switched off and on again.
- No `rls-check` or `smoke` in the Cloudflare build or in `npm run deploy`; both need a local Supabase.
- No live reading of production's migrations in a pipeline. The build trusts the record.
- No comparison of migration names or contents, only version numbers, as today.
- No edit hook for lint or type checks, for shell edits, or for JSON fixtures read from disk. CI covers these.
- No helper script for the two-step push; the commands are documented.

## Implementation Approach

Build the checks in git first, then connect the two controls that live outside git: the Cloudflare build command and
the GitHub ruleset. Each is changed by a human, read back, and then proven with a bad commit that would be harmless if
the gate failed: it breaks only a test or a check, never app code.

## Critical Implementation Details

- **State sequencing** — `release-build` must be on `main` before the Cloudflare build command calls it; otherwise the
  next deploy fails on a missing script. The Phase 2 proof pushes a failing test straight to `main`, so it must happen
  before the ruleset exists. The ruleset must come after CI runs on all branches; otherwise no commit could collect
  its checks.
- **Human approval** — Every push to `main`, the Cloudflare setting and the ruleset need the user's explicit go-ahead.
  The active `gh` account has only read access; changing the ruleset needs the owner's account.

## Phase 1: Migration record

### Overview

Store which migrations production has in a tracked file, and check a release against it without network or login.

### Changes Required:

#### 1. Comparison

**File**: `scripts/migration-state.mjs`, `scripts/migration-state.test.mjs`

**Intent**: Let the same decision logic take production's versions from the CLI or from the record, so both checks
give the same verdict.

**Contract**: Parsing the source is separate from comparing. The result kinds stay `ok`, `missing`, `invalid_files`
and `unreadable`, and file names are still judged before production's answer. The record has the shape
`{ "versions": ["20260927120000", …] }`: digit-only strings, sorted. Anything else is `unreadable`. Existing test
cases keep their expected results.

#### 2. Record and offline modes

**File**: `scripts/assert-migrations.mjs`, `scripts/assert-migrations.test.mjs`

**Intent**: Add one mode that writes the record after reading production, and one that compares the files on disk with
the record. The two existing modes do not change.

**Contract**:

- `--write-record` reads production exactly as today, including the check for the linked project, and writes the
  versions to `supabase/production-migrations.json`. It writes what production has, even when the release contains
  more. If production cannot be read it exits 1 and leaves the file unchanged, also with
  `ALLOW_UNREADABLE_MIGRATIONS=1`.
- `--recorded` starts no Supabase CLI, git or network call. It exits 1 for a migration missing from the record, an
  invalid file name, or a missing or malformed record; `ALLOW_UNREADABLE_MIGRATIONS` has no effect. A version that
  only the record has is a warning.
- The message for a missing migration names the files and both possible causes: not applied yet (a human runs
  `npm run db:push`), or applied but not recorded (run `npm run migration-record` and commit the file).

#### 3. Scripts and the first record

**File**: `package.json`, `supabase/production-migrations.json`

**Intent**: Make both modes easy to run and commit the current state of production.

**Contract**: `migration-record` writes the file and formats it with Prettier, as `db:types` does.
`migration-record-check` runs the offline mode. The first record is generated from production, never typed by hand.

### Success Criteria:

#### Automated Verification:

- New and existing migration tests pass: `npx vitest run scripts/migration-state.test.mjs scripts/assert-migrations.test.mjs`
- The tests cover: a missing migration, a malformed record, a missing record, an ignored override, an unchanged file after a failed read, and no CLI call in offline mode
- The committed record matches production: `npm run migration-record` leaves no diff
- The offline check passes: `npm run migration-record-check`
- The full suite, lint and type checks pass: `npm test`, `npm run lint`, `npx astro check`

#### Manual Verification:

- With one version removed from the record, `npm run migration-record-check` names the migration and its message is clear; the file is then restored

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual
confirmation before proceeding.

---

## Phase 2: One release script

### Overview

Define "releasable" once in `package.json` and use it in CI, in a manual deploy and in Cloudflare.

### Changes Required:

#### 1. Release script

**File**: `package.json`

**Intent**: Collect every check that needs no Supabase in one script, and close the untested manual path.

**Contract**: `release-build` runs, stopping at the first failure: `astro sync`, lint, `astro check`, `week-check`,
tests, build, `migration-record-check`. `astro sync` stays first because lint needs its output. The record check stays
last, so that a red `ci` on a branch with an unapplied migration means everything else passed. `deploy` becomes
`release-build` followed by `wrangler deploy`. `predeploy` keeps its secrets check and live migration check.

#### 2. CI job

**File**: `.github/workflows/ci.yml`

**Intent**: Run the same script in `ci`, so CI and the deploy build cannot drift apart.

**Contract**: The individual check steps of job `ci` become `npm run release-build`. The job names `ci` and `smoke`
do not change, because the ruleset refers to them. No secrets are added.

#### 3. Cloudflare build command (human step)

**File**: none — Cloudflare dashboard, Worker `home-fit`, build settings

**Intent**: Make the deploy build run the tests and the record check.

**Contract**: After the script is live on `main`, set the build command to `npm run release-build`. The deploy command
stays `npx wrangler deploy`, build variables stay empty, and builds for other branches stay disabled, because Phase 3
pushes branches. Read all four values back after saving.

#### 4. Proof that a failing test stops a deploy

**File**: none permanent — a temporary commit on `main`, then its revert

**Intent**: See the gate work in Cloudflare's own build image.

**Contract**: First confirm a normal deploy with the new command. Then push a commit that only breaks one test
expectation. Compare the live version before and after with `npx wrangler deployments list`. Push the revert at once
and confirm that it deploys.

#### 5. Documentation

**File**: `README.md`, `AGENTS.md`, `context/foundation/deployment-plan.md`

**Intent**: Describe the new build command, the manual deploy and the record.

**Contract**: README: "How a deploy happens", "Applying hosted Supabase migrations", "Deploying manually" and "CI".
AGENTS.md: the command list and "Environment and CI". Deployment plan: a dated note on decision D2; its original text
stays.

### Success Criteria:

#### Automated Verification:

- The release script passes locally: `npm run release-build`
- With a deliberately failing test, `npm run release-build` exits non-zero before the build; the test is then restored
- Both CI jobs pass on `main` for the commit that adds the script
- A normal commit deploys with the new build command; its Workers Builds check on GitHub succeeds
- For the failing-test commit, the Workers Builds check fails and the live version does not change
- The revert deploys successfully

#### Manual Verification:

- The Cloudflare dashboard shows the new build command, the unchanged deploy command, empty build variables and no builds for other branches after saving

**Implementation Note**: Ask before each push to `main` and before the dashboard change. Pause for manual confirmation
before proceeding.

---

## Phase 3: Protect main

### Overview

Let a commit reach `main` only after `ci` and `smoke` have passed for it.

### Changes Required:

#### 1. CI on every branch

**File**: `.github/workflows/ci.yml`

**Intent**: Let a commit collect its checks on a branch before it goes to `main`, without a pull request.

**Contract**: The push trigger covers all branches, not tags. The trigger for pull requests to `main` stays for forks.
A branch with an open pull request therefore runs twice, which is accepted.

#### 2. Ruleset (human step)

**File**: none — GitHub repository settings, Rules

**Intent**: Enforce the checks on GitHub, independent of local hooks.

**Contract**: One active ruleset for `main` with an empty bypass list. It requires the status checks `ci` and `smoke`,
with GitHub Actions as their source, and requires the branch to be up to date. It also blocks force pushes and
deletion of `main`. It does not require a pull request. Read it back through the API.

#### 3. Proof that bad commits are refused

**File**: none permanent — temporary commits on a throwaway branch

**Intent**: Show that the rule applies to the owner's account and covers the isolation check.

**Contract**: Two direct pushes to `main` must be refused by GitHub, not by the local hook:

1. a commit that only changes documentation and has no check results;
2. a commit whose `smoke` failed because an expected refusal in `scripts/rls-check.mjs` was changed. No policy and no
   app code is touched.

Afterwards, a good commit goes through the two-step push. Delete the throwaway branch with the user's agreement.

#### 4. Documentation

**File**: `README.md`, `AGENTS.md`, `context/foundation/deployment-plan.md`

**Intent**: Explain the new routine and what to do when it blocks.

**Contract**: Cover these points and remove the warnings that a GitHub merge skips the migration check:

- The two-step push: push the commit to a branch, wait for both checks, push the same commit to `main`.
- Releasing with a migration: `ci` stays red at the record check until the migration is applied and recorded.
- `smoke` failed during Supabase setup: use "Re-run failed jobs" on GitHub.
- Emergency: the owner disables the ruleset, pushes, and enables it again at once. Agents do this only on request.
- `npm run deploy` does not pass through the ruleset, so `rls-check` and `smoke` do not protect it.
- The note on D2 that `smoke` is no longer advisory.

### Success Criteria:

#### Automated Verification:

- A push to a branch without a pull request runs `ci` and `smoke`
- `gh api repos/emgaj/fitness-app/rules/branches/main` lists both required checks, the up-to-date rule, and the blocks on force pushes and deletion
- GitHub refuses a direct push of a commit without check results
- GitHub refuses a direct push of a commit whose `smoke` failed at `rls-check`
- A commit with both checks passed can be pushed to `main` and is deployed

#### Manual Verification:

- The GitHub settings show the ruleset as active with an empty bypass list
- The README steps for a normal release, a failed setup and an emergency are clear to the user

**Implementation Note**: Ask before every push to `main`. The user creates the ruleset. Pause for manual confirmation
before proceeding.

---

## Phase 4: Edit hook and test plan

### Overview

Report failures in related tests to Claude after each edit, and record the finished gates in the test plan.

### Changes Required:

#### 1. Hook script

**File**: `scripts/test-related-hook.mjs`, `scripts/test-related-hook.test.mjs`

**Intent**: Run only the tests that an edited file can affect, and stay silent when there is nothing to report.

**Contract**:

- Reads the hook's JSON from stdin and uses `tool_input.file_path`.
- Acts only on `.ts`, `.tsx` and `.mjs` files under this project's `src/` and `scripts/`, except
  `src/db/database.types.ts`. Other files exit 0 without starting Vitest. This includes files in other worktrees.
- Runs `vitest related --run` with the file, plus the neighbouring `<name>.test.<ext>` if it exists.
- Tests pass, or no test is related: exit 0, no output.
- Tests fail: exit 2 with a short output on stderr, and a note that failures can be normal in the middle of a change
  across several files.
- Invalid input, Vitest cannot start, or the script's own time limit is reached: exit 1 with one line. Claude's work
  continues.
- The script's time limit is shorter than the hook's, so that it stops its own test process.

#### 2. Hook registration

**File**: `.claude/settings.json` (new, tracked)

**Intent**: Give every Claude Code session in this repository the same feedback.

**Contract**: One `PostToolUse` command hook with matcher `Edit|Write`, started through `$CLAUDE_PROJECT_DIR`, with a
60-second timeout. No permissions or other settings.

#### 3. Test plan

**File**: `context/foundation/test-plan.md`

**Intent**: Record the finished phase and how to add to it.

**Contract**:

- §4: the branch protection finding, and the record check in the release-check row.
- §5: where each gate now runs, and removal of the closed gap.
- §6.4: the record in both release orders and for merges. The record gets its own commit or goes with the code, never
  with the migration file (`context/foundation/lessons.md`).
- New §6.7: how to add a check that must block a release. No Supabase needed: `release-build`. Supabase needed:
  `smoke`. See it fail once.
- §6.6: notes for this phase, with the known gaps below.
- Update "Last updated". The §3 status is left to `/10x-test-plan`.

Known gaps to record: the record can be edited by hand or be outdated; a manual deploy skips `rls-check` and `smoke`;
the ruleset can be left off after an emergency; the hook misses shell edits and fixtures read from disk.

#### 4. Agent rules

**File**: `AGENTS.md`

**Intent**: Say what the hook does, so that an agent does not mistake it for a gate.

**Contract**: One or two sentences in "Testing".

### Success Criteria:

#### Automated Verification:

- The hook tests pass: `npx vitest run scripts/test-related-hook.test.mjs`
- The tests cover: a failing test, a passing test, a file without tests, an ignored path, the neighbouring test file, invalid input, and the time limit
- Run by hand with sample input, the script exits 2 for a deliberately broken rule in `src/lib/services/survey.ts` and 0 after it is restored
- The release script passes: `npm run release-build`

#### Manual Verification:

- In a new Claude Code session, an edit that breaks a related test shows the failure to Claude, and an edit to a Markdown file shows nothing
- The delay after an edit is acceptable in normal work

**Implementation Note**: Project hooks run only after the folder is trusted. Pause for manual confirmation when done.

---

## Testing Strategy

### Unit Tests:

- Comparing a release with the record: equal, missing, extra, malformed and empty.
- Choosing which tests the hook runs for a file.

### Integration Tests:

- The real `assert-migrations.mjs` in a temporary repository with a stand-in `npx`, following the existing tests.
- The real hook script with a stand-in test runner.

### Manual Testing Steps:

1. Read the Cloudflare build settings back after saving.
2. Read the GitHub ruleset back after creating it.
3. Try the hook in a new Claude Code session.

## Performance Considerations

- The tests add about 5 seconds to a Cloudflare build, based on the CI timing. The limits are 20 minutes per build and
  3,000 minutes a month.
- A release now waits for CI first, which took 2 min 46 s for `ebc0a29`. This applies to documentation-only commits too.
- The hook adds about 4 to 12 seconds to an edit in `src/` or `scripts/`.

## Migration Notes

There is no database change. To undo a gate, restore the old build command in Cloudflare
(`npx astro sync && npm run lint && npx astro check && npm run build`) or disable the ruleset on GitHub. The two are
independent.

If the test suite does not run in Cloudflare's image, builds fail and the old version stays live. Restore the old
build command first, then investigate.

## References

- Research: `context/changes/testing-quality-gates-wiring/research.md`
- Test plan: `context/foundation/test-plan.md` §3 Phase 4, §5, §6.4, §6.6
- Earlier release check: `context/archive/2026-12-19-testing-release-and-data-safety/research.md`
- Similar tests: `scripts/assert-migrations.test.mjs`
- Decisions D1 and D2: `context/foundation/deployment-plan.md:66-67`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Migration record

#### Automated

- [x] 1.1 New and existing migration tests pass: `npx vitest run scripts/migration-state.test.mjs scripts/assert-migrations.test.mjs` — 93909c1
- [x] 1.2 The tests cover: a missing migration, a malformed record, a missing record, an ignored override, an unchanged file after a failed read, and no CLI call in offline mode — 93909c1
- [x] 1.3 The committed record matches production: `npm run migration-record` leaves no diff — 93909c1
- [x] 1.4 The offline check passes: `npm run migration-record-check` — 93909c1
- [x] 1.5 The full suite, lint and type checks pass: `npm test`, `npm run lint`, `npx astro check` — 93909c1

#### Manual

- [x] 1.6 With one version removed from the record, `npm run migration-record-check` names the migration and its message is clear; the file is then restored — 93909c1

### Phase 2: One release script

#### Automated

- [x] 2.1 The release script passes locally: `npm run release-build` — 94528ce
- [x] 2.2 With a deliberately failing test, `npm run release-build` exits non-zero before the build; the test is then restored — 94528ce
- [x] 2.3 Both CI jobs pass on `main` for the commit that adds the script — 94528ce
- [x] 2.4 A normal commit deploys with the new build command; its Workers Builds check on GitHub succeeds — 7bb050e
- [x] 2.5 For the failing-test commit, the Workers Builds check fails and the live version does not change — 9937903
- [x] 2.6 The revert deploys successfully — d9a2c2c

#### Manual

- [x] 2.7 The Cloudflare dashboard shows the new build command, the unchanged deploy command, empty build variables and no builds for other branches after saving — 94528ce

### Phase 3: Protect main

#### Automated

- [x] 3.1 A push to a branch without a pull request runs `ci` and `smoke` — 829b8fd
- [x] 3.2 `gh api repos/emgaj/fitness-app/rules/branches/main` lists both required checks, the up-to-date rule, and the blocks on force pushes and deletion — 829b8fd
- [x] 3.3 GitHub refuses a direct push of a commit without check results — 829b8fd
- [x] 3.4 GitHub refuses a direct push of a commit whose `smoke` failed at `rls-check` — 829b8fd
- [x] 3.5 A commit with both checks passed can be pushed to `main` and is deployed — 829b8fd

#### Manual

- [x] 3.6 The GitHub settings show the ruleset as active with an empty bypass list — 829b8fd
- [x] 3.7 The README steps for a normal release, a failed setup and an emergency are clear to the user — 829b8fd

### Phase 4: Edit hook and test plan

#### Automated

- [x] 4.1 The hook tests pass: `npx vitest run scripts/test-related-hook.test.mjs` — 66cdd3d
- [x] 4.2 The tests cover: a failing test, a passing test, a file without tests, an ignored path, the neighbouring test file, invalid input, and the time limit — 66cdd3d
- [x] 4.3 Run by hand with sample input, the script exits 2 for a deliberately broken rule in `src/lib/services/survey.ts` and 0 after it is restored — 66cdd3d
- [x] 4.4 The release script passes: `npm run release-build` — 66cdd3d

#### Manual

- [x] 4.5 In a new Claude Code session, an edit that breaks a related test shows the failure to Claude, and an edit to a Markdown file shows nothing — 66cdd3d
- [x] 4.6 The delay after an edit is acceptable in normal work — 66cdd3d
