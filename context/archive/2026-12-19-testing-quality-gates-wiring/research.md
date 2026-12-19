---
date: 2026-12-19T19:55:23+0100
researcher: emgaj
git_commit: 5ff8844fd45ed0503fb549ac300db062b2dedb4e
branch: main
repository: emgaj/fitness-app
topic: "Ground rollout Phase 4 (Quality-gates wiring): what can stop a bad release, and which edit hook is worth having"
tags: [research, testing, ci, deploy, cloudflare-workers-builds, branch-protection, migrations, hooks]
status: complete
last_updated: 2026-12-19
last_updated_by: emgaj
last_updated_note: "Recorded the decision to require ci and smoke on main"
---

# Research: Quality-gates wiring (rollout Phase 4)

**Date**: 2026-12-19T19:55:23+0100
**Researcher**: emgaj (with Claude Code)
**Git Commit**: 5ff8844fd45ed0503fb549ac300db062b2dedb4e (local `main`, ahead of `origin/main` at `ebc0a29`)
**Branch**: main
**Repository**: emgaj/fitness-app

## Research Question

Ground rollout Phase 4 of `context/foundation/test-plan.md`:

- **#1, #3, #4, #6** A release whose tests fail does not reach production.
- **#2** A release that arrives by a GitHub merge, or from a checkout without git hooks, is also stopped when
  production lacks its migrations. New pipeline credentials need approval first.
- **#5** A failing `rls-check` cannot be released unnoticed.
- **Post-edit hook** Fast local feedback, not a CI substitute.
- Confirm the branch protection on `main`.

## Summary

1. **`main` has no protection.** GitHub reports `protected: false`, required checks `off`, and no rulesets. The gap
   in test plan §4 is closed.
2. **The gap is real.** Three pushes to `main` deployed to production although the GitHub `smoke` job had failed.
   In all three the job broke while setting up Supabase, so `rls-check` never ran. No test or check had failed, but
   nobody was stopped either.
3. **Failing tests: add them to the Cloudflare build command.** A failing build command keeps the old version live; this
   was observed in September. The tests need no credentials and took 5 seconds in CI. The command is set in the Cloudflare
   dashboard, so a human must change it.
4. **Missing migrations: a check in the deploy build is possible without new credentials.** Keep a tracked list of the
   migrations production has, written by the existing check after it has read production. The build compares the release
   with that list. It is a record, not a live reading.
5. **`rls-check`: a GitHub ruleset on `main` that requires `ci` and `smoke`.** It needs no credentials. It changes the
   working routine: a commit must pass CI on a branch before it can go to `main`. This is the main decision for the plan.
6. **Edit hook: run only the tests related to the edited file.** That took 4 to 8 seconds here. Linting one file took
   at least 11 seconds and already happens on commit.

## Detailed Findings

### How a release reaches production today

| Path                     | lint, types, build | `npm test`         | Migration check                   | `rls-check`, `smoke` |
| ------------------------ | ------------------ | ------------------ | --------------------------------- | -------------------- |
| `git push` to `main`     | blocks             | runs, cannot block | blocks, if the git hook is active | runs, cannot block   |
| Merge on GitHub          | blocks             | runs, cannot block | does not run                      | runs, cannot block   |
| `npm run deploy` by hand | build only         | does not run       | blocks (`predeploy`)              | does not run         |

- Deploy build: `npx astro sync && npm run lint && npx astro check && npm run build`, then `npx wrangler deploy`
  (`README.md:172-175`).
- GitHub Actions runs on a push to `main` and on pull requests to `main` (`.github/workflows/ci.yml:3-7`). Job `ci` runs
  the tests (`:23`); job `smoke` runs `rls-check` (`:51-52`). A push to any other branch without a pull request runs nothing.
- `npm run deploy` runs `predeploy` (secrets and migrations), the build and the upload (`package.json:23-24`). It
  runs neither the tests nor lint and type checks. The brief did not name this path.

**Deploy history.** Of the 27 pushes to `main` returned by `gh run list` (2026-09-23 to 2026-12-19), 25 have a
Workers Builds result: 22 succeeded and 3 failed. In these 27 runs the `ci` job never failed and `smoke` failed 3 times.
All 3 were deployed:

| Commit    | Date       | Why `smoke` failed                                      | Workers Builds |
| --------- | ---------- | ------------------------------------------------------- | -------------- |
| `fe5a9ca` | 2026-10-01 | Supabase CLI setup: "rate limit exceeded"               | success        |
| `092fdde` | 2026-12-17 | "Start local Supabase" exited 1; cause not investigated | success        |
| `3d94980` | 2026-12-17 | "Start local Supabase" exited 1; cause not investigated | success        |

This matters for both sides of the choice: the gap is used in practice, and a required `smoke` job would have stopped
3 of 27 pushes for reasons unrelated to the app. The CLI version is now pinned (`ci.yml:37-40`), which
addresses the first cause.

### Branch protection on `main`

- `GET /repos/emgaj/fitness-app/branches/main` returns `protected: false`, `enforcement_level: "off"` and no
  required checks. `/rulesets` and `/rules/branches/main` both return an empty list.
- The detailed protection endpoint returns 404 because the active `gh` account has only read access. The first endpoint
  answers the question without it. The account `emgaj`, also logged in to `gh`, owns the repository. Changing
  protection needs that account, and a human decision.
- The repository is public.

### Tests in the deploy build (#1, #3, #4, #6)

**A failing build command stops the deploy.** Cloudflare's documentation does not say so explicitly. It was observed
here: builds failed on lint and the live version did not change
(`context/foundation/deployment-plan.md`, Gate 5; GitHub shows the failed builds for `3743561`, `6486a94` and `37e0e96`).

**The tests fit in the build.**

- They need no Supabase and no variables: the `ci` job runs them without either (`ci.yml:23-27`).
- Time in CI for `ebc0a29`: `npm test` 5 s, `week-check` under 1 s. Locally: 474 tests in 11 files, 9 to 13 s.
- Cloudflare's limits on the free plan: 20 minutes per build, 3,000 minutes a month, one build at a time.
- `scripts/assert-migrations.test.mjs` starts `git` in temporary repositories, so the build image needs `git`.
  This suite has not been run in Cloudflare's image. If it fails there, the build fails and the old version stays live.

**Where to configure it.** The build command lives in the dashboard, not in the repository
([configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)). Point it once at an npm
script, for example `npm run release-build`, and keep the steps in `package.json`. Later changes are then reviewed in git.

- Order: merge the script first, then change the dashboard. In the other order the next build fails on a missing script.
- The saved command must be checked again after saving (warning in `deployment-plan.md`, Phase 5).
- `npm run deploy` can call the same script, which closes the manual path.

### Missing migrations (#2)

The existing check needs a logged-in, linked Supabase CLI (`scripts/assert-migrations.mjs:70-102`). The build container has
neither. Options that work where no git hook runs:

| Option                                                                  | New credentials                     | Assessment                                                                         |
| ----------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------- |
| **F. Tracked record of production's migrations, compared in the build** | None                                | **Recommended.** Covers every migration. Trusts the record                         |
| C. Ask the production API about each table and column, in the build     | Publishable key as a build variable | Live reading, but sees tables and columns only, not seeds, policies or constraints |
| E. Run the existing check in a pipeline                                 | Supabase access token               | Live and complete, but puts a powerful token in a pipeline. Rejected in Phase 2    |
| D. Upload a version, check it through a health route, then promote it   | None                                | Same limits as C, plus a public route and a new deploy command                     |

Options C, D and E come from the Phase 2 research. Option F is new:

1. A human applies the migration (`npm run db:push`).
2. A new mode of the migration check reads production and writes the versions it found to a tracked file.
3. The file is committed with the release.
4. The deploy build fails if a migration in the release is not in the file. It needs no network and no login.

- `compareMigrations` is already a pure function with tests (`scripts/migration-state.mjs:24-41`), so the comparison can be reused.
- Both documented release orders still work, because each applies the migration before its file reaches `main`
  (`test-plan.md` §6.4).
- **Limit:** someone can edit the file by hand, and production can change after it was written. The live check before a
  push stays, so the record is the second layer, for merges and checkouts without hooks.
- Like today's check, it compares version numbers only.
- The record should go in its own commit or with the code, not in the migration's commit: `lessons.md` allows only the
  migration there.

### Isolation check (#5)

`rls-check` needs a local Supabase. Cloudflare's build image documentation lists no Docker, and decision D2 already records
that the Supabase tests cannot run in the build (`deployment-plan.md:67`). So GitHub's result has to block the release:

| Option                                                                                    | New credentials or rights                    | Effect                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Ruleset on `main` that requires `ci` and `smoke`**                                   | None; the owner changes a repository setting | **Recommended.** Also covers merges, `--no-verify` and the tests. Changes the routine                                                                                       |
| 2. The deploy build waits for GitHub's result for the same commit                         | None: the repository is public               | Keeps today's routine. Anonymous calls are limited to 60 an hour per address, and build machines may share one. A refused call must block, so releases could stop at random |
| 3. CI moves a `production` branch forward after it passes; Cloudflare deploys that branch | CI gets write access to the repository       | Keeps today's routine. Whether Cloudflare builds after such a push was not verified                                                                                         |
| 4. GitHub Actions deploys                                                                 | Cloudflare token in GitHub                   | Rejected in decision D1; `AGENTS.md` forbids it                                                                                                                             |
| 5. Leave it advisory and rely on GitHub's failure email                                   | None                                         | "Noticed", but after the release. Whether the emails are switched on was not checked                                                                                        |

**What option 1 changes**

- A commit can still be pushed directly to `main` once its checks have passed
  ([GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)).
  So the routine becomes: push the commit to a branch, wait for CI (2 min 46 s for `ebc0a29`), then push the same commit to
  `main`. No pull request is needed.
- For that, `ci.yml` must also run on pushes to other branches. Today it does not.
- For classic branch protection, GitHub states that the rules do not apply to administrators by default. The owner is an administrator, so that
  bypass must be off, or the rule protects nothing. A ruleset has its own bypass list; leave it empty and test it.
- A merge creates a new commit. Requiring the branch to be up to date keeps the tested content equal to what is deployed.
- Emergency releases need an agreed way out: the owner switches the ruleset off and on again.
- Today 25 of the 27 pushes were not merges, so this affects nearly every release, including documentation-only commits.

Options 1 and "tests in the build" overlap on the tests. Keeping both costs about 5 seconds and still protects when
the ruleset is off.

### Post-edit hook

No project hook exists: there is no `.claude/settings.json`, and git does not ignore that path.

**Facts from the [hooks documentation](https://code.claude.com/docs/en/hooks)**

- A `PostToolUse` hook with the matcher `Edit|Write` gets the path in `tool_input.file_path`. Exit code 2 shows the error
  text to Claude; it cannot undo the edit.
- It does not run when a shell command changes the file, nor in other editors. It therefore cannot be a gate.
- In an interactive session, project hooks run only after the folder is trusted. The default limit is 600 seconds, so set a shorter one.

**Cost on this machine** (one run each)

| Command                                            | Time                       | Catches                             |
| -------------------------------------------------- | -------------------------- | ----------------------------------- |
| `vitest related --run src/lib/services/survey.ts`  | 8 s, 132 tests in 4 files  | logic regressions                   |
| `vitest related --run scripts/migration-state.mjs` | 4 s, 22 tests              | the pure function's tests only      |
| `vitest related --run` on a file without tests     | 4 to 5 s, exit 0, no tests | nothing                             |
| `eslint` on one file                               | 32 s first run, then 12 s  | style and types; repeated on commit |
| `npx astro check`                                  | 11 s, whole project        | type errors                         |
| `npm test`                                         | 13 s                       | everything above in the test suite  |

- **Recommended:** `vitest related --run <file>`, only for `.ts`, `.tsx` and `.mjs` files under `src/` and `scripts/`, and exit 2 with a
  short output on failure. Skip generated types.
- It follows imports only. `assert-migrations.test.mjs` starts its script as a process, and `coaching-week.test.ts:20-21`
  reads its fixtures from disk. Editing those files needs a direct mapping, or is left to CI.
- During a change across several files, failures in between are normal. The message should say so.

### Verdict on the brief

| Item           | Verdict                                                                           |
| -------------- | --------------------------------------------------------------------------------- |
| #1, #3, #4, #6 | Confirmed, not speculative. Add the manual `npm run deploy` path                  |
| #2             | Confirmed. A solution without credentials exists (option F)                       |
| #5             | Confirmed: it does not fit in the deploy build. Only GitHub's result can block it |
| Post-edit hook | Worth having if limited to related tests                                          |
| Test plan §5   | Accurate. Job `ci` in `README.md:311` omits `npm test`; correct it in this phase  |

## Code References

- `.github/workflows/ci.yml:3-7`, `:23`, `:37-45`, `:51-52` - triggers, tests, Supabase setup, isolation check
- `package.json:23-24`, `:73-80` - manual deploy, checks on commit
- `README.md:168-181`, `:205`, `:209-220`, `:307-312` - deploy build, merge gap, manual deploy, CI description
- `scripts/assert-migrations.mjs:38-44`, `:70-102` - pushes to `main`, reading production
- `scripts/migration-state.mjs:24-41` - the reusable comparison
- `.husky/pre-push`, `.husky/pre-commit` - local hooks
- `context/foundation/deployment-plan.md:66-67` - decisions D1 and D2

## Architecture Insights

- Cloudflare and GitHub start independently on the same push. A check can block only inside the Cloudflare build, or before the commit reaches `main`.
- Local hooks are a convenience: they depend on the checkout and can be skipped. A gate must run in the build or on GitHub.
- Two controls that matter live outside git: the Cloudflare build command and the GitHub ruleset. Both need a human, and a note in `README.md`.

## Historical Context (from prior changes)

- `context/foundation/deployment-plan.md:66` - D1: Workers Builds owns production and cannot wait for GitHub. Still holds: the
  Cloudflare pages read on 2026-12-19 mention no such setting.
- `context/foundation/deployment-plan.md:67` - D2: lint and type checks in the build. This phase extends it. "Smoke stays advisory" is what option 1 would reverse.
- `context/foundation/infrastructure.md:116` - suggests a deploy job in GitHub Actions. Superseded by D1.
- `context/archive/2026-12-19-testing-release-and-data-safety/research.md` - options A to E for reading production, and the no-credentials rule.
- `context/foundation/test-plan.md` §6.6 - the merge and missing-hook gaps handed to this phase.

## Related Research

- `context/archive/2026-12-19-testing-release-and-data-safety/research.md`

## Open Questions

Decisions for the plan:

1. **Decided by the user on 2026-12-19: `main` will require both `ci` and `smoke`** (option 1), with the two-step push.
   This reverses the part of D2 that keeps `smoke` advisory.
2. **Is a tracked record enough for the migration check in the build?** Recommended: yes. The alternative is to approve the publishable key as a build variable.
3. **Should `npm run deploy` also run the tests?** Recommended: yes.

To verify while implementing:

- The test suite passes in Cloudflare's build image.
- The ruleset really refuses an untested commit from the owner's account.
- Each gate is seen to fail once, without a broken version going live.
