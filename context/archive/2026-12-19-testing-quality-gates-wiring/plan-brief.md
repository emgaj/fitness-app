# Quality-Gates Wiring — Plan Brief

> Full plan: `context/changes/testing-quality-gates-wiring/plan.md`
> Research: `context/changes/testing-quality-gates-wiring/research.md`

## What & Why

The tests and checks from rollout Phases 1–3 run, but most of them cannot stop a release. This change makes them block
production, and gives Claude test feedback within seconds of an edit.

## Starting Point

A push to `main` deploys through Cloudflare, which runs lint, types and the build but not the tests. `main` is
unprotected, and three pushes were deployed although the `smoke` job had failed. The migration check runs only from
local hooks and before a manual deploy, so a merge on GitHub skips it.

## Desired End State

A commit reaches `main` only after `ci` and `smoke` have passed, however it gets there. The Cloudflare build also runs
the tests and checks the migrations, so a bad release leaves the current version live.

## Key Decisions Made

| Decision                    | Choice                                        | Why                                                               | Source   |
| --------------------------- | --------------------------------------------- | ----------------------------------------------------------------- | -------- |
| Protection of `main`        | Require `ci` and `smoke`; two-step push       | Covers merges and skipped hooks, without credentials              | Research |
| Migration check in build    | Tracked record of production's migrations     | No new credentials, and covers every migration                    | Plan     |
| Where the record is checked | `ci` and the Cloudflare build                 | Stops a pull request before the merge, so `main` stays releasable | Plan     |
| Manual `npm run deploy`     | Same script as Cloudflare                     | One definition of releasable                                      | Plan     |
| Supabase setup fails in CI  | Re-run by hand, no retry                      | The version pin addresses all three past failures                 | Plan     |
| Emergency release           | Owner switches the ruleset off and on         | Skipping the gate is always deliberate                            | Plan     |
| Edit hook                   | Related tests after each edit, sent to Claude | Regressions show up within seconds                                | Plan     |
| Force push, deletion        | Blocked on `main`                             | Both would go around the required checks                          | Plan     |

## Scope

**In scope:**

- Migration record and its offline check
- `npm run release-build`, used by CI, Cloudflare and manual deploys
- GitHub ruleset and CI on every branch
- Claude edit hook
- README, AGENTS.md and test plan updates

**Out of scope:**

- New credentials in any pipeline, or deploying from GitHub Actions
- `rls-check` and `smoke` in the Cloudflare build or a manual deploy
- Automatic retries, an owner bypass, or a helper script for the two-step push
- Lint or type checks in the edit hook

## Architecture / Approach

```
commit → branch → CI: ci (release-build) + smoke (rls-check, smoke)
                        │ both pass
                        ▼
                  push or merge to main   ← GitHub ruleset refuses anything else
                        ▼
                  Cloudflare: release-build → wrangler deploy
```

`release-build` runs lint, types, tests, the build and the migration record check. After a human applies a migration,
`npm run migration-record` reads production and updates the record.

## Phases at a Glance

| Phase                      | What it delivers                              | Key risk                                                       |
| -------------------------- | --------------------------------------------- | -------------------------------------------------------------- |
| 1. Migration record        | Tracked record and an offline check           | The record can be outdated; the live check before a push stays |
| 2. One release script      | Tests block the Cloudflare deploy             | The tests have never run in Cloudflare's build image           |
| 3. Protect main            | `ci` and `smoke` required on GitHub           | Every release waits about 3 minutes for CI                     |
| 4. Edit hook and test plan | Feedback after edits; gates and gaps recorded | 4 to 12 seconds added to each edit in `src/` or `scripts/`     |

**Prerequisites:** a Supabase CLI logged in and linked to production; your access to the Cloudflare dashboard and to
the GitHub owner account.
**Estimated effort:** four phases, each with a pause for you. You change one setting in Cloudflare and one in GitHub,
and approve every push to `main`.

## Open Risks & Assumptions

- The record is only as good as its last update, and can be edited by hand.
- `npm run deploy` does not pass through the GitHub ruleset, so `rls-check` and `smoke` do not protect it.
- After an emergency, someone must switch the ruleset back on.
- The Phase 2 proof briefly puts a failing test on `main`. It changes no app code and is reverted at once.

## Success Criteria (Summary)

- A failing test on `main` does not change the live version.
- GitHub refuses an untested commit and one with a failing isolation check, also from the owner's account.
- Claude sees a broken related test right after the edit that caused it.
