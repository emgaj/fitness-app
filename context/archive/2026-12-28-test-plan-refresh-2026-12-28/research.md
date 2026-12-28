---
date: 2026-12-28T16:37:26Z
researcher: Claude (Opus 5.6)
git_commit: 9f3c21d3827c2c627f7609a0f77330a0e00c9a6c
branch: main
repository: fitness-app
topic: "Refresh context/foundation/test-plan.md: what is stale, what is missing, what still holds"
tags: [research, test-plan, risks, cookbook, day-count, rollback]
status: partial
last_updated: 2026-12-28
last_updated_by: Claude (Opus 5.6)
---

# Research: Refresh the test plan

**Date**: 2026-12-28T16:37:26Z
**Researcher**: Claude (Opus 5.6)
**Git Commit**: 9f3c21d3827c2c627f7609a0f77330a0e00c9a6c
**Branch**: main
**Repository**: fitness-app

## Research Question

"Refresh context/foundation/test-plan.md". Read as: compared with the repository at `9f3c21d`, which
statements in the test plan are stale, which risks and gaps are missing, and which still hold?

**Why partial.** `/10x-test-plan --refresh` also asks for the owner's current concerns
(`.claude/skills/10x-test-plan/SKILL.md:577`). That interview has not taken place, and a new risk rating needs it.
Everything here comes from reading. No test, build or production check was run.

`TP` below is `context/foundation/test-plan.md`.

## Summary

1. **The refresh is due.** TP:674 names the release of week reshaping (S-04) as a trigger. It shipped on 2026-12-20
   (TP:544), but TP:668 still dates the strategy review 2026-12-18. M-2 and M-3 have closed since then
   (`context/foundation/roadmap.md`, "Milestone History").
2. **The main missing risk is a rollback after people have saved new kinds of data.** Code from before `1d215f3` cannot
   plan any three-day week, and code from before `58eeb44` cannot plan every four-day week (`README.md:330`, bullet
   "answers saved since"). Risk #2 (TP:43) covers the opposite order only: new code before its migration. The
   protection found is an instruction to run a query by hand.
3. **The three M-3 changes have no note in §6.6**: `shorter-week-coaching-rules`, `four-day-week` and `three-day-week`.
   TP:568 mentions the fixtures for three and four days, and that is the only trace found.
4. **The main untested behaviour is changing the number of days with stored history.** Each day count is tested alone.
   Changes are tested in part (see "Changing the number of days").
5. **Most of the cookbook is accurate, but the §6.2 example would fail if copied**, and four rules in §6.5 and §6.8
   are stated more broadly than the code follows them.
6. **Risk #9 promises keyboard use, and no test for it was found.**
7. **The tools in §4 do not need replacing.** The five tool versions listed there match the installed packages. The
   counts and the endpoint list are out of date.

## Detailed Findings

### A. Strategy sections (§1–§5, §8)

| TP line | Says                                                                     | Repository at `9f3c21d`                                                                                                                                      |
| ------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 30      | 10 commits in 30 days in `src/` and `supabase/migrations/`               | 35 non-merge commits touch `src/lib/services/` alone in the 30 days to 2026-12-28; `src/pages/api/` 15, `src/components/today/` 13, `supabase/migrations/` 9 |
| 42–45   | Hot spots of 3 or 4 commits                                              | Same counts as above; `src/components/survey/` 8                                                                                                             |
| 46      | "upcoming slices" S-03 to S-06                                           | All shipped; `rls-check` covers their tables (`scripts/rls-check.mjs`, `tables`)                                                                             |
| 48      | The link's script was checked only by hand; S-10 "will change" the pages | `tests/e2e/password-reset.spec.ts` opens the real link, and S-10 is archived. As a history of why the risk exists, the lockout still holds                   |
| 85–88   | Fourteen test files: five in services, two in `src/pages/api/`           | 21: nine in `src/lib/services/`, four in `scripts/`, five under `src/pages/api/`, and the same three others                                                  |
| 97      | Endpoint tests for survey, session confirmation, own workout, auth       | Also `POST /api/day-path` (`src/pages/api/_day-path.test.ts`)                                                                                                |
| 101     | Playwright for risks #3, #4 and #7                                       | Also #8, #9 and #10 (headers of `dashboard-phone`, `dashboard-calendar` and `account-phone.spec.ts`)                                                         |
| 668–670 | Reviewed and verified 2026-12-18 and 2026-12-20                          | Needs today's date for whatever the refresh confirms                                                                                                         |

**Still correct:** Vitest 5.1.2, Supabase CLI 2.117.0, Stryker 10.2.0, Playwright 1.66.1 and
`eslint-plugin-jsx-a11y` 6.10.2 match `node_modules`. The gates in §5 match `package.json` (`release-build`),
`.github/workflows/ci.yml` and `.husky/`. The GitHub ruleset and the Cloudflare build command were not checked.

The `checked:` dates in TP:107–110 are under three months old, so that trigger has not fired. The two outside facts in
TP:108 (Astro's Container API, Cloudflare's Vitest plugin) were not checked again.

### B. Coverage of each risk

"Tested" means an assertion exists in the code. No test was run.

| #   | Main tests                                                                            | Part with no test found                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `get-today.test.ts`, `middleware.test.ts`, `supabase.test.ts`, `auth-timeout.test.ts` | That the error messages appear on the page. `smoke` only checks that the load error is absent (`scripts/smoke.mjs:422`). Already noted at TP:420            |
| 2   | `assert-migrations.test.mjs`, `migration-state.test.mjs`, the record check in CI      | Older code with newer data (rollback); a migration applied over existing rows                                                                               |
| 3   | `survey.test.ts`, `_survey.test.ts`, `smoke` read-back, `main-path.spec.ts`           | Reopening and editing a saved survey in a browser                                                                                                           |
| 4   | `todays-pick.test.ts`, `get-today.test.ts`, `coaching-week.test.ts`, `smoke`          | The changes of day count listed in C                                                                                                                        |
| 5   | `rls-check`, four personal tables, both directions, with owner read-back              | None found against the guidance at TP:61. Known limits: TP:445–454                                                                                          |
| 6   | `survey.test.ts`, `_survey.test.ts`, `rls-check`, `smoke`                             | Three training days with two intense days through the endpoint; the parser and the database are tested                                                      |
| 7   | `_password-reset.test.ts`, `password-reset.spec.ts`, `smoke`                          | A valid `token_hash` link from start to finish                                                                                                              |
| 8   | `dashboard-phone.spec.ts`                                                             | At phone width: a rest day with paths, advised rest, a logged day, the question about the previous session, the load error                                  |
| 9   | `session-confirmation.test.ts`, `smoke` day links, `dashboard-calendar.spec.ts`       | Keyboard use. In the browser only yesterday is clicked, so last week's group is used only on Mondays; `smoke` opens every day that can be logged, over HTTP |
| 10  | `account-phone.spec.ts`: layout, and one dark-mode test                               | None for sign-in and the survey, the two pages the risk names. The dark-mode check is not in the risk's text (see D)                                        |

Keyboard: a search for `keyboard`, `.press(` and `toBeFocused` in `tests/e2e/` found nothing. Outside the risk map,
no test opens the sign-up page (`smoke` and the walks post to the API). Day paths, the question about the previous
session, removing a workout and sign-out have HTTP or unit tests, but no browser walk.

### C. Changing the number of days (M-3)

- **By design:** new days apply at once, and sessions already done count. The week of the change can hold more than
  three sessions, or reach seven when days are also swapped late
  (`context/archive/2026-12-28-three-day-week/plan.md:30`, `context/archive/2026-12-23-four-day-week/plan.md:29`).
- **By reading, stored rows stay valid:** the comment in `20261228110810_allow_three_training_days.sql` says that every
  row that satisfied the old rules satisfies the new ones.
- **Tested:** the pure plan for 5→4, 4→5, 5→3 and 3→5 (`coaching-week.test.ts:411-452`); `getToday` for 5→4 when the
  dropped day was already answered (`get-today.test.ts:1052`); 5→4→3 on one account with a real database, checking
  which days rest (`scripts/smoke.mjs:549-557`, `952-985`).
- **No test found:**
  1. A dropped day that was opened but never answered. The app still asks about it (`askableDate`,
     `session-confirmation.ts:67-79`) and counts it as done until it is answered (`recorded-sessions.ts:64-70`). This is
     already accepted: the question at TP:576, and counting as done in rule P8, `coaching-week-spec.md:263`. Only the test is missing.
  2. A moved session whose source day is then dropped. `get-today.test.ts:1111` edits the survey without that change.
  3. Past days that were never opened, which are filled in from the new plan (`todays-pick.ts:330`).
  4. A saved five-day survey reopened in a browser and reduced. The walks change the count only in an unsaved form.

### D. Lessons from the archive that the plan does not record

**Real faults, fixed, with no mention in TP**

- **Dark mode reached production** (S-10 review F1): removing one CSS line made controls follow the device's dark
  setting. `account-phone.spec.ts` now guards it.
- **Password reset** (review F1, F2): an unchecked token could sign someone into the sender's account, and a refused
  link could sign the person out.
- **The calendar walk failed on Mondays** and blocked releases (password-reset review F3).

**Open, and not in TP**

- `formData()` is not caught in the five auth endpoints that read a form, so a body that is not a form causes a 500:
  `reset-link.ts:17`, `forgot-password.ts:13`, `new-password.ts:16`, `signin.ts:6`, `signup.ts:4`. The four other form
  endpoints catch it. Skipped on 2026-12-22 (password-reset review F6). No form in the app sends such a request.
- A good reset link is called invalid after a reload or without JavaScript (F7). The review's proposed fix was to list
  this in §6.6; it is not there.
- "Password changed" can be opened without a change (F8), and Continue does not name the account (F9).
- Logging an earlier day can replace today's session even if it was already done. A hint on the form is the only
  protection (`2026-12-19-week-reshaping/reviews/impl-review.md`, F2).
- A typed `?day=` while the calendar cannot load is handled in `TodayPlan.astro:24`, and its review says "Not covered by
  an automated test" (clickable-week-calendar F2).
- Three four-day choices can end with one strength session, accepted in `coaching-week-spec.md:475-483`.
- Saving a four-day week in production was never checked (`2026-12-23-four-day-week/plan.md:380`). For three days it was
  left out on purpose (`2026-12-28-three-day-week/plan.md:34`).

**Patterns seen in two or more changes** (the grouping is this research's inference)

1. **Checks that could not fail or proved too little.** Found in the reviews of session confirmation (F1), the dashboard
   redesign (F1), S-10 (F3), the shorter-week rules (F2, F3) and the three-day week (F1, F2). "See it fail" is already a step in §6.1,
   §6.3, §6.5, §6.7 and §6.8, so the refresh could move it up into the §1 principles.
2. **Tests that depend on the day or the hour:** the calendar walk on Mondays, and `smoke` from 10:00 UTC (fixed in
   `dd1ec98`). The cookbook has no general rule for this.
3. **Later edits that change what stored data means:** both rollback cases, and past days filled in from new answers.

### E. Cookbook (§6)

**Wrong or too broad**

| TP line | Problem                                                                                                                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 171–180 | The example answers three reads. `getToday` also reads `session_confirmations` and `own_workouts` (`todays-pick.ts:464-469`), and the fake records a request without an answer as unexpected (`fake-supabase.ts:88-90`). So `expect(unexpected).toEqual([])` would fail. Add both as `[rows([])]` |
| 366–367 | "No key" for a missing optional answer holds for `timezone`. Missing trainers are stored as no preference, unless the form says that it could not load the saved ones (`survey.ts:129-131`, `193-196`)                                                                                            |
| 374–376 | `.select("id").single()` is the survey's form. An own workout compares the columns it saved, and a delete accepts an empty list but not a missing one (`own-workout.ts:50-78`)                                                                                                                    |
| 635     | "One test per file": `account-phone.spec.ts` has two                                                                                                                                                                                                                                              |
| 644–645 | "Never by … position" and "the redesign changes": the redesign is done, and the phone walks measure positions on purpose, though they find elements by role and text                                                                                                                              |
| 288–290 | Only missing hooks are silent. With hooks but no link or login, the push is blocked (`assert-migrations.mjs:80-85`, `114-130`)                                                                                                                                                                    |
| 246–255 | `with check (true)` now also removes the date window (`20261219204500_…sql:138-143`), so more checks than the one named should fail (inferred)                                                                                                                                                    |
| 261–262 | Deletes have the same date window, and only for rows that are not planned (`20261220112818_…sql:52-59`)                                                                                                                                                                                           |
| 541–542 | "`smoke` does not check … a rest day": it now reads which days rest (`smoke.mjs:549-557`)                                                                                                                                                                                                         |
| 464     | "All 210 choices" was true for five days. `survey.test.ts:199-201` now covers 105, 210 and 210                                                                                                                                                                                                    |

**Missing**

- A table whose owner may delete rows. `own_workouts` is a simpler reference than `day_proposals`, which now has
  conditional deletes.
- Dates in endpoint tests: fake only the clock (`_own-workout.test.ts:83`) and cover 23:30 UTC (`:159`).
- `scripts/rls-catalog.sql` compares policies and grants between local and hosted Supabase. Its list of tables is typed
  in, and a search found it named only in archived plans.
- Two messages in the "If the release is blocked" table: files that share a version number
  (`assert-migrations.mjs:140-146`), and a missing or unusable record file.
- The `newDevice` fixture and the per-element width checks for phone walks.

§6.1 and §6.7 had no wrong statement, apart from `local-date.ts`, which is tested through `todays-pick.test.ts` instead
of its own file.

### F. Other documents that disagree

- `README.md:359` says that `smoke` mainly guards the starter and tells the reader to add proper tests.
- `README.md:363` leaves out the calendar and phone walks. The description of the `smoke` job under "CI" leaves out
  `rls-check`, `catalogue-check` and the generated-types check.
- `AGENTS.md` calls `catalogue-check` dependency-free, but it imports `@supabase/supabase-js`
  (`scripts/catalogue-check.mjs:7`).

## Code References

- `src/lib/services/todays-pick.ts:464-469` - the reads the §6.2 example must answer
- `src/lib/services/session-confirmation.ts:67-79` - which past day is asked about
- `src/lib/services/recorded-sessions.ts:64-70` - an unanswered day counts as done
- `scripts/smoke.mjs:549-557` - checks which days rest after a change of day count
- `tests/e2e/account-phone.spec.ts` - layout and dark mode at phone width

## Architecture Insights

- A migration that only widens a rule is safe going forward but not going back: once new values are stored, older code
  can fail on them. The plan and its gates look only forward.
- The test layers have held: the later features extended existing tools, apart from the two added on purpose (Stryker
  and Playwright).

## Historical Context (from prior changes)

- `context/archive/2026-12-28-three-day-week/plan.md:313-314` - rollback is unsafe once someone has saved three days
- `context/archive/2026-12-23-four-day-week/reviews/impl-review.md` (F1) - the same for 21 of the 210 four-day choices
- `context/archive/2026-12-20-password-reset/reviews/impl-review.md` (F6–F9) - findings skipped on 2026-12-22
- `context/archive/2026-12-20-mutation-testing-baseline/research.md` - 14 unprotected behaviours, since tested; there is
  no §6.6 note for this change

## Related Research

- `context/archive/2026-12-18-testing-todays-answer/`, `2026-12-19-testing-release-and-data-safety/`,
  `2026-12-19-testing-survey-integrity/`, `2026-12-19-testing-quality-gates-wiring/` - the four finished phases

## Open Questions

For the owner, before or during `/10x-plan`:

1. **Your concerns now.** What would hurt most if it broke, and has anything surprised you since 2026-12-18?
2. **May §1 and §2 be rewritten?** The refresh rules forbid it without your explicit direction (`SKILL.md:580`). Adding
   the rollback risk and refreshing the evidence for risks #1 to #7 needs that.
3. **Documents only, or tests too?** Tests could be a new row in §3, with its own change. Candidates by value:
   rollback protection, changes of day count, keyboard use of the calendar.
4. **Should the skipped password-reset findings (F6–F9) be fixed, or listed as known gaps?** Fixing F7 needs approved
   wording.
5. **Do the exclusions in §7 still hold?** The dark-mode fault was visual, reached production and is now checked by a
   targeted test instead of a snapshot. That supports keeping the exclusion, with a note.

Not inspected: hosted Supabase, Cloudflare and GitHub settings, CI history, mutation reports, and most of the ten older
archived plans beyond keyword searches (their reviews were read).
