---
change_id: testing-quality-gates-wiring
title: Block production releases on failing tests and add fast local edit feedback
status: archived
created: 2026-12-19
updated: 2026-12-19
archived_at: 2026-12-19T20:27:13Z
---

## Notes

Open a change folder for rollout Phase 4 of context/foundation/test-plan.md: "Quality-gates wiring".
Risks covered: cross-cutting; this phase enforces the protection built for #1-#6. Test types planned: gates, post-edit hook.
Risk response intent:

- #1, #3, #4, #6: a release whose tests fail does not reach production. Today the Cloudflare deploy build runs lint, type checks and the build, but not the tests, and it does not wait for GitHub CI.
- #2: a release that reaches main by merging a pull request on GitHub, or from a checkout without active git hooks, is also stopped when production lacks its migrations (handed over in §6.6). Any solution that gives a pipeline new credentials needs approval first.
- #5: a failing isolation check (rls-check) cannot be released unnoticed. It needs a local Supabase, so it may not fit in the deploy build.
- Post-edit hook: fast local feedback after edits; not a CI substitute.

To confirm in research: branch protection on main, which could not be read earlier (§4).
After creating the folder, follow the downstream continuation rule: suggest the next natural command (/10x-research, then /10x-plan, then /10x-implement) unless there is a blocker. Return to /10x-test-plan only for test-plan corrections or when this phase is complete.
