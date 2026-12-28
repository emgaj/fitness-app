# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-28

## 1. Strategy

Tests follow four non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "the
   team is worried about X, and the failure would surface somewhere in
   an area" carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents _what
   could fail_ and _why we believe it's likely_ — drawn from documents,
   interview, and codebase _signal_ (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.
4. **A check counts only after it has been seen to fail.** Break the thing it
   protects, see it fail for the right reason, and restore it. Reviews of six
   changes in December 2026 found checks that could not fail or proved too
   little.

Hot-spot scope used for likelihood weighting: `src/`, `supabase/migrations/`. Non-merge commits in the 30 days to
2026-12-28, generated database types excluded: `src/lib/services/` 35, `src/pages/api/` 15, `src/components/today/` 13,
`supabase/migrations/` 9, `src/components/survey/` 8.

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. Risks are failure scenarios in user / business
terms, not test names. The Source column cites the _evidence that surfaced
this risk_ — never a specific file as "where the failure lives" (that is
research's job, see §1 principle #3).

| #   | Risk (failure scenario)                                                                                                                                                                                    | Impact | Likelihood | Source (evidence — not anchor)                                                                                                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A person opens the app ready to train and gets an error, a blank day or a misleading answer because data is missing or the database fails                                                                  | High   | High       | interview Q1, Q4; PRD §Guardrails, §Non-Functional Requirements; hot-spot dir `src/lib/services/` (35 commits/30d)                                                                                                                    |
| 2   | New code goes live before its migration is applied, so pages or saves break for everyone                                                                                                                   | High   | High       | interview Q2; archive/2026-09-27-per-person-data-safety and archive/2026-12-17-curated-video-catalogue plans; hot-spot dir `supabase/migrations/` (9 commits/30d)                                                                     |
| 3   | A survey save loses or alters earlier answers, or looks successful when nothing was stored                                                                                                                 | High   | High       | interview Q4; archive/2026-12-17-todays-pick review (F4); hot-spot dir `src/components/survey/` (8 commits/30d)                                                                                                                       |
| 4   | Today's picks or the week's plan are wrong: they do not match the day's label, ignore a survey edit, change on reload, repeat yesterday's pick, or no longer fit after the number of training days changes | High   | High       | interview Q3, Q4; the owner's answer of 2026-12-28: a wrong day's plan would hurt most; PRD §Guardrails, US-01; roadmap S-11, S-12; archive/2026-12-17-todays-pick review (F1, F7); hot-spot dir `src/lib/services/` (35 commits/30d) |
| 5   | Abuse: a signed-in person reads or changes another person's answers or picks                                                                                                                               | High   | Medium     | PRD §Access Control; roadmap F-01; four tables hold personal data since roadmap S-03 to S-06                                                                                                                                          |
| 6   | Abuse: a person bypasses the form and stores answers that cannot produce a valid week                                                                                                                      | Medium | Medium     | PRD FR-003, FR-012; archive/2026-09-28-training-survey plan; roadmap S-03 note on owner-editable rows; the rule for a valid week depends on the number of days since roadmap S-12                                                     |
| 7   | A person who forgot their password cannot get back in, or the session from the emailed link stays visible in the address bar                                                                               | High   | Medium     | the owner was locked out of production on 2026-12-20 (password-reset change); that change's review found two faults in how the link's session was handled (F1, F2)                                                                    |
| 8   | On a phone, today's answer is pushed below other content or the page scrolls sideways                                                                                                                      | Medium | Medium     | roadmap S-08; the dashboard redesign (dashboard-redesign)                                                                                                                                                                             |
| 9   | A click logs to the wrong day, or a day can't be reached on a phone or by keyboard                                                                                                                         | High   | Medium     | roadmap S-09; the clickable week calendar (clickable-week-calendar), which replaced the day dropdown; a Monday's yesterday is in last week                                                                                            |
| 10  | On a phone, sign-in or the survey is cut off, scrolls sideways or cannot be filled in, or a phone set to dark breaks the light look                                                                        | Medium | Medium     | roadmap S-10; the survey and account pages redesign (survey-and-account-pages-redesign), whose review found the dark-mode fault live in production (F1)                                                                               |
| 11  | After a rollback, the dashboard fails for people who saved a week that the older version cannot plan                                                                                                       | High   | Low        | archive/2026-12-23-four-day-week review (F1); archive/2026-12-28-three-day-week plan, §Migration Notes; a rollback is rare                                                                                                            |

### Risk Response Guidance

| Risk | What would prove protection                                                                                                                                                                                                                                                                                                                                                               | Must challenge                                         | Context `/10x-research` must ground                                                                                                                                          | Likely cheapest layer                                                                                | Anti-pattern to avoid                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| #1   | Every failure or missing-data case shows a clear message or a valid answer, never a blank or an unhandled error                                                                                                                                                                                                                                                                           | "No data" means "rest day"                             | How each failed or empty read reaches the page; which states are legitimate; the approved wording                                                                            | unit + integration                                                                                   | Happy-path-only; mocking away the failure being tested             |
| #2   | Migrations missing from production are caught before the code that needs them is released                                                                                                                                                                                                                                                                                                 | Green CI means production has the schema               | Release order; what can read production's migration state without giving a pipeline new credentials; human-approval rules                                                    | release check                                                                                        | Checking only a freshly reset local database                       |
| #3   | Saved answers read back unchanged, unsupplied answers are not silently erased, and a failed save is reported as a failure                                                                                                                                                                                                                                                                 | A redirect means the answers were saved                | Which answers a save writes; how absent values behave; what a failed or zero-row write returns                                                                               | integration                                                                                          | Asserting only the redirect                                        |
| #4   | Picks stay the same on reload, rebuild exactly when they should, match the day's label, and exclude yesterday's pick. After the number of training days changes, the plan is right for a person with stored history too                                                                                                                                                                   | A stable reload means the picks are correct            | The rules for creating, keeping and rebuilding; the local-day boundary; what a changed number of days does to stored days; ordering and race guarantees; the spec's fixtures | unit                                                                                                 | Implementation mirror: expected values copied from current output  |
| #5   | Person B can neither read nor change person A's data, for every personal table and operation                                                                                                                                                                                                                                                                                              | Being signed in means being allowed                    | Every personal table, its permitted operations, and what the existing isolation check already proves                                                                         | integration (extend `rls-check`)                                                                     | Single-user tests; treating an empty result as proof of denial     |
| #6   | Invalid direct submissions are refused and the stored answers stay unchanged                                                                                                                                                                                                                                                                                                              | Browser validation is enough                           | Server and database rules compared with the survey spec; what an owner can write outside the form                                                                            | unit + integration                                                                                   | Using the form's own validation as the expected result             |
| #7   | The emailed link leads to a new password that signs in, nothing of the session stays in the address, and a used link is explained                                                                                                                                                                                                                                                         | A passing HTTP test means the link works in a browser  | What the link carries, what reads it, and which step only a browser performs                                                                                                 | e2e, with endpoint tests for the failures                                                            | Posting the session by hand, which skips the script being tested   |
| #8   | At phone width, today's answer is the first content after the header, on the first screen, and nothing is wider than the screen                                                                                                                                                                                                                                                           | Fine on a computer means fine on a phone               | Which content comes before today's answer; which elements can be wider than a phone                                                                                          | e2e at phone width                                                                                   | Screenshot snapshots, which break on every change of look          |
| #9   | Each day link selects its own date, in the person's zone and on Mondays too, the form logs to that day, and every shown day can be reached at phone width. Tests: the `selectedDate` and `calendarDates` unit tests (`session-confirmation.test.ts`), smoke's day-link date check, `dashboard-calendar.spec.ts`, `dashboard-phone.spec.ts` and, by keyboard, `dashboard-keyboard.spec.ts` | A link that opens the right form logs to the right day | Which dates the calendar shows; how `?day=` is checked; the local-day and week boundaries                                                                                    | unit + smoke + e2e at phone width                                                                    | Checking only the link's address, not where the workout was stored |
| #10  | At phone width, sign-in and the survey show their heading on the first screen, every heading, field, choice, question and button ends inside the screen, the survey saves as ticked, and a phone set to dark shows the same light look. Tests: `account-phone.spec.ts` (dark: the survey only)                                                                                            | Fine on a computer means fine on a phone               | Which elements can be wider than a phone; the survey's rows and question groups; which styles follow the device's dark setting                                               | e2e at phone width                                                                                   | Screenshot snapshots, which break on every change of look          |
| #11  | Before a rollback, the person doing it learns whether anyone has saved answers that the older version cannot plan                                                                                                                                                                                                                                                                         | Going back to a version that worked is safe            | Which stored values each older version fails on; what can read production without giving a pipeline new credentials                                                          | a documented manual step (`README.md`, "Rollback"); the owner decided against a script on 2026-12-28 | Testing only today's code with today's data                        |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| #   | Phase name                 | Goal (one line)                                                                                                                                                              | Risks covered | Test types                                        | Status   | Change folder                                                  |
| --- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------- | -------- | -------------------------------------------------------------- |
| 1   | Today's answer             | Prove every day gets a correct, stable answer, even when data is missing or the database fails                                                                               | #1, #4        | unit + integration                                | complete | context/archive/2026-12-18-testing-todays-answer/              |
| 2   | Release and data safety    | Prove missing migrations are caught before release and personal data stays isolated                                                                                          | #2, #5        | release check + integration                       | complete | context/archive/2026-12-19-testing-release-and-data-safety/    |
| 3   | Survey integrity           | Prove survey answers are saved faithfully and invalid submissions are refused                                                                                                | #3, #6        | unit + integration                                | complete | context/archive/2026-12-19-testing-survey-integrity/           |
| 4   | Quality-gates wiring       | Make failing tests block a production release; add fast local feedback after edits                                                                                           | cross-cutting | gates, post-edit hook                             | complete | context/archive/2026-12-19-testing-quality-gates-wiring/       |
| 5   | Changed weeks and rollback | Prove that the plan stays right when a person with history changes the number of training days, that a rollback is not made blindly, and that the calendar works by keyboard | #4, #9, #11   | unit + integration + e2e + documented manual step | complete | context/archive/2026-12-28-testing-changed-weeks-and-rollback/ |

Status vocabulary: `not started` → `change opened` → `researched` → `planned` → `implementing` → `complete`.

**Phase 5** covered changes in the number of training days (#4), the rollback instruction (#11) and the
calendar by keyboard (#9). What it proved and what it left: §6.6, "Phase 5".

## 4. Stack

Test base on 2026-12-28: 21 Vitest files — nine in `src/lib/services/`, four in `scripts/`, five under
`src/pages/api/`, plus `src/lib/supabase.test.ts`, `src/middleware.test.ts` and `src/auth-timeout.test.ts` — and eight
Playwright files in `tests/e2e/`. Scripts cover the auth flow, saved survey and session answers, own workouts, paths on
an unplanned day, data isolation, the catalogue and the coaching-week fixtures.

| Layer         | Tool                                                        | Version              | Notes                                                                                                                                                                                                         |
| ------------- | ----------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| unit          | Vitest                                                      | 5.1.2                | Runs in Node, not workerd. Pure modules, plus request-boundary tests: the real middleware and Supabase client with a fake `fetch`                                                                             |
| integration   | `npm run rls-check`, `npm run smoke` against local Supabase | Supabase CLI 2.117.0 | Extend these before adding a new tool; already run in CI                                                                                                                                                      |
| release check | `npm run migration-check`, `npm run migration-record-check` | Supabase CLI 2.117.0 | The first reads production before a push to `main` and a manual deploy; it needs a linked, logged-in CLI. The second compares with the tracked record in CI and the deploy build, without network or login    |
| endpoint      | Vitest                                                      | 5.1.2                | The real handler, alone or behind the real middleware, with a fake `fetch` (§6.5). `POST /api/survey`, `POST /api/session-confirmation`, `POST /api/own-workout`, `POST /api/day-path` and the auth endpoints |
| mutation      | Stryker, `npm run mutation`                                 | 10.2.0               | Selective review of the modules that decide and record a session, not a gate. When to run it and how to judge a surviving fault: `AGENTS.md`, "Mutation testing"; checked: 2026-12-20                         |
| component     | none                                                        | —                    | No current risk needs a component test                                                                                                                                                                        |
| API mocking   | none                                                        | —                    | No mocking tool. A hand-written fake `fetch` (`src/lib/services/testing/fake-supabase.ts`) answers the real Supabase client                                                                                   |
| e2e           | Playwright, `npm run e2e`, Chromium only                    | 1.66.1               | For what only a browser runs in risks #3, #4 and #7 to #10, and for a fixed defect. How to add a walk: §6.8; setup: `test-stack.md`; checked: 2026-12-20                                                      |
| accessibility | `eslint-plugin-jsx-a11y`                                    | 6.10.2               | Static linting only                                                                                                                                                                                           |
| AI-native     | none                                                        | n/a                  | Deliberately omitted: no current risk gains signal beyond cheaper deterministic tests                                                                                                                         |

**Stack grounding tools (current session):**

- Docs: none for this stack (Context7 and Astro/Vitest docs tools not available in current session) — versions taken from installed packages; checked: 2026-12-18
- Search: web search — official Astro docs mark the Container API experimental; Cloudflare renamed `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin`; re-check official docs and Vitest 5 support before adopting either; checked: 2026-12-18
- Runtime/browser: built-in browser tools — available for manual verification, not used as a test layer; checked: 2026-12-18
- Provider/platform: GitHub CLI — `main` had no protection of any kind. Phase 4 added a ruleset that requires `ci` and `smoke`, with an empty bypass list; checked: 2026-12-19

## 5. Quality Gates

The full set of gates that must pass before a change reaches production.
"Required after §3 Phase N" means the gate is enforced once that rollout
phase lands; before that, the gate is planned.

| Gate                               | Where                                                                                         | Required?   | Catches                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------- |
| lint + typecheck                   | local + CI + deploy build                                                                     | required    | syntactic / type drift                            |
| unit tests                         | local + CI + deploy build                                                                     | required    | logic regressions                                 |
| isolation, catalogue and smoke     | CI; the ruleset on `main` refuses a commit without it                                         | required    | data leaks, coverage gaps, broken auth flow       |
| browser walks                      | CI, in the `smoke` job; the ruleset on `main` refuses a commit without it                     | required    | faults in forms, client scripts and the time zone |
| migration state check              | live: before a local push to `main` or a manual deploy; against the record: CI + deploy build | required    | code released ahead of its schema                 |
| tests block the production release | the ruleset on `main` (`ci`) and the deploy build                                             | required    | failing tests reaching production                 |
| post-edit hook                     | local (Claude Code, after Edit and Write)                                                     | recommended | regressions at edit time; not a CI substitute     |

CI, the Cloudflare deploy build and `npm run deploy` run the same script, `npm run release-build`.
Two gates are set outside git: the build command in Cloudflare and the ruleset on GitHub. How to
release, and what to do when a gate blocks: `README.md`, "Releasing a commit". Known gaps: §6.6, Phase 4.

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships; before that, the sub-section reads
"TBD — see §3 Phase N."

### 6.1 Adding a unit test for pick or coaching logic

For rules that take plain values and return plain values: no Supabase, no
clock, no Astro.

- **Location and naming**: next to the module, `src/lib/services/<module>.test.ts`.
- **Reference test**: "today's row: create, rebuild or keep" in `src/lib/services/todays-pick.test.ts`.
- **Local dates**: `local-date.ts` has no test file of its own. Most of its rules are tested in `todays-pick.test.ts`, "Q2: local date"; `isIsoDate` is tested through the code that reads a submitted date, as in `session-confirmation.test.ts`.
- **Run**: `npx vitest run src/lib/services/todays-pick.test.ts`, or `npm test` for everything.

1. If the rule sits inside a function that reads the database, extract it as a
   pure function first. Pass the date or time in as an argument.
2. Build one valid baseline, then change exactly one thing per test.
3. Start the test name with the rule it proves (`Q10: rebuilds when …`). Take the
   expected value from that rule or from `coaching-week-fixtures.json`, never
   from current output.
4. Cover the boundary as well as both sides: equal timestamps, an empty
   alternative, each of the three video positions.
5. For a person with stored history, write down the stored days, the answers and the survey first, then go through the spec's rules
   by ID. Reference: "a change in the number of training days" in `get-today.test.ts`.
6. Break the rule in the code and check that the test fails. Then restore it. For a module in
   `stryker.config.json`, `npm run mutation -- --mutate "<path>:<start>-<end>"` does this for you.

### 6.2 Adding a test for missing data or a database failure

Fake only the HTTP response and keep the real Supabase client, so the client
still turns each failure into an error.

- **Location and naming**: next to the code under test, `<module>.test.ts`.
- **Helper**: `src/lib/services/testing/fake-supabase.ts` (test-only).
- **Reference tests**: `src/lib/services/get-today.test.ts` for a service that takes
  its client as an argument; `src/middleware.test.ts` for code that creates its own.
- **Run**: `npx vitest run src/lib/services/get-today.test.ts`, or `npm test` for everything.

1. List the answers by method and table, in the order they are used:

   ```ts
   const { client, requests, unexpected } = createFakeSupabase({
     "GET profiles": [singleRow(profile)],
     "GET videos": [failure()],
     "GET day_proposals": [rows([])],
     "GET session_confirmations": [rows([])],
     "GET own_workouts": [rows([])],
   });
   const result = await getToday(client, USER_ID, NOW);
   expect(unexpected).toEqual([]);
   expect(result).toEqual({ kind: "error" });
   ```

   `singleRow(null)` is a missing row, `failure()` a 500 and `networkFailure` a
   request that never gets a response. For `.insert()` and `.update()` use
   `inserted` and `updated`.
   An answer can also be a function of the requests so far, so that a read-back returns what was just
   written: `writtenRow` in the reference test.

2. Always assert that `unexpected` is empty. The code may catch the failure of an
   unplanned request, which looks like a passing failure test.
3. Assert which requests were sent, to show that the intended one failed and that
   nothing was written after it.
4. The fake ignores filters and returns whole rows. Assert the filters in
   `requests[n].url`; `rls-check` and `smoke` cover the real database.
5. Code that calls `createClient()` itself: mock only `astro:env/server` and pass
   `createFakeFetch(...).fetch` to `vi.stubGlobal("fetch", …)`. Give a fake session
   an expiry an hour ahead, so no token refresh starts.
6. An error message is user-facing copy: use the approved wording
   (`context/foundation/lessons.md`).

### 6.3 Adding an isolation test for a new personal table

`rls-check` reads the list of tables from `src/db/database.types.ts`. It fails with
`table not classified: <name>` until you describe the table in `tables`. From that
description it runs every cross-person and `anon` attempt, in both directions, and
reads the owner's rows back after each one.

- **Location**: the `tables` object in `scripts/rls-check.mjs`.
- **Reference table**: `day_proposals`, in `tables` and in `checkOwnDayProposals`. For a table whose owner may
  delete any of their rows, `own_workouts` and `checkOwnWorkouts` are simpler.
- **Run**: `npm run rls-check`. It creates accounts and attempts writes, so it refuses any
  Supabase URL that is not local.

1. Apply the migration locally with `npm run db:reset`, which deletes local accounts and
   data. Then run `npm run db:types`. If the table is missing from the types, the check
   cannot notice it.
2. Classify the table. Use `kind: "personal"` if each row belongs to one person, and
   `kind: "shared"` if every signed-in person reads the same rows and no API role writes
   them. A shared table needs only `row`, an `id` column and at least one row seeded by a
   migration; skip to step 6. Views are listed too, but the script does not support them yet:
   extend it first.
3. Describe a personal table's rows:

   | Field            | What to give                                                                                                                |
   | ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
   | `ownerColumn`    | The column that holds the owner's user id                                                                                   |
   | `conflictKey`    | The primary key columns                                                                                                     |
   | `ownerCanInsert` | `true` if the owner may insert and update rows; `false` if the database creates the row and the owner only updates it       |
   | `row(ownerId)`   | A complete, valid row. Include every key column, even one the database would generate                                       |
   | `unusedKey(n)`   | Key values that nobody has a row for, different for each `n`. `{}` only when the owner column is the whole key              |
   | `change(row)`    | New, valid values for the columns a person could change. Each must differ from the stored value; `nextOf` helps with a list |
   | `refusals`       | How each attempt by another signed-in person must be refused (step 4)                                                       |

   The owner needs SELECT and UPDATE on their own rows, because the setup stores them with an
   upsert or an update. For a table without one of these, extend `storeOwnRow` first.

4. Take `refusals` from the migration's grants and policies, never from what the check
   prints:

   | Value        | Expect it when                                                                                                        |
   | ------------ | --------------------------------------------------------------------------------------------------------------------- |
   | `permission` | `authenticated` has no grant for the operation                                                                        |
   | `policy`     | The grant exists and a policy rejects the new row: `insert`, `upsert`, `transfer` (giving their own row to the owner) |
   | `zeroRows`   | The grant exists and a policy hides the owner's row: `select`, `update`, `delete`                                     |

5. Add what owners may do with their own rows, as `checkOwnDayProposals` does, and call it
   next to that function at the end of the script. The shared routine covers only other people.
   If the owner may delete rows, another person's `delete` is `zeroRows`, and the own-row check must
   remove a row and read back that it is gone.
6. Run the check. If an attempt gets through, fix the policy or the grant, not the expected
   refusal.
7. Weaken the policy once and see the check fail. In the local Studio SQL editor
   (`http://localhost:54323`), for example:

   ```sql
   alter policy day_proposals_authenticated_insert_own
     on public.day_proposals with check (true);
   ```

   `insert a row for the owner` must now fail for both the refusal and the owner read-back. The same policy
   holds the date window, so expect the checks that insert a row dated two days ago or ahead to fail too.
   Run `npm run db:reset` to restore the policy, then run the check again.

If you write a cross-person insert by hand, send it **without** `.select()` and then read the
rows back as the owner. Asking for the row back also needs the SELECT policy, which raises the
same error and hides a broken INSERT policy.

**Dates in `day_proposals`.** The database accepts an insert, update or delete only when `local_date` is
within one day of the current UTC date, and a delete only for a row that is not `planned`. Never use a fixed date in a check that writes these rows:
take it from `utcDay(-1)`, `utcDay(0)` or `utcDay(1)`. The policy runs before CHECK and foreign key
constraints, so a date outside the window is refused first and hides the rule you meant to test.
The script reads the UTC date once, so a run that crosses midnight UTC can fail: repeat it.

**A table that references `day_proposals`**, such as `session_confirmations`, needs the owner to have
proposals for the days that the other person tries to write. Otherwise the foreign key refuses the
attempt and hides a broken ownership policy. See `storeNeighbouringProposals`.

**Comparing with production.** `scripts/rls-catalog.sql` lists the policies and grants of each table, to compare local
with hosted Supabase. Add a new table to its list by hand: nothing reports one that is missing.

The message `classified table does not exist: <name>` means the opposite: remove the entry if
the table was dropped, or run `npm run db:types` if the types are out of date.

### 6.4 Shipping a change that includes a migration

A push to `main` deploys the code but never applies a migration. Production must have the
migration before the code that needs it arrives.

- **The check**: `scripts/assert-migrations.mjs`. It runs by itself before a push to `main`
  and before `npm run deploy`. It only reads production.
- **Run it yourself**: `npm run migration-check` compares the files on disk with production.
- **The record**: CI and the deploy build cannot log in to Supabase. They compare the release with
  `supabase/production-migrations.json`, which `npm run migration-record` writes after reading
  production. Commit it on its own or with the code, never with the migration file
  (`context/foundation/lessons.md`), and never edit it by hand.
- **Reference tests**: `scripts/migration-state.test.mjs` for the decision,
  `scripts/assert-migrations.test.mjs` for the script.
- **Once per clone and per git worktree**: `npm install` activates the git hooks. Then log in and
  link the Supabase CLI (`README.md`, "Applying hosted Supabase migrations"). Without `npm install`, a push
  from a new worktree is **not checked and prints no warning**. With the hooks but without the login or the
  link, a push to `main` is blocked; other branches are not checked.

**A migration that adds something**

1. Create the file with a new, current timestamp and commit it on its own (`context/foundation/lessons.md`).
2. Test it locally: `npm run db:reset` (deletes local data), `npm run db:types`, then
   `npm run rls-check`. Commit the generated types with the code. A new table also needs §6.3.
3. Run `npm run migration-check`. It must be blocked and name only your new migration. If it
   names others, find out why before you continue.
4. A human applies it to production with `npm run db:push`. An agent stops here and asks.
   There is no automatic rollback: a mistake is corrected with another migration.
5. Run `npm run migration-check` again. It must now pass. Then run `npm run migration-record` and
   commit the file.
6. Release the code (`README.md`, "Releasing a commit"). Until step 5 is done, `ci` stays red at
   `migration-record-check`, its last step. `smoke` can already pass, so you can push the branch
   before step 4 to test the migration.

**A change that lets people save something new**

An older version may not be able to read it, and a rollback does not remove it. Before the release, run the older code on
the new values: bundle the module from `git show <commit>:<path>`. If it fails, add a row to the table in `README.md`,
"Rollback", with the commit that a version must contain (risk #11).

**A migration that removes something**

The order is reversed, because the code in production still uses what you are removing.

1. Release the code that stops using it, without the migration file. Wait until it is live.
2. Commit the migration and test it locally, as above.
3. A human applies it with `npm run db:push`.
4. Run `npm run migration-record`. Release the migration, the updated record and the regenerated
   types together, in separate commits. CI fails if the types still
   contain what you removed.

Treat a rename as both: add the new name, release code that uses it, then remove the old one.

**Merging a pull request on GitHub**

The merge deploys, and no local hook runs. GitHub allows it only when `ci` and `smoke` have passed,
and `ci` fails while the record lacks one of the branch's migrations. For a live answer, check out
the branch and run `npm run migration-check`.

**If the release is blocked**

| The message says                                  | What to do                                                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Production does not have these migrations         | Apply them (step 4 above), then release again                                                        |
| The record of production does not have these      | Apply them if needed, then run `npm run migration-record` and commit the file                        |
| The Supabase CLI would silently skip these files  | Rename them to `YYYYMMDDHHmmss_short_description.sql`                                                |
| These migration files share a version number      | Give the new one a later version                                                                     |
| Could not read, or could not use, the record file | Run `npm run migration-record` and commit the file                                                   |
| This clone is linked to the wrong project         | Link it with the command in the message                                                              |
| Could not read production's migrations            | Log in and link with the commands in the message. For an urgent release only, use the override below |

`ALLOW_UNREADABLE_MIGRATIONS=1 git push` releases when production cannot be read, so nothing has
been checked: confirm the migrations another way first. It does not let through a migration known
to be missing, a wrong file name or a wrong project.

A warning that production has migrations this release does not contain does not block. Expect it
between applying a migration and pushing its file; otherwise, find out where they came from.

### 6.5 Adding a test for a form or endpoint that saves data

A redirect does not prove a save. Show three things: a failed save is reported as a
failure, a refused submission writes nothing, and a saved answer reads back unchanged.

| What to prove                                                 | Where                                           | Reference test                      |
| ------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------- |
| Each rule accepts and refuses the right values                | Unit, next to the service: `<module>.test.ts`   | `src/lib/services/survey.test.ts`   |
| The redirect, its message and the requests sent               | Endpoint, next to the route: `_<route>.test.ts` | `src/pages/api/_survey.test.ts`     |
| The database stores what was submitted                        | `steps` in `scripts/smoke.mjs`                  | `submitSurvey` and the survey steps |
| The database refuses a bad value written without the endpoint | An own-row check in `scripts/rls-check.mjs`     | `checkRefusedDaysChangeNothing`     |

- **The underscore is required** for a test inside `src/pages/`. Without it, Astro turns the
  file into a public route. Vitest finds the file either way.
- **Helpers**: `fake-supabase.ts` (§6.2) and `fake-session.ts` (a signed-in person), both in
  `src/lib/services/testing/`.
- **Run**: `npx vitest run src/pages/api/_survey.test.ts`, or `npm test` for everything;
  `npm run rls-check`; `BASE_URL=http://localhost:4321 npm run smoke` against a running server.

**Rules**

1. Start from one valid submission and change one thing per test. Take the allowed values from
   the spec, never from the form's own validation or from current output.
2. Cover values that must be kept: when an answer is missing because the form could not know it, assert that
   the UPDATE body has no key for it. A `null` or a default would erase the stored answer. In the survey this
   holds for the time zone, and for trainers when the form says that it could not load the saved ones.
   Otherwise, choosing no trainer is an answer and is stored as no preference.

**Failed saves**

3. Call the real `POST` with the client from `createFakeSupabase`, as `submit` does in the
   reference test. Answer the write with `failure()`, `networkFailure`, an `AbortError` (the
   5-second limit), and an empty 200 and 404. None may lead to the success page.
4. Report success only when the database returned the saved row: end the write with `.select(…).single()`
   and check the row, not only `error`. The survey selects `id`; own workouts and session answers select the
   saved columns and compare them. In the test, answer with `singleRow(…)`; `updated` has no row, so it
   counts as a failed save. A delete ends with `.select("local_date")` alone: an empty list is a success,
   because the row is already gone, and a missing list is not confirmed.
   The exception is a write where two tabs may race, such as today's row: `storeProposal` writes without
   `.select()` and then reads the row back, so that both tabs see what was stored (§6.2, step 1).
5. Assert the exact approved message, written out in the test, so that raw error text or
   changed wording fails. After a network failure or a timeout the save may still have
   happened, so the message must not say that nothing was saved.
6. For a valid submission, assert the whole body of the write and the person's id in
   `requests[n].url`, because the fake ignores filters.
7. For a signed-out person and a failed sign-in check, run the real middleware and then the
   endpoint, as `submitThroughMiddleware` does. No database request may be sent.

**Refused submissions**

8. In the endpoint test, assert the message and that no write was sent.
9. In `smoke`, save a valid form first. Then submit one with a broken rule **and** a different,
   valid value in another field. The first answers must still read back; without the second
   change, a partial save would go unnoticed.
10. A person can also write to their own row directly. If a bad value there would break the app,
    add a database constraint (§6.4) and check it in `rls-check`: store a valid row, attempt the
    write, expect the constraint by name, then read the row back unchanged.

**Read-back**

11. In `smoke`, read the stored values from the page that shows them. For a React form they are
    in the island's `props`; `readSurvey` decodes them. A page without the form must be an
    error, never an empty result.
12. Save values that differ from the form's defaults, then save a second set that differs in
    every answer. The first save finds lost answers, the second finds answers that never change.
13. Leave one optional answer, such as `preferred_trainers`, out of the save in the code and see
    `smoke` fail and name it. Without a required answer the database refuses the whole save, so
    that does not test the read-back. Then restore the code. A preview server needs a new
    `npm run build` and a restart each time.

**Dates**

14. An endpoint reads the clock itself, so fake only `Date` and let timers run, as
    `src/pages/api/_own-workout.test.ts` does. Cover 23:30 UTC, when Warsaw is already on the next day and New
    York is not. A test of a time limit or a delay fakes the timers too, as `src/auth-timeout.test.ts` does.
    A test must give the same result on every weekday and at every hour. Two did not: the calendar
    walk failed while its zone was on a Monday and blocked releases, and `smoke` failed between 10:00 and 11:00 UTC.

### 6.6 Per-rollout-phase notes

**Phase 1 — Today's answer** (2026-12-18, `testing-todays-answer`)

- Four fixes shipped with the tests: a re-tagged video rebuilds today's row; a row
  stored by another tab for a different slot gives the load error; a failed sign-in
  check is explained on the sign-in page; database requests are not retried, and the
  app waits at most 5 seconds for a response to start.
- `smoke` now picks training days that include today, so it checks videos on every
  day of the week.
- Known gaps:
  - A survey edit saved while the dashboard is loading can be missed until the next
    day. The window is the length of one save; there is no timing test.
  - The dashboard's error markup was checked by hand, not by an automated test.
  - A database response that starts and then stalls has no time limit: the client stops
    its timer once the response headers arrive.
- Handed to Phase 3 and fixed there, both in `POST /api/survey`: during an auth outage it
  redirected to a plain sign-in page, and a failed save showed raw client error text.

**Phase 2 — Release and data safety** (2026-12-19, `testing-release-and-data-safety`)

- A push to `main` and `npm run deploy` stop when production lacks one of the release's
  migrations, or when production cannot be read (§6.4).
- `npm install` now activates the git hooks. Before this phase no hook ran, including the
  existing `pre-commit`.
- `rls-check` covers every personal table and operation in both directions, reads the owner's
  rows back after each attempt, and fails for an unclassified table (§6.3).
- Known gaps in the release check:
  - Merging a pull request on GitHub deploys without the check. Handed to Phase 4; until then,
    run `npm run migration-check` on the branch before merging.
  - `git push --no-verify` and `HUSKY=0` skip the hook.
  - The hook is skipped without a message in a git worktree where `npm install` has not run, and
    while a branch from before this phase is checked out. Handed to Phase 4 as well: a check in the
    deploy build would not depend on the local checkout. If in doubt, run `npm run migration-check`.
  - It compares version numbers only, not names or contents. A new migration that reuses an
    already applied timestamp passes, although production never ran it. The same is true of an
    applied migration that was edited afterwards.
  - Policies or tables changed by hand in the Supabase dashboard are not noticed.
- Known gaps in `rls-check`:
  - It does not detect an UPDATE or DELETE grant to `anon` without SELECT. Such a grant is not
    usable through the API on its own: a filtered write also needs SELECT, and the API refuses
    a write without a filter. Adding SELECT makes the check fail.
  - It does not detect an UPDATE policy that has lost its ownership test while the SELECT policy
    still holds. Other people's rows stay protected in that state, because a filtered update also
    needs the SELECT policy. The same is true of DELETE policies. Review both by reading the migration.
  - It tests the migration files on local Supabase, not production.
  - It does not cover `SECURITY DEFINER` functions, storage or realtime. The app exposes none
    today; re-evaluate when one is added.

**Phase 3 — Survey integrity** (2026-12-19, `testing-survey-integrity`)

- Fixes in `POST /api/survey`: a save counts as successful only when the database returned the
  row. A failed save, a failed sign-in check and a signed-out person each get an approved message.
- Saving a form that could not load the saved answers keeps the stored trainers, unless the
  person chose something.
- The database refuses nested `training_days` and `intense_days`. Before this, a direct write
  could store them, and the dashboard showed a wrong week without an error.
- New tests: every survey rule, all 210 possible choices of days in a five-day week, and the endpoint's failures.
  `smoke` reads the stored answers back, and `rls-check` covers nested and repeated days (§6.5).
- Known gaps:
  - The answers a person just entered are not kept after a failed or refused save. The form shows
    the stored answers.
  - Owners can still write other values to their own row directly, such as another goal, an
    unknown trainer, an invalid timezone or a completion date. None has a harmful effect today;
    re-evaluate when code starts to rely on one of them.
  - When a save fails and the saved answers then fail to load, the page shows only the save error.
  - `smoke` does not check `timezone`, because the survey page does not show it. Unit tests cover it.

**Follow-up — Waiting for Supabase Auth** (2026-12-19, `auth-check-timeout`)

- Closes a gap found in Phases 1 and 3: a page could wait 25 to 60 seconds when Supabase Auth did
  not answer. The whole sign-in check now ends after 5 seconds, and the session cookie stays.
- `src/auth-timeout.test.ts` proves it with fake time and requests that never answer. Copy its
  `stubAuth` and `expectAnswerAt` for another time limit.
- Known gaps:
  - Sign-out can take about 10 seconds in an outage, because the sign-in check runs first.
  - Signing out with an expired session while Auth is down leaves the cookie in the browser. The
    person looks signed out, but is signed in again once Auth recovers. This is older than the fix.
  - Sign-up has no limit, on purpose: it can be slow and still create the account.

**Follow-up — Password reset** (2026-12-20, `password-reset`)

- `src/pages/api/auth/_password-reset.test.ts` runs the three endpoints behind the real middleware.
  It proves that an address with an account gets the same answer, cookies and time as one without,
  that only a session from a reset link can set a password, and the message for every failure.
- `smoke` reads the real email from the test mailbox, so CI starts Supabase with `mailpit`.
- Fixed on the way: a password change (`PUT /user`) used the time limit of the sign-in check, which
  has ended by then, so it could have waited forever.
- The review found two more faults, both fixed with tests: a made-up token could sign a person in to the
  sender's account, and a refused link could sign a person out.
- Known gaps:
  - Supabase's default link is used up when it is first opened, so an email scanner can spend it. The
    person then sees that the link was already used and asks for another.
  - Nothing tests the hosted template, SMTP or Site URL. After changing one, reset a password in
    production by hand.
  - An email that cannot be sent to an existing account is only logged. Telling the person would
    reveal the account.
  - Link expiry after one hour is Supabase's rule. It answers like a used link, which `smoke` covers.
  - With a custom template, the unused token is in the page's address, so Workers Logs can contain it.
  - A request whose body is not a form causes a server error in five endpoints: `reset-link`, `forgot-password`,
    `new-password`, `signin` and `signup`. No form in the app sends one (review F6).
  - A good link is called invalid if the page is reloaded before Continue, or without JavaScript. The person must
    ask for another one, and without JavaScript that one fails too (review F7).
  - `/auth/password-changed` can be opened without a change. It then says that the password was changed and that
    the person is signed in (review F8).
  - Continue does not say which account the link is for, so somebody else's link signs a person in to that account.
    The next page names it (review F9).
  - No test follows a valid link from a custom template (`token_hash`) from start to finish.

**Phase 4 — Quality-gates wiring** (2026-12-19, `testing-quality-gates-wiring`)

- `main` accepts only commits whose `ci` and `smoke` have passed, also from the owner. Closes the
  gap that a failing `rls-check` could be released.
- The deploy build runs the tests and compares the migrations with a tracked record (§6.4). Closes
  the gaps for GitHub merges and checkouts without hooks, handed over by Phase 2.
- Each gate was seen to refuse a harmless bad commit: Cloudflare a failing test (`9937903`), GitHub
  an unchecked commit and one with a failing `rls-check`. The live version did not change.
- Passing in CI does not prove that the deploy build passes. `075a910` passed `ci` and `smoke`, but a
  test failed only in Cloudflare's container, so the commit reached `main` and did not go live.
  `5a0f13d` fixed the test. Check "Workers Builds: home-fit" after every release.
- After Claude edits a file in `src/` or `scripts/`, the related tests run and failures are shown to
  it (`scripts/test-related-hook.mjs`, registered in `.claude/settings.json`).
- Known gaps:
  - The record can be out of date or edited by hand. Production is read live only before a local push
    and a manual deploy.
  - `npm run deploy` does not pass through the ruleset, so `rls-check` and `smoke` do not protect it.
  - After an emergency the ruleset can be left off. Check it on GitHub: Settings → Rules.
  - The hook does not run for files changed by a shell command or in another editor, and does not see
    tests that read a file from disk, such as the coaching-week fixtures. CI runs everything.

**Session confirmation** (2026-12-19, `session-confirmation`, roadmap S-03)

- `rls-check` covers `session_confirmations`, and proves that a proposal cannot be inserted for, or
  moved to, a date outside UTC yesterday to tomorrow (§6.3).
- `smoke` answers the question about the previous session, changes the answer, and sees an older day
  refused. To get a real past proposal, it saves the survey in the zone `Pacific/Pago_Pago`, opens
  the dashboard, then saves the survey in `Pacific/Kiritimati`.
- Known gaps:
  - The app, not the database, enforces "latest day" and the 6-day limit. A direct write can answer
    any day that has a proposal, but only the person's own.
  - Owners can still change their own proposals dated from UTC yesterday to tomorrow, so a proposal
    can change after its day was answered.
  - `rls-check` cannot prove the `using` condition that stops edits of rows that are already old,
    because such rows cannot be created through the API. It was checked once by hand in SQL on
    2026-12-19. Review it by reading the migration.
  - `smoke` does not check the marks in the week calendar. Unit tests cover the rules, and the calendar walk sees
    "Done". Since the shorter weeks, `smoke` does check which days rest.

**Week reshaping** (2026-12-20, `week-reshaping`, roadmap S-04 and S-05)

- `coaching-week.test.ts` runs the map and recompute fixtures against the app's own code.
- `get-today.test.ts` covers reshaping, advised rest, a logged day, and each past read that fails.
- `rls-check` covers `own_workouts`, the first table whose owner may delete rows (§6.3).
- `smoke` logs strength for yesterday, sees today change to cardio, reloads, and removes the entry.
  Its survey makes today the intense strength day, so the result does not depend on the weekday.
- Known gaps:
  - The app, not the database, enforces the log window of today and the previous 6 days. A direct
    write can log any day, but only the person's own.
  - A double training day cannot be recorded: an own workout replaces that day's proposed session.
  - Runs of training days are judged on the 28 days of proposals that the dashboard reads. A
    confirmed session older than that counts only towards the week number.
  - Whether a past own workout was on the plan is judged by the current survey, so a change of training
    days can add or remove an advised rest day.
  - "Remove" deletes whatever is logged for that day. An old tab can delete an entry that another tab
    has just replaced.
  - After a move to a time zone further west, a workout logged for "today" can be dated tomorrow. It is
    hidden until that date arrives, and then counts as that day's workout.
  - Logging a workout for an earlier day can replace today's session, even if the person has already done it. A hint
    on the form, to log today's workout first, is the only protection.
  - `smoke` does not reach advised rest. Unit tests cover the rule and the stored row. The screen
    was checked by hand on 2026-12-20.

**Unplanned day paths** (2026-12-20, `unplanned-day-paths`, roadmap S-06)

- `coaching-week.test.ts` runs every fixture, for three, four and five training days, including those with `moved` and `one_off` sessions.
- `get-today.test.ts` covers each recommendation, a chosen and a released day, and each failed read.
  `_day-path.test.ts` covers every accepted and refused choice, the undo, and unconfirmed writes.
- `rls-check` proves that only the owner can delete a chosen path, that a planned row cannot be
  deleted, and that the database refuses an impossible source day.
- `smoke` chooses and undoes the extra session on any weekday, and the move when one is offered. On a
  Sunday none is, so it checks the explanation instead.
- Known gaps:
  - A planned row left on a day that later became unplanned can still be asked about.
  - The app, not the database, checks that a choice matches the offer. Through direct requests, owners
    can store another path, or turn a recent planned row into a chosen one and delete it, but only
    their own.
  - Deleting a chosen path also deletes the answer for that day. The app offers the undo only on the
    same day, before the question is asked.
  - After a move to an earlier time zone, today can already have an answer. After a "no", the source
    day is planned again while today still shows the chosen session.
  - An undo pressed after midnight is refused with the text for a late choice.
  - An undo in an old tab removes whatever path is chosen for today, also one chosen later in another tab.
  - A person who moves today's session away and then removes today's weekday from the survey still reads
    that the session was moved.
  - The recommendation for six sessions in a week is covered only by the engine's tests, because
    `getToday` always finds the run of training days first.

**Browser walks** (2026-12-20, `browser-test-foundation`, roadmap F-04)

- `main-path.spec.ts` proves that what a person ticks in the survey is what is saved, and that the browser's
  time zone decides today's answer. Before this, `smoke` sent no time zone, so nothing covered it.
- `password-reset.spec.ts` opens the real link from the email. Closes the gap of the password reset change.
- `early-typing.spec.ts` protects a fix made on the way: the sign-in, sign-up and password forms reported
  text typed before they were ready as missing.
- Each walk was seen to fail with the fault it protects against.
- `account-phone.spec.ts` also opens the survey on a phone set to dark (2026-12-21). Without one line of CSS, controls
  followed the device's dark setting, and that fault had reached production.
- In CI the walks add about 25 seconds to the `smoke` job: 13 to install Chromium and 11 to build the app and run
  them. The whole job took 151 seconds, against 120 in the last run before (one run each).
- A branch with a deliberately failing walk turned `smoke` red, so `main` would refuse such a commit.
- Known gaps:
  - Chromium only. `dashboard-phone.spec.ts` (2026-12-21, `dashboard-redesign`) checks the dashboard at 360 px, and
    `account-phone.spec.ts` (2026-12-21, `survey-and-account-pages-redesign`) sign-in and the survey; the password-reset
    pages are walked on a desktop screen only.
  - The dashboard at 360 px is checked only on a training day of a new person. A rest day with its paths, advised rest, a workout logged for today,
    the question about the previous session and the load error are not.
  - No walk opens the sign-up page, and none signs out. `smoke` posts both forms.
  - No test opens an address such as `/dashboard?day=<last Sunday>` while the calendar cannot load. The page then shows
    today; that was checked by reading.
  - In the survey, a click made before the form is ready does nothing. No tick appears, so the person can see it.
  - Unplanned days and session answers have no walk. `smoke` covers them without a browser. Own workouts have one,
    `dashboard-calendar.spec.ts` (2026-12-21, `clickable-week-calendar`): yesterday is clicked, logged and seen Done at
    360 px.
  - If midnight passes in Warsaw during a run, that run does not notice a lost time zone. It still passes.
  - The walks find elements by the text a person reads, so a change of wording must update them too.

**Mutation tests** (2026-12-20, `mutation-testing-baseline`)

- Stryker showed 14 behaviours that could break without a test failing. None was a fault in the app, and each has a test
  now.
- 118 missed faults were left alone on purpose. The archived `research.md` gives the reasons.

**Shorter weeks** (2026-12-22 to 2026-12-28, `shorter-week-coaching-rules`, `four-day-week` and `three-day-week`, roadmap
F-06, S-11 and S-12)

- `coaching-week.test.ts` runs the fixtures for three, four and five days, and changes from one number to another in the
  middle of a week. `survey.test.ts` accepts all 105, 210 and 210 possible choices of days.
- `get-today.test.ts` and `_day-path.test.ts` cover full weeks of three and four days, and a change from five to four.
- `rls-check` proves that the database refuses a wrong number of training or intense days.
- `smoke` goes from five to four to three days on one account and checks which days rest each time.
- Known gaps:
  - After a rollback, an older version cannot plan some saved weeks (risk #11). `README.md`, "Rollback", says what to
    check first.
  - Changing the number of days was not tested for every kind of stored history. Closed by Phase 5, below.
  - The new days apply at once and sessions already done count, so the week of the change can hold more sessions than
    the new number. This is accepted.
  - Three choices of four days can end with one strength session in a week. `coaching-week-spec.md` accepts it.
  - Saving a shorter week was never checked in production, for three days on purpose. `smoke` saves both on the released
    commit.

**Phase 5 — Changed weeks and rollback** (2026-12-28, `testing-changed-weeks-and-rollback`)

- `get-today.test.ts`, "a change in the number of training days", covers a week that has already started: a dropped day that was
  opened and not answered, a moved session whose source day is dropped, and the session and mark of a past day that was
  never opened. No app fault was found. For each case, a small fault passed all earlier service tests.
- `survey-reduce.spec.ts` reopens a saved five-day survey and reduces it to four and then three days. The earlier walks only
  change a form that was never saved.
- `dashboard-keyboard.spec.ts` reaches every calendar day, opens yesterday and logs a workout without a mouse.
- The rollback check stays an instruction. `README.md`, "Rollback", now puts it before the command and says how to find the
  commit behind a version.
- One expected value was first worked out wrongly by hand, without M6. The test failed, and the spec agreed with the app. When a new
  test fails, go through every rule of the spec again before you suspect the app, and never copy the app's answer.
- Known gaps:
  - A dropped day that was opened and not answered stops counting once a newer day is opened, so a later session of the week can
    change although the person did nothing. This follows P8, and the owner accepted it on 2026-12-28.
  - The rollback check can be skipped, and the Cloudflare dashboard does not mention it.
  - A tick removed from a saved survey before the form is ready is not removed. The tick stays visible, and saving stores the old
    days again.
  - The keyboard walk runs in Chromium only, and does not check that the focus can be seen. No test uses a screen reader.

### 6.7 Adding a check that must block a release

| The check needs | Where to add it                                         | Reference                      |
| --------------- | ------------------------------------------------------- | ------------------------------ |
| No Supabase     | `release-build` in `package.json`                       | `week-check`                   |
| Supabase        | A step of the `smoke` job in `.github/workflows/ci.yml` | `rls-check`, `catalogue-check` |

1. Prefer a Vitest test: `npm test` is already part of `release-build`, so nothing needs wiring.
2. In `release-build`, keep `astro sync` first, because lint needs its output, and
   `migration-record-check` last, so that its failure means everything else passed.
3. Do not add a check only to the Cloudflare dashboard, and do not rename the jobs `ci` and `smoke`:
   the ruleset refers to them by name. A new job blocks nothing until it is added to the ruleset.
4. See it fail once. Commit a harmless break on a throwaway branch and push it: the job must go red.
   Then try to push that commit to `main`: GitHub must refuse it. Break only a test or a check, never
   app code, and ask before the push to `main`.

### 6.8 Adding a browser walk

Only for something that a cheaper test cannot show: code that runs in the browser (a form's behaviour, a client
script, the time zone) or a journey whose steps depend on it. A rule belongs in a unit test (§6.1), a save in an
endpoint test and `smoke` (§6.5). One walk per risk, not per page.

- **Location and naming**: `tests/e2e/<journey>.spec.ts`, usually one test per file; a second is fine for the same page and
  risk, as in `account-phone.spec.ts`. Its header names the risk from §2. A test may
  also protect a fixed defect, as `early-typing.spec.ts` does; its header then names the defect.
- **Reference test**: `tests/e2e/main-path.spec.ts`. With an email: `tests/e2e/password-reset.spec.ts`.
- **Helpers**: `account`, `signIn`, `openPage` and `waitUntilInteractive` in `tests/e2e/support/test.ts`;
  `saveSurvey` in `tests/e2e/support/survey.ts`; the calendar's dates and names in `tests/e2e/support/calendar.ts`;
  `readResetLink` in `tests/e2e/support/mailbox.ts`. `newDevice` opens a page as on another device, signed out.
- **Saving the survey when the form is not the risk**: `saveSurvey`, as in `dashboard-calendar.spec.ts`.
- **By keyboard**: `dashboard-keyboard.spec.ts`. Use only `page.keyboard`, and check which element has the focus before each key.
  `click`, `check`, `fill`, `focus` and `locator.press` set the focus themselves, so they pass for what Tab never reaches.
- **Run**: `npm run e2e`, or `npm run e2e -- <part of the file name>` for one walk. Setup: `README.md`, "Browser tests".

1. Import `test` from `./support/test` and use `account`. It is a new person for each test, so walks can run in any
   order and at the same time. Accounts stay in the local database until `npm run db:reset`.
2. Find elements by role and by the text a person reads, never by class, position or test id, so that a
   walk survives a change of look. Measure positions or colours only when they are the risk, as the phone walks do.
   Check the right edge of each element there: the page hides what is too wide, so it never scrolls sideways.
3. After opening a page with a form, call `waitUntilInteractive`: ticks made earlier are lost. Never wait for a fixed time.
4. Check what the person ends up with, such as the saved answers after opening the page again. A heading or an
   address alone is there even when the save failed.
5. If "today" matters, run the browser in a time zone where the date differs from the app's fallback, as
   `main-path.spec.ts` does. Otherwise a lost time zone goes unnoticed.
6. Run the walk twice. Then break the code it protects, see it fail for the right reason, and restore the code.
   Playwright rebuilds the app on every run.

A failing walk is a signal. If the wording or a label changed on purpose, update the walk. If the behaviour changed,
find out why before touching the test.

## 7. What We Deliberately Don't Test

Exclusions agreed during the rollout (Phase 2 interview, Q5) and confirmed by the owner on 2026-12-28. Future
contributors should respect these unless the underlying assumption changes.

- **Generated shadcn/ui components** — not our code. Re-evaluate if they are edited by hand. (Source: Phase 2 interview Q5.)
- **Snapshots of page layout and wording** — they break constantly and catch little. Re-evaluate if visual regressions reach users. One did, dark mode on 2026-12-21; it got a targeted check in `account-phone.spec.ts` instead of a snapshot, and the next one should too. (Source: Phase 2 interview Q5.)
- **Whether YouTube videos still play** — outside our control; videos are retired by hand. Re-evaluate if dead links become common. (Source: Phase 2 interview Q5.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-12-28, without the settings on GitHub and Cloudflare
- Stack versions last verified: 2026-12-28
- AI-native tool references last verified: 2026-12-18

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
