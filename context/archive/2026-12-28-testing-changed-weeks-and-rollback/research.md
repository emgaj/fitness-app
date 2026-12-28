---
date: 2026-12-28T19:19:38+01:00
researcher: Claude Opus 5.6
git_commit: d43de4ce35c9bcec690e801899d5189b4a6dbf93
branch: claude/jolly-tereshkova-93421e
repository: fitness-app
topic: "Test plan Phase 5: changed weeks, rollback and the calendar by keyboard"
tags: [research, testing, coaching-week, rollback, keyboard, survey]
status: complete
last_updated: 2026-12-28
last_updated_by: Claude Opus 5.6
---

# Research: Changed weeks, rollback and the calendar by keyboard

**Date**: 2026-12-28T19:19:38+01:00
**Researcher**: Claude Opus 5.6, with three read-only agents
**Git Commit**: d43de4ce35c9bcec690e801899d5189b4a6dbf93
**Branch**: claude/jolly-tereshkova-93421e
**Repository**: fitness-app

## Research Question

Ground Phase 5 of `context/foundation/test-plan.md` (risks #4, #9 and #11): the real failure paths, the tests that come
close, the cheapest useful layer, and whether the rollback query becomes a check or stays an instruction.

## Summary

- **Changed weeks (#4).** In the three cases inspected, the app follows the spec or a decision the owner accepted. No app
  bug was found. The tests are missing: three small faults (A1, B1, C3 below) each passed all 1,138 tests in
  `src/lib/services`. The cheapest layer for all three is `getToday` with the fake client.
- **The reduced survey (#4, #3)** needs a browser walk. No test edits a survey that starts from saved answers.
- **Rollback (#11).** The README query finds every stored value that was found to crash an older version. Its weak points
  are its place, after the rollback command, and that nothing says how to find the commit behind a Cloudflare version.
  Recommendation: keep an instruction and improve it. The owner decides.
- **Keyboard (#9)** needs a browser walk. The markup is sound, but no test would notice a day link that Tab skips.

## Detailed Findings

`getToday` is in `src/lib/services/todays-pick.ts`; its tests are in `src/lib/services/get-today.test.ts`.
A survey save updates only `profiles` (`src/lib/services/survey.ts:115-136`). Stored days are not touched, and the week is
derived again on the next open. The spec says that new answers apply at once and that recorded sessions still count, also
those on a dropped day (`context/foundation/coaching-week-spec.md:61-63`). None of the 66 fixtures changes the survey.

In every example: `activity_last_month = 5_plus`, both experiences `regular_6m_plus`, so the intense budget is 2 and no type is
capped (G1, G2). 14 December 2026 is a Monday.

### A. A dropped day that was opened but not answered

- It is asked about when it is the latest stored day before today, within six days, and has no own workout. The survey is
  not consulted (`src/lib/services/session-confirmation.ts`, `askableDate`).
- Until it is answered it counts as done (`src/lib/services/recorded-sessions.ts:68-69`), as P8 requires
  (`coaching-week-spec.md:263`).
- **Example.** Monday to Friday with Monday and Tuesday intense. Monday `S-I` answered yes, Tuesday `C-I` opened. On Tuesday
  evening the person saves Monday, Wednesday, Friday with Wednesday intense. The template is `S-M`, `C-I`, `S-M` (WE-6).

  | On Wednesday, Tuesday is | Wednesday's session | Rule                                                                      |
  | ------------------------ | ------------------- | ------------------------------------------------------------------------- |
  | not answered             | `C-M`               | P8, then M10: a `C-I` yesterday (H2), and both intense sessions used (H3) |
  | answered yes             | `C-M`               | the same: "a yes never changes the plan" (P8)                             |
  | answered no              | `C-I`               | P10; one intense session left                                             |

- **Closest test**: `get-today.test.ts:1052`. The dropped day there is already answered, and its Thursday is the same with
  or without that day's session.
- **Fault A1 (passes today)**: give `recordedHistory` only the planned proposals on current training days.

### B. A moved session whose source day is dropped

- The moved session still counts, as an off-plan deviation (`src/lib/services/coaching-week.ts`, `weekPlan`). The dropped
  source day has no base slot, so it is rest either way.
- **Example.** Monday, Tuesday, Thursday, Friday, Saturday with Monday and Tuesday intense. Monday `S-I` and Tuesday `C-I`
  answered yes. On Wednesday, Thursday's `S-M` is moved to Wednesday; then Thursday is dropped. The four-day template is
  Monday `S-I`, Tuesday `C-I`, Friday `S-M`, Saturday `C-M` (T2, T3, T8).
  - On Friday the session is `C-M`: the week already has two strength sessions (M4). Thursday is rest.
  - After a "no" to the moved session, Friday is `S-M`. Thursday stays rest, because it is no longer a training day.
- **Closest tests**: `coaching-week.test.ts:726` and `get-today.test.ts:1180` (the landing day becomes a training day). No
  test drops the source day.
- **Fault B1 (passes today)**: ignore moved sessions whose source day has no base slot. Friday becomes a third strength
  session.

### C. A past day of this week that was never opened

- The new survey's plan decides, recomputed from the recorded history. The mark is `No session` from the local date of the
  latest save, and none before it (`session-confirmation.ts`, `pastDay`).
- The coaching spec is silent on marks. The rules are the table in
  `context/archive/2026-12-19-session-confirmation/plan.md:64-77`, with the day's answer instead of the template since
  `context/archive/2026-12-19-week-reshaping/plan.md:64-75`. The first plan also accepts that a survey save removes earlier
  marks, because the app no longer knows what was planned then.
- **Example.** Monday to Friday with Monday and Tuesday intense. Monday was never opened; Tuesday `C-I` answered yes. On
  Tuesday the person saves Monday, Wednesday, Friday with Wednesday intense. On Thursday, with Wednesday never opened:

  | Day       | Session | Mark         | Why                                                                                                           |
  | --------- | ------- | ------------ | ------------------------------------------------------------------------------------------------------------- |
  | Monday    | `S-M`   | none         | the new plan; before the save                                                                                 |
  | Tuesday   | `C-I`   | `Done`       | stored and answered, though dropped                                                                           |
  | Wednesday | `S-L`   | `No session` | the new plan has `C-I`; no strength is recorded and only Friday is left, so M6 makes it strength and M7 light |

  Corrected during implementation: the first version said `C-M` and had missed M6. The test failed, and the spec agreed with the
  app.

- **Closest tests**: `session-confirmation.test.ts:164-178` (a hand-made plan), `get-today.test.ts:462` and `:597` (the
  days do not change). `smoke` checks only which days rest.
- **Fault C3 (passes today)**: fill in past days from a plan that ignores sessions on dropped days.

### D. A saved five-day survey reopened and reduced

- The form starts from the saved answers (`src/components/survey/SurveyForm.tsx:118-119`). Unticking a training day also
  removes its intense tick (`:233`). A dropped day has no intense checkbox, so it cannot be sent. The server and the
  database refuse a stale value anyway, so the harm would be a person who cannot save.
- Expected: three to five training days; two intense days for five and four, one for three (`prd.md` FR-003,
  `survey-spec.md:74`). Two intense days kept at three stay ticked, a note asks to uncheck one, and the save is refused
  (`context/archive/2026-12-28-three-day-week/plan.md:29,69,182`).
- **Proven already**: dropping an intense day and going from four to three in a form that was never saved
  (`main-path.spec.ts`, `account-phone.spec.ts`); all server rules; five to four to three over HTTP (`smoke`).
- **Not proven**: an edit that starts from saved answers, and that untouched saved answers survive it.
- **Layer**: a walk. The project has no DOM test environment, and the fault would sit between saved answers, React state and
  the submitted form.
- **Fault D1 (not run yet)**: in `:233`, also keep the intense days of `initialAnswers`.
- **Checked with a throwaway walk**: a tick removed before React is ready is not removed. The tick stays visible and the
  five days are saved again. This is the known gap in `test-plan.md` §6.6, "Browser walks", and the person can see it.

### E. Rollback

The planner of older commits was bundled and run on every legal choice of days.

| Code                              | 3 days (105) | 4 days (210) | 5 days (210) |
| --------------------------------- | ------------ | ------------ | ------------ |
| `97def06`, last without four days | all fail     | 21 fail      | none fail    |
| `58eeb44`, first with four days   | all fail     | none fail    | none fail    |

- `README.md:330` is accurate. The person sees "We couldn't load today's plan. Refresh the page to try again." Refreshing
  does not help. Nothing stored is lost, and rolling forward brings the dashboard back.
- A quieter fault: `97def06` lacks rule U8, so a four-day person can be offered an extra session in a full week. Any four-day
  profile is therefore a reason not to go back past `58eeb44`.
  (Corrected while building: the first code with four days is `4e474e1`, which the README names. `58eeb44` only records its
  migration.)
- Code before `fa9ade3` ignores moved and extra sessions, so it can offer the same session twice.
- Nothing runs before `wrangler rollback`, and the Cloudflare dashboard can roll back without any local script.
- GitHub's check run "Workers Builds: home-fit" on a released commit names its Cloudflare version id. The README does not say so.
- `supabase db query --linked` could probably run the query with the login that `migration-check` uses. It was not tried
  against production.

| Option                                           | Protects against                     | Cost                                                    | Fails when                                                                     |
| ------------------------------------------------ | ------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| A. Leave as is                                   | a careful reader going back too far  | none                                                    | the command, 17 lines above the warning, is run first                          |
| **B. Better instruction** (recommended)          | the same, and misjudging the version | a README edit                                           | the README is not read                                                         |
| C. `rollback-check <commit>`                     | misreading the numbers               | a script and tests; reads personal tables in production | it is forgotten, the clone is not linked, or its list of limits is out of date |
| D. `rollback <version-id>`: check, then Wrangler | forgetting, if people use it         | C, a GitHub lookup and an override                      | the dashboard is used, or the lookup fails during an incident                  |

B, because rollbacks are rare, the harm is visible and reversible, and an incident is a bad time to depend on a linked
clone. Move to D if rollbacks become routine or another person does them.

### F. The calendar by keyboard

- Every shown day is a real link (`src/components/today/DayLink.astro:43`), future days included. The order is the header,
  today's content, a question about the previous session, last week's days, this week, then the form.
- The link's target, `<h3 id="log-day" tabindex="-1">` (`src/components/today/OwnWorkout.astro:82-85`), takes the focus, so the
  next Tab is the first choice of the form. A saved workout leads back to `/dashboard`.
- Chromium was tried on a copy of the structure: Tab reaches links, Enter follows them, and Space and the arrow keys tick the
  radio buttons.
- **Caught today**: a link without an address, a hidden radio button. **Not caught**: `tabindex="-1"` on a day link, a
  script that swallows a key, a heading that no longer takes the focus.
- **Layer**: a walk that uses only `page.keyboard`. `click`, `check`, `fill`, `focus` and `locator.press` skip the tabbing.
- **Fault F1 (not run yet)**: `tabindex="-1"` on the link in `DayLink.astro`.

## Architecture Insights

- The week is derived on every open from the current survey, stored days, answers and own workouts. A change in the number of
  days has no code of its own, so faults hide in the combinations.
- A stable reload proves little here: the stored row is kept when it matches the derived answer, right or wrong.

## Historical Context (from prior changes)

- `context/archive/2026-12-23-four-day-week/reviews/` (F1) and `context/archive/2026-12-28-three-day-week/plan.md`, "Migration
  Notes": the rollback risk. Supported by the runs in E.
- `context/archive/2026-12-21-clickable-week-calendar/plan.md:193,296,302`: the keyboard was checked by hand.

## Related Research

- `context/archive/2026-12-28-test-plan-refresh-2026-12-28/research.md`

## Open Questions

For the owner:

1. Rollback: option B, or a check (C or D)?
2. A dropped, unanswered day stops counting as soon as a newer day is opened, so a later day can change although the person
   did nothing. Example: Monday `S-M` and Tuesday `C-M` done, Wednesday `S-I` opened, not answered and dropped, new days
   Monday, Tuesday, Thursday, Friday. Friday changes from `C-M` to `S-L` once Thursday is opened. This follows P8 as written: the
   day is then missed. Leave it and note it, or change the rule in a change of its own?

Recorded, no decision needed now:

- P6 says that the day a move landed on "stays unplanned", but it gets a planned answer when it becomes a training day
  (`coaching-week.test.ts:726`). No visible effect was found.
- P6 says that after a "no" the source day "is planned again". A dropped source day stays rest, which fits the definition
  of a planned day.
- Not checked: Safari, Firefox and screen readers; whether production has any three- or four-day week.
