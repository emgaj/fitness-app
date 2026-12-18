# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-12-18

## 1. Strategy

Tests follow three non-negotiable principles for this project:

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

Hot-spot scope used for likelihood weighting: `src/`, `supabase/migrations/` (10 commits in the 30 days to 2026-12-18; generated database types excluded).

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. Risks are failure scenarios in user / business
terms, not test names. The Source column cites the _evidence that surfaced
this risk_ — never a specific file as "where the failure lives" (that is
research's job, see §1 principle #3).

| #   | Risk (failure scenario)                                                                                                                   | Impact | Likelihood | Source (evidence — not anchor)                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A person opens the app ready to train and gets an error, a blank day or a misleading answer because data is missing or the database fails | High   | High       | interview Q1, Q4; PRD §Guardrails, §Non-Functional Requirements; hot-spot dir `src/lib/services/` (4 commits/30d)                                                 |
| 2   | New code goes live before its migration is applied, so pages or saves break for everyone                                                  | High   | High       | interview Q2; archive/2026-09-27-per-person-data-safety and archive/2026-12-17-curated-video-catalogue plans; hot-spot dir `supabase/migrations/` (3 commits/30d) |
| 3   | A survey save loses or alters earlier answers, or looks successful when nothing was stored                                                | High   | High       | interview Q4; archive/2026-12-17-todays-pick review (F4); hot-spot dir `src/components/survey/` (4 commits/30d)                                                   |
| 4   | Today's picks are wrong: they do not match the day's label, ignore a survey edit, change on reload, or repeat yesterday's pick            | Medium | High       | interview Q3, Q4; PRD §Guardrails, US-01; archive/2026-12-17-todays-pick review (F1, F7); hot-spot dir `src/lib/services/` (4 commits/30d)                        |
| 5   | Abuse: a signed-in person reads or changes another person's answers or picks                                                              | High   | Medium     | PRD §Access Control; roadmap F-01; upcoming slices that store personal data (roadmap S-03 to S-06)                                                                |
| 6   | Abuse: a person bypasses the form and stores answers that cannot produce a valid week                                                     | Medium | Medium     | PRD FR-003; archive/2026-09-28-training-survey plan; roadmap S-03 note on owner-editable rows                                                                     |

### Risk Response Guidance

| Risk | What would prove protection                                                                                               | Must challenge                              | Context `/10x-research` must ground                                                                                       | Likely cheapest layer            | Anti-pattern to avoid                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| #1   | Every failure or missing-data case shows a clear message or a valid answer, never a blank or an unhandled error           | "No data" means "rest day"                  | How each failed or empty read reaches the page; which states are legitimate; the approved wording                         | unit + integration               | Happy-path-only; mocking away the failure being tested            |
| #2   | Migrations missing from production are caught before the code that needs them is released                                 | Green CI means production has the schema    | Release order; what can read production's migration state without giving a pipeline new credentials; human-approval rules | release check                    | Checking only a freshly reset local database                      |
| #3   | Saved answers read back unchanged, unsupplied answers are not silently erased, and a failed save is reported as a failure | A redirect means the answers were saved     | Which answers a save writes; how absent values behave; what a failed or zero-row write returns                            | integration                      | Asserting only the redirect                                       |
| #4   | Picks stay the same on reload, rebuild exactly when they should, match the day's label, and exclude yesterday's pick      | A stable reload means the picks are correct | The rules for creating, keeping and rebuilding; the local-day boundary; ordering and race guarantees; the spec's fixtures | unit                             | Implementation mirror: expected values copied from current output |
| #5   | Person B can neither read nor change person A's data, for every personal table and operation                              | Being signed in means being allowed         | Every personal table, its permitted operations, and what the existing isolation check already proves                      | integration (extend `rls-check`) | Single-user tests; treating an empty result as proof of denial    |
| #6   | Invalid direct submissions are refused and the stored answers stay unchanged                                              | Browser validation is enough                | Server and database rules compared with the survey spec; what an owner can write outside the form                         | unit + integration               | Using the form's own validation as the expected result            |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| #   | Phase name              | Goal (one line)                                                                                | Risks covered | Test types                  | Status        | Change folder                          |
| --- | ----------------------- | ---------------------------------------------------------------------------------------------- | ------------- | --------------------------- | ------------- | -------------------------------------- |
| 1   | Today's answer          | Prove every day gets a correct, stable answer, even when data is missing or the database fails | #1, #4        | unit + integration          | change opened | context/changes/testing-todays-answer/ |
| 2   | Release and data safety | Prove missing migrations are caught before release and personal data stays isolated            | #2, #5        | release check + integration | not started   | —                                      |
| 3   | Survey integrity        | Prove survey answers are saved faithfully and invalid submissions are refused                  | #3, #6        | unit + integration          | not started   | —                                      |
| 4   | Quality-gates wiring    | Make failing tests block a production release; add fast local feedback after edits             | cross-cutting | gates, post-edit hook       | not started   | —                                      |

Status vocabulary: `not started` → `change opened` → `researched` → `planned` → `implementing` → `complete`.

## 4. Stack

Test-base profile on 2026-12-18: **sparse**. Vitest is configured with two
test files, both in `src/lib/services/`. Dependency-free scripts cover the
auth flow, data isolation, the catalogue and the coaching-week fixtures.

| Layer                | Tool                                                        | Version              | Notes                                                                                 |
| -------------------- | ----------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------- |
| unit                 | Vitest                                                      | 5.1.2                | Runs in Node, not workerd; keep to pure modules                                       |
| integration          | `npm run rls-check`, `npm run smoke` against local Supabase | Supabase CLI 2.117.0 | Extend these before adding a new tool; already run in CI                              |
| component / endpoint | none yet — see Phase 1                                      | —                    | Add only if research finds a risk the layers above cannot reach                       |
| API mocking          | none                                                        | —                    | Not planned; prefer pure logic or local Supabase                                      |
| e2e                  | none                                                        | —                    | No current risk needs a browser test                                                  |
| accessibility        | `eslint-plugin-jsx-a11y`                                    | 6.10.2               | Static linting only                                                                   |
| AI-native            | none                                                        | n/a                  | Deliberately omitted: no current risk gains signal beyond cheaper deterministic tests |

**Stack grounding tools (current session):**

- Docs: none for this stack (Context7 and Astro/Vitest docs tools not available in current session) — versions taken from installed packages; checked: 2026-12-18
- Search: web search — official Astro docs mark the Container API experimental; Cloudflare renamed `@cloudflare/vitest-pool-workers` to `@cloudflare/vitest-plugin`; re-check official docs and Vitest 5 support before adopting either; checked: 2026-12-18
- Runtime/browser: built-in browser tools — available for manual verification, not used as a test layer; checked: 2026-12-18
- Provider/platform: GitHub CLI — `main` has no repository rulesets; classic branch protection could not be read, so Phase 4 must confirm it; checked: 2026-12-18

## 5. Quality Gates

The full set of gates that must pass before a change reaches production.
"Required after §3 Phase N" means the gate is enforced once that rollout
phase lands; before that, the gate is planned.

| Gate                               | Where                     | Required?                    | Catches                                       |
| ---------------------------------- | ------------------------- | ---------------------------- | --------------------------------------------- |
| lint + typecheck                   | local + CI + deploy build | required                     | syntactic / type drift                        |
| unit tests                         | local + CI                | required                     | logic regressions                             |
| isolation, catalogue and smoke     | CI                        | required                     | data leaks, coverage gaps, broken auth flow   |
| migration state check              | before release            | required after §3 Phase 2    | code released ahead of its schema             |
| tests block the production release | between merge + prod      | required after §3 Phase 4    | failing tests reaching production             |
| post-edit hook                     | local (agent loop)        | recommended after §3 Phase 4 | regressions at edit time; not a CI substitute |

Known gap: the production deploy build runs lint, type checks and the build,
but not the tests (`AGENTS.md`, Environment and CI). Phase 4 closes it.

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships; before that, the sub-section reads
"TBD — see §3 Phase N."

### 6.1 Adding a unit test for pick or coaching logic

- TBD — see §3 Phase 1 for the keep/rebuild/no-repeat pattern.

### 6.2 Adding a test for missing data or a database failure

- TBD — see §3 Phase 1 for the "every day has an answer" pattern.

### 6.3 Adding an isolation test for a new personal table

- TBD — see §3 Phase 2 for the two-person access-denial pattern.

### 6.4 Shipping a change that includes a migration

- TBD — see §3 Phase 2 for the migration state check.

### 6.5 Adding a test for a form or endpoint that saves data

- TBD — see §3 Phase 3 for the read-back and invalid-submission patterns.

### 6.6 Per-rollout-phase notes

- None yet.

## 7. What We Deliberately Don't Test

Exclusions agreed during the rollout (Phase 2 interview, Q5). Future
contributors should respect these unless the underlying assumption changes.

- **Generated shadcn/ui components** — not our code. Re-evaluate if they are edited by hand. (Source: Phase 2 interview Q5.)
- **Snapshots of page layout and wording** — they break constantly and catch little. Re-evaluate if visual regressions reach users. (Source: Phase 2 interview Q5.)
- **Whether YouTube videos still play** — outside our control; videos are retired by hand. Re-evaluate if dead links become common. (Source: Phase 2 interview Q5.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-12-18
- Stack versions last verified: 2026-12-18
- AI-native tool references last verified: 2026-12-18

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive — in particular when week reshaping (roadmap S-04) ships,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
