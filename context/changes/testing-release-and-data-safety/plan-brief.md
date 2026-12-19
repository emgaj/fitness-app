# Release and Data Safety — Plan Brief

> Full plan: `context/changes/testing-release-and-data-safety/plan.md`
> Research: `context/changes/testing-release-and-data-safety/research.md`

## What & Why

Rollout Phase 2 of the test plan. A push to `main` deploys at once, but migrations are applied by hand, so code can go live before the database is ready for it (risk #2). The isolation check also misses one kind of broken policy and does not notice new tables (risk #5).

## Starting Point

All six migrations are in production today, but nothing enforces that. `npm run rls-check` passes. Git hooks are not active in this repo: even the existing pre-commit hook has never run from this clone.

## Desired End State

A push to `main`, or a manual deploy, stops and names the missing migration when production lacks one. `rls-check` covers every personal table and operation, confirms that the owner's data is unchanged, and fails when a new table has not been classified.

## Key Decisions Made

| Decision                          | Choice                                             | Why (1 sentence)                                                                    | Source   |
| --------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- | -------- |
| How to read production            | `supabase migration list --linked`, judged by JSON | Needs no credentials in a pipeline, and its exit code is 0 even when one is missing | Research |
| What to compare                   | The pushed commit, not the working tree            | The commit is what gets deployed                                                    | Research |
| Hook activation                   | Husky through a `prepare` script                   | Works in every clone; also turns on the existing pre-commit hook                    | Plan     |
| Where the check runs              | Push to `main` and manual deploy                   | Covers both ways a developer machine can release                                    | Plan     |
| Production cannot be read         | Block, with an override for this case only         | Urgent fixes stay possible, but a known missing migration always blocks             | Plan     |
| Production has an extra migration | Warn and allow                                     | Applying the migration first is the order we want                                   | Plan     |
| Pull requests merged on GitHub    | Accept the gap until rollout Phase 4               | Phase 4 already changes the deploy build                                            | Plan     |
| Wrong linked project              | Block if the link is not the production project    | Otherwise the check could approve against the wrong database                        | Plan     |
| Isolation tool                    | Extend `rls-check`                                 | It already uses two real accounts in CI                                             | Research |
| How to judge isolation            | Expected refusal **and** owner read-back           | A refusal can come from a different policy than the one being tested                | Research |

## Scope

**In scope:**

- The migration check, its tests, the pre-push hook and Husky activation
- A table registry, cross-person attempts and `anon` writes in `rls-check`
- README, AGENTS.md and test plan §4, §5, §6.3, §6.4 and §6.6

**Out of scope:**

- Applying migrations, pipeline credentials, or changes to the Cloudflare build
- Blocking GitHub merges, `--no-verify` or `HUSKY=0`
- Detecting policies changed by hand in production
- App code, migrations and RLS policy changes

## Architecture / Approach

Git or npm → `assert-migrations.mjs` (collects the files and production's list) → `compareMigrations` (pure decision) → allow, warn or block.

Generated types → table list → registry (personal or shared) → the same set of attempts for every table → read back as the owner.

## Phases at a Glance

| Phase                   | What it delivers                                      | Key risk                                                     |
| ----------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| 1. Migration comparison | Tested release decision                               | Trusting output that only looks in sync                      |
| 2. Release check        | Script, hook, activation, dry-run proof on production | Pushing the probe commit for real by leaving out `--dry-run` |
| 3. Isolation check      | Every table classified, every attempt read back       | An assertion that cannot fail; each is proven by weakening   |
| 4. Docs and cookbook    | Release order and the new-table recipe                | Docs that promise more than the check covers                 |

**Prerequisites:** local Supabase running; Supabase CLI logged in and linked (both true on this machine on 2026-12-19).
**Estimated effort:** medium; four phases, each with its own commit.

## Open Risks & Assumptions

- A pull request merged on GitHub can still deploy ahead of its migration until rollout Phase 4.
- The check trusts production's migration history. It does not inspect the live schema.
- The CLI's JSON format may change with an upgrade. The check then blocks instead of passing.
- Phase 3 needs `npm run db:reset`, which deletes local accounts and data.

## Success Criteria (Summary)

- A dry-run push to `main` with an unapplied migration is blocked and names the file; without it, the push passes.
- Each deliberately weakened local policy makes the matching isolation assertion fail.
- A new table cannot pass CI until it is classified and checked.
