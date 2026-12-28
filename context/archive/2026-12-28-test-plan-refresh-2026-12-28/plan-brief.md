# Test Plan Refresh — Plan Brief

> Full plan: `context/changes/test-plan-refresh-2026-12-28/plan.md`
> Research: `context/changes/test-plan-refresh-2026-12-28/research.md`

## What & Why

The test plan tells every person and agent what to test in HomeFit and how. Its strategy was last reviewed on 2026-12-18, and two milestones have been finished since. This change brings it up to date, so that new tests go where they matter most.

## Starting Point

Most of the plan still holds: the tool versions, the release gates and most of the cookbook. The evidence and counts are old, one example fails if copied, four rules are too broad, and the shorter weeks have no notes.

## Desired End State

The plan describes the app as it is now. It lists eleven risks, shows Phase 5 as the next work on tests, and names the known gaps. `README.md` and `AGENTS.md` agree with it on the four points corrected here.

## Key Decisions Made

| Decision              | Choice                                                      | Why                                                                             | Source   |
| --------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- | -------- |
| Biggest concern       | A wrong day's plan; risk #4 goes from Medium to High impact | The owner named it as what would hurt most                                      | Plan     |
| Risk map and strategy | Update both, and keep all existing numbers                  | The browser walks and other documents refer to those numbers                    | Plan     |
| Rollback              | New risk #11, High impact and Low likelihood                | An older version cannot plan some saved weeks, but a rollback is rare           | Research |
| New principle         | A check counts only after it has been seen to fail          | Reviews of five changes found checks that could not fail or proved too little   | Research |
| Tests                 | Documents only; the missing tests become Phase 5            | Keeps this change quick to review, and rollback protection needs research first | Plan     |
| Order in Phase 5      | Changes of day count, then rollback, then keyboard          | Follows the owner's biggest concern                                             | Plan     |
| Password-reset gaps   | List F6 to F9 as known gaps, no fix                         | They are rare, and nothing in the app changes here                              | Plan     |
| Exclusions (§7)       | Keep all three, with a note on dark mode                    | A targeted check caught what a snapshot would have                              | Plan     |
| Other documents       | Correct four statements in `README.md` and `AGENTS.md`      | They contradict the tests that exist                                            | Plan     |

## Scope

**In scope:**

- `context/foundation/test-plan.md`, all sections
- Four statements in `README.md` and `AGENTS.md`

**Out of scope:**

- New or changed tests, app code, migrations and CI
- Fixes for the password-reset findings
- Other corrections in `README.md` and `AGENTS.md`

## Architecture / Approach

Edit in place, in three steps: strategy, cookbook, other documents. Each fact comes from the research and is looked up again before it is written. New risks and rules go at the end of their list, so that no number changes.

## Phases at a Glance

| Phase                            | What it delivers                                                 | Key risk                                                    |
| -------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------- |
| 1. Strategy and rollout          | New principle, updated risks, risk #11, Phase 5 as `not started` | A rating or wording that does not match the owner's view    |
| 2. Cookbook                      | A working example, corrected rules, missing notes and known gaps | A new statement that is itself wrong; each one is looked up |
| 3. README, AGENTS.md and release | Four corrections, all checks, the documents on `main`            | A push to `main` deploys, so the owner approves it first    |

**Prerequisites:** none. Local Supabase is not needed, because CI runs the checks that use it.
**Estimated effort:** one session, with a pause for the owner after phases 1 and 2.

## Open Risks & Assumptions

- The gaps themselves stay open until Phase 5 is done.
- The GitHub ruleset, the Cloudflare settings and outside facts about tools were not checked again. Their dates in the plan stay as they are.

## Success Criteria (Summary)

- The §6.2 example passes when copied, and fails without the correction.
- Everything the research found is in the plan or named as out of scope.
- `/10x-test-plan` can continue with Phase 5.
