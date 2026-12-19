---
date: 2026-12-19T09:08:24+0100
researcher: emgaj
git_commit: bffb8547e80e9d8415172ecf93417cdc6ac224fe
branch: main
repository: emgaj/fitness-app
topic: "Ground rollout Phase 2 (Release and data safety): risks #2 and #5 of the test plan"
tags: [research, testing, migrations, release, rls, rls-check]
status: complete
last_updated: 2026-12-19
last_updated_by: emgaj
last_updated_note: "Read production's migration list: all six migrations are applied; questions 1 and 2 closed"
---

# Research: Release and data safety (rollout Phase 2, risks #2 and #5)

**Date**: 2026-12-19T09:08:24+0100
**Researcher**: emgaj (with Claude Code)
**Git Commit**: bffb8547e80e9d8415172ecf93417cdc6ac224fe (one commit ahead of `origin/main`)
**Branch**: main
**Repository**: emgaj/fitness-app

Updated the same day: production's migration list was read with the user's approval. All six migrations are applied.

## Research Question

Ground rollout Phase 2 of `context/foundation/test-plan.md`:

- **#2** New code goes live before its migration is applied, so pages or saves break for everyone.
- **#5** Abuse: a signed-in person reads or changes another person's answers or picks.

For each: find the real failure path, verify or correct the response guidance, locate existing
tests, name the cheapest useful layer, and flag speculative risks or misleading evidence.

## Summary

1. **Risk #2 is real and nothing catches it.** A push to `main` starts the production deploy. Neither the
   deploy build nor CI looks at production's schema. CI builds a fresh local database from the migrations in
   the commit, so it passes whether or not production has them.
2. **Production is in sync today, but by habit, not by a control.** All six migrations are applied (read on
   2026-12-19). The `todays-pick` change shipped a migration and the code that needs it in one push, and its plan has no
   hosted-migration step and no record of one. Whether the migration was applied before or after that push is unknown.
3. **The cheapest useful check for #2 compares migration files with production's migration history, on the
   developer's machine, before the push to `main`.** The Supabase CLI already returns that comparison as JSON.
   It exits 0 even when a migration is missing, so a script must read the output.
4. **Risk #5: the current policies held in this session's tests.** `npm run rls-check` passed all 71 assertions.
5. **`rls-check` has a proven blind spot.** If the INSERT policy on `day_proposals` is weakened to allow any
   owner, person A can store a row for person B, and the existing assertion still passes. The assertion asks for
   the row back, so the SELECT policy rejects the request and hides the broken INSERT policy.
6. **Nothing forces a new personal table into `rls-check`.** A new table without RLS starts with full access for
   `anon` and `authenticated`. Roadmap S-03 to S-06 will add personal data.

## Detailed Findings

### Risk #2: release order

**What happens on a push to `main`**

- Cloudflare Workers Builds runs `npx astro sync && npm run lint && npx astro check && npm run build`, then
  `npx wrangler deploy` (`README.md:169-174`). None of these commands contacts Supabase.
- GitHub Actions runs on the same push (`.github/workflows/ci.yml:3-7`), in parallel, and never deploys
  (`README.md:180`). Decision D1 records that Workers Builds cannot gate on GitHub checks
  (`context/foundation/deployment-plan.md:66`). A check that only runs in Actions on a push to `main` therefore
  reports a problem but cannot stop the release.
- Migrations are a separate human step: "Hosted database migrations are a separate, human-approved step from
  Worker deploys" (`README.md:184`). No pipeline applies them.

**What CI proves**

- The `smoke` job starts a fresh local Supabase (`ci.yml:42-45`), then runs `rls-check`, `catalogue-check`, the
  generated-types guard (`ci.yml:55-56`) and `smoke`. This proves that code, types and migration files in one
  commit agree with each other. It says nothing about production.

**What a person sees when `20261217160000` is missing**

| Surface     | Code                                                                                                         | Result                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Dashboard   | the profile read selects `timezone` (`src/lib/services/todays-pick.ts:285`); an error returns early (`:289`) | Load error for every signed-in person, including those who have not done the survey                  |
| Survey save | the update includes `timezone` when the browser sent a valid one (`src/lib/services/survey.ts:121`)          | Save fails; the raw client message is shown (`src/pages/api/survey.ts:40-42`). Phase 3 owns the text |
| Survey page | the read does not select `timezone` (`src/pages/survey.astro:20`)                                            | Still loads                                                                                          |

Reads of a missing column answered `42703`, and writes answered `PGRST204`, when probed with a made-up column on
local Supabase. The table results are inferred from that and from the code; the whole page was not run
against an older schema. The dashboard answers 200 with an error message, so a check that only looks at the status
code would miss this.

**Evidence that the release order depends on memory**

- `curated-video-catalogue` wrote the rule into its plan: hosted `db:push` before the dependent phase reaches
  `main` (`context/archive/2026-12-17-curated-video-catalogue/plan.md:48`), with progress rows 3.7 and 4.9 ticked.
- `todays-pick` did not. Its plan covers only the local reset (`plan.md:90`, `:175`) and its migration notes do not
  mention the hosted project (`plan.md:329-331`). A search of that folder for `hosted`, `linked`, `push` and
  `production` found nothing.
- The local reflog shows one push to `origin/main` at 2026-12-17 23:53 that moved it from `7b6208c` to `9e7eed7`.
  That push contains both the migration (`0efe4ca`) and the code (`4e20112`, `c3a04d9`). A migration in its own commit
  therefore gives no protection by itself: both go live in the same push.
- `per-person-data-safety` accepted this risk knowingly: "it depends on human discipline"
  (`context/archive/2026-09-27-per-person-data-safety/plan-brief.md:64`).

**What can read production's migration state**

| Option                                                                              | New credentials in a pipeline?                                                               | Covers                                                              | Verdict                                                                                               |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| A. `supabase migration list --linked`, run locally before a push to `main`          | No: uses the developer's existing CLI login and link                                         | Every migration, including data-only and policy-only ones           | **Recommended**                                                                                       |
| B. `supabase db push --dry-run`, run locally                                        | No                                                                                           | Same                                                                | Works, but sits one flag away from a real push. Prefer A                                              |
| C. Ask the production API for each table and column, using only the publishable key | Yes: the key would become a build variable, and those are empty on purpose (`README.md:217`) | Tables and columns only. Not seeds, policies, grants or constraints | Possible later as a gate inside the deploy build. Needs the user to reverse that decision             |
| D. Upload a version, check it through a health route, then promote it               | No: the Worker already holds the key                                                         | Same as C                                                           | Heavier: changes the deploy command, adds a public route and needs version URLs. D5 excluded previews |
| E. Run A in GitHub Actions                                                          | Yes: a Supabase access token, possibly a database password                                   | Same as A                                                           | Rejected: breaks the no-credentials rule and cannot block the deploy                                  |

Measured with CLI 2.117.0, using a temporary copy of `supabase/` with one extra migration, against the local database:

- `migration list --local --output-format json` returned
  `{"local":"20261220000000","remote":"", ...}` for the missing one, and **exit code 0**.
- `db push --local --dry-run` returned `"upToDate":false` with the file name, also with **exit code 0**.

Option C was also probed locally without signing in: an existing table and column answer `42501` (permission denied), a
missing column `42703`, and a missing table `PGRST205`. Presence can be read without access to any row.

**Constraints for the check**

- Reading is not applying. `context/foundation/infrastructure.md:90` reserves "applying or reverting Supabase
  migrations" for a human. The check must never call `db push`; it should stop and name the command.
- Husky is installed with only a `pre-commit` hook (`.husky/pre-commit`). A `pre-push` hook is the only existing
  mechanism that runs before the event that triggers a release. Manual deploys have a separate entry point: npm's
  `predeploy` (`package.json`), which already runs `scripts/assert-secrets.mjs`. That script is the pattern to follow:
  dependency-free, reads a CLI's output, fails closed with the command to run.
- Compare the migrations in the **commit being pushed**, not in the working tree. Git gives a `pre-push` hook the
  ref and commit on stdin. Run the check only for pushes to `main`.
- Known holes: a pull request merged on GitHub (both merge commits in the history, PR #1 and PR #2, were made that way)
  and `git push --no-verify`. Options C or D would close them. Phase 4 already plans to change the deploy build.
- If production cannot be read (offline, logged out), failing closed is consistent with `assert-secrets.mjs`. A documented
  override would be needed for urgent fixes. This is a product choice.
- Migrations that remove something need the opposite order: first the code that stops using it, then the migration.
  "Nothing pending when you push to `main`" still works if the removing migration is applied before its file is pushed.

**Cheapest useful layer:** a release check, plus unit tests of a pure comparison function with fixed CLI output (in
sync, missing in production, present only in production, unreadable output). The function must be tested
for drift, because a check that has only ever seen a matching database proves nothing.

### Risk #5: isolation between people

**Personal tables and permitted operations** (from `supabase/migrations/`, confirmed in the local database)

| Table           | Owner column | `authenticated` grants         | SELECT | INSERT           | UPDATE                         | DELETE                          | `anon`   |
| --------------- | ------------ | ------------------------------ | ------ | ---------------- | ------------------------------ | ------------------------------- | -------- |
| `profiles`      | `id`         | select, insert, update, delete | own    | denied by policy | own (`using` and `with check`) | denied by policy                | no grant |
| `day_proposals` | `user_id`    | select, insert, update         | own    | own              | own (`using` and `with check`) | no grant; also denied by policy | no grant |

- `trainers` and `videos` are shared and read-only. There are four tables in `public`, no views, no storage buckets
  and no realtime publication tables locally.
- Of the three functions in `public`, `handle_new_user` is `SECURITY DEFINER`, and the API roles cannot execute it. The other
  two read no tables.
- The app takes the owner id from the verified session in the three places that use it (`src/pages/dashboard.astro:10`,
  `src/pages/survey.astro:22`, `src/pages/api/survey.ts:38`). It accepts no owner id from a request. The database
  policies are the real boundary, because a person can call the Supabase API directly with their own session.

**What `rls-check` proves well**

- It uses two real accounts and tests most cross-person operations in both directions (`scripts/rls-check.mjs:665-679`).
- It distinguishes a refusal at the grant layer (`42501`, "permission denied for table") from filtering by policy.
- `day_proposals` checks run only after both people have a row (`:674-677`), so an empty result there is not caused by an
  empty table.

**What it does not prove**

| Gap                                                                                                                                                                 | Evidence                                                                                                                                                                                                          | Priority |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| **A weakened INSERT policy is invisible.** `insert(...).select()` (`:305-308`, `:563-569`) also needs the SELECT policy to pass, and both raise the same error text | Policy changed to `with check (true)` in a rolled-back transaction: with the row returned, still rejected; without it, **the row for person B was stored**. `profiles` behaves the same when B has no profile row | High     |
| **A new personal table is not noticed.** The rule exists only in prose (`AGENTS.md`, "Where code goes")                                                             | A table created in a rolled-back transaction had RLS off and full privileges for `anon` and `authenticated`                                                                                                       | High     |
| **No check that person B's data is unchanged after A's attempts.** Denial is judged from the response only                                                          | A's attempted survey values equal the ones B saves (`surveyAnswers()` at `:253` and `:302`), so reading B's answers would not reveal an overwrite. Use different values, then read back as B                      | Medium   |
| **Giving a row away is not tested**: A changes the owner of A's own row to B                                                                                        | Currently refused on both tables (tested directly in SQL). No assertion locks it                                                                                                                                  | Medium   |
| **`anon` writes are not tested**; only reads are (`:494-506`, `:621-625`, `:681-684`)                                                                               | No grant exists today; a later additive grant would go unnoticed                                                                                                                                                  | Low      |
| **`timezone` is tested from A to B only** (`:679`), and reading the other person's value is not tested                                                              | The same row policy covers it                                                                                                                                                                                     | Low      |

Only the first gap was shown to let a broken policy pass. With the `day_proposals` UPDATE policy weakened to
`true` in the same way, A's update of B's row still changed 0 rows and the transfer was still refused, because an update that
filters on a column also needs the SELECT policy. An update with no filter did change other people's rows in SQL,
but the API's database role loads `safeupdate`, which is meant to refuse such updates; that refusal was not tested. So an assertion on
UPDATE cannot identify which policy protects the row. It still proves the behaviour.

**Cheapest useful layer:** extend `rls-check`, as the plan says. No new tool is needed.

- Send the cross-person INSERT **without** asking for the row back, expect the policy error, then read as B to
  confirm that nothing was stored.
- For completeness, compare the tables the script covers with the generated table list (`src/db/database.types.ts`). CI
  already fails if that file is out of date (`ci.yml:55-56`), so every new table must be classified as personal or shared.
  Reading the API's own description at `/rest/v1/` also works locally, but whether hosted projects still offer it to the
  publishable key was not checked.
- Prove each new assertion by weakening the policy locally, seeing it fail, then running `npm run db:reset`.

**Limit:** `rls-check` covers the policies in the migration files, not production. It creates accounts, so it should not run
against production. The risk #2 check supplies the link: if every migration is applied, production has the tested policies, unless
someone changed them by hand in the dashboard.

### Verdict on the response guidance

| Risk | Guidance                                             | Verdict                                                                                                                                |
| ---- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| #2   | Prove missing migrations are caught before release   | Confirmed. "Before release" must mean before the push to `main`, or inside the deploy build                                            |
| #2   | Challenge "green CI means production has the schema" | Confirmed. Add: "a separate migration commit means it was applied first", and "exit code 0 means in sync"                              |
| #2   | Release check; avoid a freshly reset local database  | Confirmed                                                                                                                              |
| #2   | Hot-spot `supabase/migrations/`                      | Fair evidence of likelihood, misleading as a location. The migrations are sound; the failure is in the release order                   |
| #5   | B can neither read nor change A's data, all tables   | Confirmed. Add: a new table must be classified                                                                                         |
| #5   | Avoid single-user tests and empty results as proof   | Confirmed, but incomplete. Add: a refusal may come from a different policy than the one under test; check the stored data as the owner |
| #5   | Integration, extend `rls-check`                      | Confirmed                                                                                                                              |

Neither risk is speculative. #5 is protected today, so this phase locks that in. #2 has no protection today.

## Code References

- `README.md:169-190` - what a push to `main` does, and the separate migration step
- `.github/workflows/ci.yml:42-56` - fresh local database, isolation check, generated-types guard
- `scripts/assert-secrets.mjs:14-74` - the existing pattern for a release check
- `.husky/pre-commit` - the only git hook today
- `src/lib/services/todays-pick.ts:282-289`, `:315`, `:321` - dashboard reads that need the latest migration
- `src/lib/services/survey.ts:107-129` - survey save
- `scripts/rls-check.mjs:305-308`, `:563-569` - insert assertions with the blind spot
- `scripts/rls-check.mjs:509-584`, `:654-690` - proposal checks and run order
- `supabase/migrations/20260927120000_create_profiles_with_rls.sql:39-119` - profile policies
- `supabase/migrations/20261217160000_create_day_proposals_and_profile_timezone.sql:61-168` - proposal grants, policies and `timezone`

## Architecture Insights

- Production has two independent release channels, code (automatic) and schema (human), and nothing compares them.
- Security depends on RLS in the database. The Worker uses the publishable key and the person's session.
- Three settled decisions bound the solution: no database credentials in a pipeline, migrations applied by a human,
  Workers Builds owns production.

## Historical Context (from prior changes)

- `context/archive/2026-09-27-per-person-data-safety/plan.md:46` - migrations are deliberately not automated. Still holds.
- `context/archive/2026-09-27-per-person-data-safety/plan-brief.md:64` - code ahead of schema accepted as a risk. This phase revisits it.
- `context/archive/2026-12-17-curated-video-catalogue/plan.md:48` - the correct order, written by hand for one change.
- `context/foundation/lessons.md`, "Migrations land in their own commit" - still useful for history; not a release-order control.
- `context/foundation/test-plan.md` §6.6 - raw error text after a failed survey save belongs to Phase 3.

## Related Research

- `context/archive/2026-12-18-testing-todays-answer/research.md` - failure paths of the dashboard (Phase 1)

## Open Questions

1. **Closed: is `20261217160000` applied in production?** Yes. `npx supabase migration list --linked --output-format json`
   returned all six migrations with matching local and remote versions on 2026-12-19. The output has no time of
   application, so the order relative to the 2026-12-17 23:53 push stays unknown.
2. **Closed: does the linked read work non-interactively?** Yes on this machine: no password prompt with stdin closed,
   about 5 seconds, exit code 0. The CLI printed "Initialising login role...", so it sets up a login role on the
   hosted project in order to connect. It applies no migrations, but it is not strictly free of side effects.
3. **Product choices for the plan:** hook on push to `main` only, or also part of `predeploy` (recommended: both); whether an
   unreachable production blocks the push (recommended: yes, with a documented override); whether to accept the GitHub-merge
   hole until Phase 4 (recommended: yes, stated openly).
