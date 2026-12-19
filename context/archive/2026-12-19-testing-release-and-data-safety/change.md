---
change_id: testing-release-and-data-safety
title: Catch missing migrations before release and prove personal data stays isolated
status: archived
created: 2026-12-19
updated: 2026-12-19
archived_at: 2026-12-19T10:34:52Z
---

## Notes

Open a change folder for rollout Phase 2 of context/foundation/test-plan.md: "Release and data safety".
Risks covered: #2 (new code goes live before its migration is applied, so pages or saves break for everyone), #5 (abuse: a signed-in person reads or changes another person's answers or picks). Test types planned: release check + integration.
Risk response intent:

- #2: prove that migrations missing from production are caught before the code that needs them is released.
- #5: prove that person B can neither read nor change person A's data, for every personal table and operation.
  After creating the folder, follow the downstream continuation rule: suggest the next natural command (/10x-research, then /10x-plan, then /10x-implement) unless there is a blocker. Return to /10x-test-plan only for test-plan corrections or when this phase is complete.
