# Release and Data Safety Implementation Plan

## Overview

Rollout Phase 2 of `context/foundation/test-plan.md`. Two protections:

- **Risk #2**: a push to `main` from a developer machine, and a manual deploy, are stopped while production lacks a migration they contain.
- **Risk #5**: `rls-check` proves that person B can neither read nor change person A's data, for every personal table and operation, and fails when a new table has not been classified.

## Current State Analysis

- A push to `main` starts the production deploy. CI and the deploy build never look at production's schema (`README.md:169-184`, research "Risk #2").
- All six migrations are applied in production (read 2026-12-19). That is habit, not a control.
- **No git hook runs today.** `package.json` has no `prepare` script and `core.hooksPath` is unset, so `.husky/pre-commit` has never run from this clone. `AGENTS.md` says it does. This corrects the research, which called Husky "installed".
- `scripts/assert-secrets.mjs` is the pattern for a release check: dependency-free, reads a CLI's output, blocks with the command to run. It runs from npm's `predeploy`.
- `npm run rls-check` passes, but its insert assertions ask for the row back (`scripts/rls-check.mjs:305-308`, `:563-569`). The SELECT policy then rejects the request and hides a broken INSERT policy.
- Nothing forces a new table into `rls-check`.

## Desired End State

- `git push` to `main` stops, names the missing files and points to `npm run db:push` when production lacks a migration in the pushed commit. `npm run deploy` does the same for the migrations on disk.
- If production's list cannot be read, both stop. `ALLOW_UNREADABLE_MIGRATIONS=1` allows that case only. It never allows a known missing migration.
- If production has a migration that the commit lacks, the check names it and continues.
- `npm run rls-check` fails if a table or view in the generated types is not listed as personal or shared, if any cross-person attempt gets through, or if the owner's stored rows change.
- `test-plan.md` §6.3 and §6.4 tell a contributor how to add an isolation test and how to ship a migration.

Verify with `npm test`, `npm run rls-check`, and the dry-run push in Phase 2.

### Key Discoveries:

Probed on 2026-12-19 in a scratch repository and on local Supabase:

- After Husky is activated, a failing `pre-push` stops the push and nothing reaches the remote. The hook also runs on `git push --dry-run`, so the check can be tried against production without deploying.
- Git passes one line per ref on stdin: `<local ref> <local sha> <remote ref> <remote sha>`. With nothing to push, the hook still runs with empty stdin.
- `HUSKY=0` and `--no-verify` both skip the hook.
- `supabase migration list ... --output-format json` (CLI 2.117.0) prints `{"migrations":[{"local","remote","time"}],"message"}`. It exits 0 even when a migration is missing. The `local` values come from the working tree, so only `remote` is usable for judging a commit.
- Through the API, these all return `42501` "new row violates row-level security policy" today, without asking for the row back: inserting a row for B, upserting over B's row, and giving A's own row to B, on both personal tables.
- With the `profiles` INSERT policy weakened, an insert without the row returned fails with a duplicate-key error instead. With the row returned it still shows the policy error, so the fault stays hidden.
- All `anon` writes return "permission denied for table" on all four tables. An update with no filter is refused with `21000`.
- The TypeScript parser reads the table list from `src/db/database.types.ts`: four tables, no views.

## What We're NOT Doing

- **Covering pull requests merged on GitHub.** The merge deploys without any hook on a developer's machine. Accepted until rollout Phase 4, recorded in README and test plan §6.6, with a manual check before merging.
- **Preventing `--no-verify` or `HUSKY=0`.** Git allows both. They are named as bypasses, not recommended.
- **Applying migrations.** The check never runs `db push`, not even with `--dry-run`. A human applies them.
- **Putting credentials in a pipeline**, changing the Cloudflare build command, or adding build variables.
- **Blocking on production-only migrations.** They cause a warning only.
- **Detecting policies changed by hand in the Supabase dashboard.** The check compares migration versions, not the live schema.
- **Running `rls-check` against production.** It creates accounts.
- **Testing `SECURITY DEFINER` functions, storage or realtime isolation.** The app exposes none today. Re-evaluate when one is added.
- Changes to app code, migrations or RLS policies. If a new assertion finds a real leak, stop and tell the user.
- AI-native tests. The test plan §4 omits them (checked 2026-12-18), and nothing here changes that: both risks have exact, deterministic answers.

## Implementation Approach

Risk #2 comes first because nothing covers it today. Keep the decision pure and test it with fixed CLI output. Then wrap it in a thin script that git and npm call, and test the script as a process in a temporary git repository with a stand-in `npx`. Finish with one dry-run push against real production.

For risk #5, extend `rls-check` rather than add a tool. A table registry drives the cross-person checks, so adding a personal table means describing its rows, and every operation is then checked.

## Critical Implementation Details

- **Timing & lifecycle**: activating Husky also starts the existing `pre-commit` hook. From that commit on, lint-staged runs on staged files. Check the staged diff after the first commit. Keep the migration rule from `lessons.md`: this change contains no migrations.
- **State sequencing**: prove the hook with `git push --dry-run` only. Never leave out `--dry-run` while the probe migration is committed, and never run `npm run db:push` while the probe file exists. Work on a throwaway branch and delete it afterwards.
- **Debug & observability**: this machine's `node` is a version-manager shim that fails outside a folder with a pinned version. Tests that start a process in a temporary directory must use `process.execPath`, and the stand-in `npx` must be a plain `sh` script.

## Phase 1: Migration comparison

### Overview

A pure function that decides whether a release may continue, tested against drift first.

### Changes Required:

#### 1. Comparison function

**File**: `scripts/migration-state.mjs` (new)

**Intent**: Compare the migration files being released with the versions production reports. Keep it free of git, the CLI and the environment so every case can be tested with fixed input.

**Contract**: `compareMigrations({ files, cliOutput })`, where `files` are file names from `supabase/migrations/` and `cliOutput` is the raw CLI text. Returns one of:

| Result                             | When                                                                                    | Releases?          |
| ---------------------------------- | --------------------------------------------------------------------------------------- | ------------------ |
| `{ kind: "ok", productionOnly }`   | Every file's version appears in a `remote` value. `productionOnly` lists extra versions | yes                |
| `{ kind: "missing", files }`       | At least one version is not in production                                               | no                 |
| `{ kind: "invalid_files", files }` | A `.sql` file name is not `<digits>_<name>.sql`, so the CLI would skip it               | no                 |
| `{ kind: "unreadable", reason }`   | Not JSON, no `migrations` array, or an entry without string `local` and `remote` values | only with override |

The function ignores `local` values. An empty `migrations` array is readable and means that production has nothing.

#### 2. Unit tests

**Files**: `scripts/migration-state.test.mjs` (new), `vitest.config.ts`

**Intent**: Prove the decision, starting with the failing cases.

**Contract**: Add `scripts/**/*.test.mjs` to Vitest's `include`. The tests then run in `npm test` and CI.

- **Behavior asserted**: a release is refused whenever one of its migrations is absent from production, and the result names the file.
- **Regression caught**: trusting exit code 0, or comparing the CLI's `local` column (the working tree) instead of the released files.
- **Research source**: research "Risk #2", "Measured with CLI 2.117.0" and "Constraints for the check".
- **Edge, error and boundary cases**: newest missing; a middle one missing while later ones are applied; all missing (empty array); in sync; production-only; missing and production-only together, which is `missing`; a file absent from the CLI's `local` values and from `remote`, which is `missing`; a version the CLI lists as `local` but that is not in `files`, which is ignored; empty text; non-JSON text; JSON with another shape; an invalid file name.
- **Anti-pattern avoided**: a check tried only against a matching database. Expected results are written by hand from the rules above. Use the JSON shape the CLI really printed, not one derived from the function.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including every case listed above: `npm test`
- The new test file is picked up: `npx vitest run scripts/migration-state.test.mjs`
- Lint passes: `npm run lint`
- Type check passes: `npx astro sync && npx astro check`

**Implementation Note**: Continue to Phase 2 once automated verification passes. Progress checkboxes live in `## Progress`.

---

## Phase 2: Release check

### Overview

Run the comparison before both kinds of release from this machine, and activate git hooks.

### Changes Required:

#### 1. Release check script

**File**: `scripts/assert-migrations.mjs` (new)

**Intent**: Collect the files and production's list, call `compareMigrations`, then allow or block. Follow `assert-secrets.mjs` in style and fail closed.

**Contract**:

- `--pre-push`: reads ref lines from stdin. Only lines whose remote ref is `refs/heads/main` and whose local sha is not all zeros count. With none, exit 0 without calling Supabase. Files come from the pushed commit through `git ls-tree`.
- No argument: files come from `supabase/migrations/` on disk.
- Before reading production, `supabase/.temp/project-ref` must equal the production project ref, held as a constant in the script. A ref is an identifier, not a credential, and is already tracked in the F-01 plan. A different ref blocks as "wrong project" and cannot be overridden. A missing file counts as unreadable.
- Reads production with exactly `npx supabase migration list --linked --output-format json`, with stdin closed and a 60-second limit. A non-zero exit, a timeout or a launch failure is `unreadable`. Only stdout is parsed; stderr is shown when the read fails.
- Exit 1 for `missing`, `invalid_files` and `unreadable`. `ALLOW_UNREADABLE_MIGRATIONS=1` changes `unreadable` to a warning and exit 0, and affects nothing else.
- A failure to read the files being released exits 1.

Developer-facing messages, prefixed `[assert-migrations]`:

| Case            | Message must contain                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| missing         | `RELEASE BLOCKED`, each missing file name, `npm run db:push`, and that a human must approve that step  |
| unreadable      | `RELEASE BLOCKED`, the reason, `npx supabase login` and `npx supabase link`, and the override variable |
| override used   | that production was **not** checked                                                                    |
| production-only | the extra versions, and that the release continues                                                     |
| ok              | how many migrations were checked                                                                       |

#### 2. Hook, activation and commands

**Files**: `.husky/pre-push` (new), `package.json`

**Intent**: Run the check at the moment that triggers a release, in every clone, without a setup step to remember.

**Contract**:

- `.husky/pre-push` runs `node scripts/assert-migrations.mjs --pre-push`, with stdin passed through.
- `package.json` scripts: `"prepare": "husky"`; `"migration-check": "node scripts/assert-migrations.mjs"`; `predeploy` runs `assert-secrets.mjs`, then `assert-migrations.mjs`.
- Run `npm install` once to activate the hooks in this clone.

#### 3. Script tests

**File**: `scripts/assert-migrations.test.mjs` (new)

**Intent**: Prove the wiring that the pure tests cannot see: which commit is read, which pushes count, and the exit code.

**Contract**: Each test starts the real script as a process in a temporary git repository. A stand-in `npx`, first on `PATH`, prints fixed output and records its arguments. Remove the temporary folders afterwards.

- **Behavior asserted**: pushing a commit that contains a migration production lacks exits 1 and names the file.
- **Regression caught**: reading the working tree instead of the pushed commit; a hook that swallows the failure; an override that also skips a missing migration; a call to anything but `migration list`.
- **Research source**: research "Constraints for the check", plus the hook findings under Key Discoveries.
- **Edge, error and boundary cases**:
  - missing migration committed but deleted from the working tree: blocked
  - missing migration only in the working tree, not in the pushed commit: allowed
  - push to another branch, deletion of `main`, or empty stdin: exit 0 and no Supabase call
  - two refs pushed, only the second being `main`: checked
  - `feature` pushed to `main`: checked
  - CLI exits non-zero, or prints unreadable text: exit 1; with the override, exit 0 and the "not checked" warning
  - missing migration with the override set: still exit 1
  - production-only: exit 0 with a warning
  - wrong project ref: exit 1, also with the override
  - no-argument mode with a missing migration on disk: exit 1
- **Anti-pattern avoided**: testing only the happy path, and mocking the script's own functions. Assert the recorded arguments, so that `db push` can never slip in.

### Success Criteria:

#### Automated Verification:

- All script tests pass: `npm test`
- Lint passes: `npm run lint`
- Type check passes: `npx astro sync && npx astro check`
- After `npm install`, hooks are active: `git config core.hooksPath` prints `.husky/_`
- A dry-run push to a branch other than `main` is not blocked and does not contact Supabase

#### Manual Verification:

These use your Supabase login to read production's migration list. Nothing is applied or pushed. An agent may run them after you say yes.

- In sync: `npm run migration-check` reports that all migrations are in production
- Drift: on a throwaway branch with a committed, comment-only `20991231000000_release_check_probe.sql`, `git push --dry-run origin HEAD:main` is blocked and names that file
- The probe branch and file are gone afterwards, and `npm run migration-check` passes again
- The first commit after activation ran lint-staged and contains only intended changes

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 3.

---

## Phase 3: Isolation check

### Overview

Close the insert blind spot, judge by stored data, and make an unclassified table fail.

### Changes Required:

#### 1. Table list from the generated types

**Files**: `scripts/public-tables.mjs`, `scripts/public-tables.test.mjs` (both new)

**Intent**: Give `rls-check` the list of tables and views that exist. CI already fails when the generated types are out of date (`ci.yml:55-56`), so the list can be trusted there.

**Contract**: `listPublicRelations(source)` takes the text of `database.types.ts`, reads it with the installed `typescript` parser, and returns the names under `public` → `Tables` and `Views`. It throws if it cannot find either block or finds no tables.

- **Behavior asserted**: every table and view in the `public` schema is returned.
- **Regression caught**: a parser that returns nothing after a generator change and makes the completeness check pass for no reason.
- **Research source**: research "What it does not prove", row "A new personal table is not noticed".
- **Edge, error and boundary cases**: an added table; an added view; the empty `Views` form; names in another schema are ignored; changed structure throws.
- **Anti-pattern avoided**: an empty result treated as proof.

#### 2. Classified tables

**File**: `scripts/rls-check.mjs`

**Intent**: Fail with a clear instruction when a table is not classified, and let the classification drive the checks.

**Contract**: A registry holds each table as `personal` or `shared`. Personal entries describe the owner column, conflict key, a valid row for a given owner, a change that differs from the stored row, and the expected refusal for each operation. The set of names must equal `listPublicRelations(...)` in both directions. The failure message names the table and points to `test-plan.md` §6.3.

- **Behavior asserted**: every table in the generated types is classified, and every classified table is checked for every operation.
- **Regression caught**: a personal table added for roadmap S-03 to S-06 without an isolation check; a stale registry entry.
- **Research source**: research "What it does not prove"; `AGENTS.md`, "Where code goes".
- **Edge, error and boundary cases**: a table missing from the registry; a registry entry with no table; a personal table wrongly listed as shared, which fails because signed-in writes to a shared table must be refused at the grant layer.
- **Anti-pattern avoided**: a list of names that can be updated without adding any check.

#### 3. Cross-person attempts with owner read-back

**File**: `scripts/rls-check.mjs`

**Intent**: Replace the hand-written cross-person assertions with one routine that runs for every personal table, in both directions. Keep the existing own-row, constraint, trigger and catalogue assertions.

**Contract**: Before the attempts, each owner stores their own row, with values that differ between A and B. Read all of the owner's rows as a snapshot. After **each** attempt, read them again as the owner and require an exact match.

| Attempt by the other person                         | `profiles`        | `day_proposals`   |
| --------------------------------------------------- | ----------------- | ----------------- |
| Select the owner's row                              | 0 rows            | 0 rows            |
| Insert a row for the owner, **without** `.select()` | policy rejection  | policy rejection  |
| Upsert over the owner's row, without `.select()`    | policy rejection  | policy rejection  |
| Update the owner's row with different values        | 0 rows            | 0 rows            |
| Give their own row to the owner                     | policy rejection  | policy rejection  |
| Delete the owner's row                              | 0 rows            | permission denied |
| `anon`: select, insert, update, delete              | permission denied | permission denied |

For shared tables, `anon` insert, update and delete are also refused at the grant layer.

- **Behavior asserted**: each attempt is refused in the expected way **and** the owner's stored rows are identical afterwards.
- **Regression caught**: a weakened INSERT policy; an update policy without the ownership test; a later grant to `anon` or a DELETE grant; a transfer of rows between people.
- **Research source**: research "What it does not prove" (all six rows), plus the API results under Key Discoveries.
- **Edge, error and boundary cases**: use a date the owner has no row for when inserting or giving away, so a duplicate key cannot look like protection; upsert uses a date the owner does have; `profiles.timezone` is part of the changed values; a failed or empty snapshot is a failure, never a match; an attempted change equal to the stored value is a failure of the check itself.
- **Anti-pattern avoided**: trusting the refusal alone; a single-user test; treating an empty result as proof of denial. An update refusal does not identify which policy protected the row, so label it as behavior, not as proof of one policy.

#### 4. Show that each new assertion can fail

**Files**: none committed

**Intent**: A check that has never failed proves little. Weaken the local database, see the named assertion fail, then restore it.

**Contract**: Local Supabase only. Warn the user first: `npm run db:reset` deletes local accounts and data. Record each result in this change's commit message or review notes.

| Local change                                             | Assertion that must fail            |
| -------------------------------------------------------- | ----------------------------------- |
| `day_proposals` INSERT policy set to `with check (true)` | insert a row for the owner          |
| `profiles` INSERT policy set to `with check (true)`      | insert a row for the owner          |
| `profiles` SELECT and UPDATE policies both set to `true` | select, update, and owner read-back |
| `grant insert on public.day_proposals to anon`           | `anon` insert                       |
| A new table, then `npm run db:types`                     | table not classified                |

### Success Criteria:

#### Automated Verification:

- Isolation check passes on a freshly reset database: `npm run db:reset && npm run rls-check`
- Each local change in the table above makes the named assertion fail
- After restoring, `npm run rls-check` passes and `src/db/database.types.ts` has no diff
- Unit tests pass, including the table-list tests: `npm test`
- Lint passes: `npm run lint`
- Type check passes: `npx astro sync && npx astro check`

#### Manual Verification:

- The "table not classified" message tells you what to do without opening the script

**Implementation Note**: After automated verification passes, pause for manual confirmation before Phase 4.

---

## Phase 4: Docs and cookbook

### Overview

Record how to use both protections and where they stop.

### Changes Required:

#### 1. Cookbook

**File**: `context/foundation/test-plan.md`

**Intent**: Replace the §6.3 and §6.4 placeholders, and add the Phase 2 notes to §6.6.

**Contract**:

- **§6.3**: location, reference table (`day_proposals`), run command, then the steps: run `db:types`, classify the table, describe its rows, send inserts without `.select()`, read back as the owner, and weaken the policy once to see the check fail.
- **§6.4**: commit the migration on its own; test locally; a human applies it with `npm run db:push`; then push the code. Explain what a block means and what the override does and does not skip. For a migration that **removes** something: release the code that stops using it first, then apply the migration, then push its file. Before merging a pull request on GitHub: check out its branch and run `npm run migration-check`.
- **§6.6**: what shipped, the date and the known gaps: GitHub merges (handed to rollout Phase 4), `--no-verify` and `HUSKY=0`, and policies changed by hand in production.
- **§4 and §5**: add the release check to the stack table and mark the migration state check gate as `required`, with its place as "before a push to `main` or a manual deploy; not on GitHub merges". Leave the §3 status to `/10x-test-plan`.

#### 2. Project docs

**Files**: `README.md`, `AGENTS.md`

**Intent**: Keep setup, release steps and agent rules accurate.

**Contract**:

- `README.md`, "Applying hosted Supabase migrations" and "Deploying manually": the required order, the check, the override, the GitHub merge gap, and the one-time `supabase login` and `supabase link`.
- `AGENTS.md`: add `migration-check` to Commands; update the Vitest file pattern and the `rls-check` description; state that hooks are activated by `npm install`; in "Where code goes", say that `rls-check` fails for an unclassified table; add to the release rules that production must have the migration before the code is pushed.
- These are developer docs, not user-facing copy.

### Success Criteria:

#### Automated Verification:

- No `TBD` remains in §6.3 or §6.4
- Formatting passes on the edited files: `npx prettier --check README.md AGENTS.md context/foundation/test-plan.md`
- The full suite passes: `npm test && npm run lint && npx astro check && npm run build && npm run rls-check`

#### Manual Verification:

- Someone who has not read this plan can follow §6.4 to ship a migration in the right order

---

## Testing Strategy

### Unit Tests:

- `scripts/migration-state.test.mjs`: the release decision, drift cases first
- `scripts/public-tables.test.mjs`: the table list, including a changed structure

### Integration Tests:

- `scripts/assert-migrations.test.mjs`: the real script with real git and a stand-in CLI
- `npm run rls-check`: two real accounts and `anon` against local Supabase

### Manual Testing Steps:

1. Run `npm run migration-check` and read the result.
2. On a throwaway branch, commit the probe migration and run `git push --dry-run origin HEAD:main`. Expect a block that names the probe file.
3. Delete the branch and repeat step 1.

## Performance Considerations

The production read takes about 5 seconds per push to `main` and per manual deploy. Pushes to other branches do not contact Supabase.

## Migration Notes

This change contains no database migration. Contributors with an existing clone must run `npm install` once to activate the hooks. To undo the release check, remove `.husky/pre-push` and its `predeploy` step.

Push this change itself the usual way: the six migrations are already in production, so the new check should pass.

## References

- Research: `context/changes/testing-release-and-data-safety/research.md`
- Test plan: `context/foundation/test-plan.md` (§2 risks #2 and #5, §5 gates)
- Release check pattern: `scripts/assert-secrets.mjs:14-74`
- Isolation check: `scripts/rls-check.mjs:250-318`, `:509-584`, `:654-690`
- Release order: `README.md:165-200`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Migration comparison

#### Automated

- [x] 1.1 Unit tests pass, including every case listed above — b4b19c0
- [x] 1.2 The new test file is picked up — b4b19c0
- [x] 1.3 Lint passes — b4b19c0
- [x] 1.4 Type check passes — b4b19c0

### Phase 2: Release check

#### Automated

- [x] 2.1 All script tests pass — cbfc4ce
- [x] 2.2 Lint passes — cbfc4ce
- [x] 2.3 Type check passes — cbfc4ce
- [x] 2.4 After npm install, hooks are active — cbfc4ce
- [x] 2.5 A dry-run push to a branch other than main is not blocked and does not contact Supabase — cbfc4ce

#### Manual

- [x] 2.6 In sync: npm run migration-check reports that all migrations are in production — cbfc4ce
- [x] 2.7 Drift: a dry-run push to main with the probe migration is blocked and names that file — cbfc4ce
- [x] 2.8 The probe branch and file are gone afterwards, and npm run migration-check passes again — cbfc4ce
- [x] 2.9 The first commit after activation ran lint-staged and contains only intended changes — cbfc4ce

### Phase 3: Isolation check

#### Automated

- [x] 3.1 Isolation check passes on a freshly reset database — b966274
- [x] 3.2 Each local change in the table makes the named assertion fail — b966274
- [x] 3.3 After restoring, rls-check passes and database.types.ts has no diff — b966274
- [x] 3.4 Unit tests pass, including the table-list tests — b966274
- [x] 3.5 Lint passes — b966274
- [x] 3.6 Type check passes — b966274

#### Manual

- [x] 3.7 The "table not classified" message tells you what to do without opening the script — b966274

### Phase 4: Docs and cookbook

#### Automated

- [x] 4.1 No TBD remains in §6.3 or §6.4 — 86ca5ab
- [x] 4.2 Formatting passes on the edited files — 86ca5ab
- [x] 4.3 The full suite passes — 86ca5ab

#### Manual

- [x] 4.4 Someone who has not read this plan can follow §6.4 to ship a migration in the right order — 86ca5ab
