---
change_id: testing-todays-answer
title: Test that every day gets a correct, stable answer, even on failure
status: archived
created: 2026-12-18
updated: 2026-12-19
archived_at: 2026-12-19T07:49:28Z
---

## Notes

Open a change folder for rollout Phase 1 of context/foundation/test-plan.md: "Today's answer".
Risks covered: #1 (a person opens the app ready to train and gets an error, a blank day or a misleading answer because data is missing or the database fails), #4 (today's picks do not match the day's label, ignore a survey edit, change on reload, or repeat yesterday's pick). Test types planned: unit + integration.
Risk response intent:
- Risk #1: prove every failure or missing-data case shows a clear message or a valid answer, never a blank or an unhandled error.
- Risk #4: prove picks stay the same on reload, rebuild exactly when they should, match the day's label, and exclude yesterday's pick.
After creating the folder, follow the downstream continuation rule: suggest /10x-research testing-todays-answer as the next command, then /10x-plan, then /10x-implement, unless there is a blocker.
