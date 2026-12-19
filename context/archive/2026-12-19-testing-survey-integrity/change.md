---
change_id: testing-survey-integrity
title: Prove survey saves keep answers intact and refuse invalid submissions
status: archived
created: 2026-12-19
updated: 2026-12-19
archived_at: 2026-12-19T16:21:33Z
---

## Notes

Open a change folder for rollout Phase 3 of context/foundation/test-plan.md: "Survey integrity".
Risks covered: #3 (a survey save loses or alters earlier answers, or looks successful when nothing was stored), #6 (abuse: a person bypasses the form and stores answers that cannot produce a valid week). Test types planned: unit + integration.
Risk response intent:

- #3: prove that saved answers read back unchanged, unsupplied answers are not silently erased, and a failed save is reported as a failure.
- #6: prove that invalid direct submissions are refused and the stored answers stay unchanged.

Handed over from Phase 1 (test plan §6.6), both in POST /api/survey: during an auth outage it redirects to a plain sign-in page, and a failed save shows raw client error text. A save that passes the 5-second limit may still have been stored, so the wording must not say the answers were not saved. New user-facing wording needs approval first (context/foundation/lessons.md).
After creating the folder, follow the downstream continuation rule: suggest the next natural command (/10x-research, then /10x-plan, then /10x-implement) unless there is a blocker. Return to /10x-test-plan only for test-plan corrections or when this phase is complete.

Found during Phase 1 (2026-12-19): with the local auth container stopped, `POST /api/survey` took 60 seconds to show the outage message. `createClient()` limits database requests to 5 seconds, but sign-in checks have no limit. This affects every page and predates this change. Decision: fix it in a separate change, and record it as a known gap in test plan §6.6 (Phase 4 of this plan).
