---
date: 2026-12-19T12:20:43+0100
researcher: Claude (Opus 5.5), for emgaj
git_commit: 83730038a6fabbc4303b11b1bcff99dbc7da9465
branch: main
repository: emgaj/fitness-app
topic: "Survey integrity: are answers saved faithfully, and are invalid submissions refused? (test plan Phase 3, risks #3 and #6)"
tags: [research, codebase, survey, profiles, testing, api-survey]
status: complete
last_updated: 2026-12-19
last_updated_by: Claude (Opus 5.5)
---

# Research: Survey integrity (test plan Phase 3)

**Date**: 2026-12-19T12:20:43+0100
**Researcher**: Claude (Opus 5.5), for emgaj
**Git Commit**: 83730038a6fabbc4303b11b1bcff99dbc7da9465
**Branch**: main
**Repository**: emgaj/fitness-app

## Research Question

For rollout Phase 3 of `context/foundation/test-plan.md`:

- **#3**: which answers does a save write, how do absent values behave, and what does a failed or zero-row write return?
- **#6**: how do the server and database rules compare with the survey spec, and what can an owner write outside the form?
- **Handed over from Phase 1**: what exactly happens in `POST /api/survey` during an auth outage and after a failed save?
- What is the cheapest test for each, and what exists already?

## Summary

1. **The normal save works.** On local Supabase, a valid submission stored every submitted value unchanged, and `/survey` served the nine visible answers back.
2. **The endpoint refused all eight invalid submissions tried**, and the stored row was identical afterwards. Nothing automated checks that second half today.
3. **Five defects or gaps to handle in the plan:**
   - **A. An owner can store answers that give a broken week**, by writing to the database API directly. Nested arrays pass the CHECK constraints. The dashboard then showed a week with two sessions, or with no intense session, and no error.
   - **B. A failed load of saved answers can erase the trainer choice.** The page invites the person to submit a blank form, and that save stores "no preference".
   - **C. A failed save shows raw technical text**, for example `AbortError: This operation was aborted`.
   - **D. An auth outage looks like being signed out**, and the submitted answers are lost.
   - **E. An empty reply counts as a successful save.** The endpoint checks only for an error, not for the returned row.
4. **No new tool is needed.** Vitest with the fake `fetch` covers the endpoint's failures; `smoke` can prove read-back and unchanged answers; `rls-check` can prove the database rules.

## Detailed Findings

### 1. What a save writes (risk #3)

- The endpoint checks, in order: client, user, readable form, trainer list, validation, save (`src/pages/api/survey.ts:6-46`).
- One UPDATE writes the eight required answers, `preferred_trainers`, `survey_version: 1` and `survey_completed_at`. It includes `timezone` only when it is valid (`src/lib/services/survey.ts:107-128`).
- `age_band` is not in the update, so a save leaves it alone (`src/lib/services/survey.ts:110-124`).
- The update ends with `.select("id").single()`, so zero matched rows give `PGRST116`, not a silent success (`src/lib/services/survey.ts:125-127`). The endpoint maps that code to an existing message (`src/pages/api/survey.ts:40-41`).
- The response contains the id only. The app does not compare stored values with submitted ones; no trigger in the inspected migrations changes the answers (`set_updated_at` touches `created_at` and `updated_at` only, `supabase/migrations/20260928095800_lock_down_profiles_grants.sql`).

**How absent or unusable values behave in `parseSurveySubmission`:**

| Submitted                                          | Result                                | Source                               |
| -------------------------------------------------- | ------------------------------------- | ------------------------------------ |
| Any of the eight required answers missing or wrong | Refused; nothing written              | `src/lib/services/survey.ts:27-73`   |
| `timezone` missing or invalid                      | Stored zone is kept                   | `src/lib/services/survey.ts:120-121` |
| `preferred_trainers` missing                       | Stored choice becomes `no_preference` | `src/lib/services/survey.ts:170-181` |
| `preferred_trainers` with unknown ids only         | Same: becomes `no_preference`         | `src/lib/services/survey.ts:170-181` |
| `no_preference` together with a known trainer      | The trainer wins                      | `src/lib/services/survey.ts:173-180` |

The missing-trainers rule is the accepted contract (training-survey plan, item 4.9). A form in which the person unchecked every trainer sends the same thing as a form that never showed them, so the endpoint cannot tell the two apart. Two comments still say an invalid zone is saved as NULL, which is no longer what a save does over a stored zone (`src/lib/services/survey.ts:159-160`, `src/components/survey/SurveyForm.tsx:518`).

### 2. Gap B: a failed load can erase the trainer choice (risk #3)

`src/pages/survey.astro:16-47` loads the answers and the trainer list separately.

| What fails         | What the person sees                                              | Effect of submitting                                                 |
| ------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| Trainer list only  | Form with saved answers; saved trainers go along as hidden fields | Choice kept (`src/components/survey/SurveyForm.tsx:116-121`, `:491`) |
| Saved answers only | Blank form, "You can still submit the form."                      | Saved trainers are replaced by `no_preference` unless re-chosen      |
| Both               | Blank form, the same message                                      | Same                                                                 |

In the last two cases `initialAnswers` is `{}`, so the form does not know the saved trainers and cannot resend them. The eight required answers are safe in a different sense: they start blank (the goal is preset), and the form cannot be submitted until they are filled in.

This follows from the code; I did not reproduce it in a browser. Options for the plan:

- **Do not offer the form when the saved answers could not be loaded.** Simplest, but changes approved wording.
- **Mark the form as "saved trainers unknown"** with a hidden field, and leave `preferred_trainers` out of the update when the marker is present and no trainer was chosen. Keeps the form usable and mirrors the timezone rule. Recommended.

A related, narrower case: an error already in the URL hides the load error, because the page uses `error ??=` (`src/pages/survey.astro:7`, `:28`). After a failed save followed by a failed load, the person sees a blank form with only the save error.

### 3. Gap C: what a failed save returns (risk #3)

Results from the real client with a fake response, through `saveSurveyAnswers`:

| Failure                   | `status` | `error.code`    | Text shown today                         | Could it be stored?                    |
| ------------------------- | -------- | --------------- | ---------------------------------------- | -------------------------------------- |
| Zero rows matched         | 406      | `PGRST116`      | "Your profile could not be found, so …"  | No                                     |
| Database error (fake 500) | 500      | database's code | The database's own message               | No, if the database itself reported it |
| Network failure           | 0        | `""`            | `TypeError: fetch failed`                | Yes                                    |
| 5-second limit            | 0        | `""`            | `AbortError: This operation was aborted` | Yes                                    |

- A non-JSON reply puts its whole body in `error.message` (`node_modules/@supabase/postgrest-js/src/PostgrestBuilder.ts`, `processResponse`). With a fake 504 HTML page, the real endpoint redirected to `/survey?error=<html>gateway</html>`. A gateway error also leaves the outcome unknown.
- **Gap E:** with an empty body, a fake 404 and a fake 200 both gave no error and no data, and the real endpoint redirected to `/dashboard`. The client deliberately turns an empty 404 into a 204 (same function). The endpoint reads only `error` (`src/pages/api/survey.ts:38-45`). Such replies are unlikely from the database API itself, but the fix is small: count a save as successful only when the row's id came back.
- So the reliable split is: a `PGRST116` is known not to be stored; for everything else use one message that does not claim either outcome. Saving again is safe, because a save overwrites the same row with the same values.
- The other approved messages that say "was not saved" are accurate: they are produced before the UPDATE is sent, or for `PGRST116`.

After any refusal or failure, `/survey` shows the **stored** answers, not the submitted ones. For refusals this was accepted in the training-survey plan review (F4), because the form checks the same rules first. That reasoning explicitly does not cover database failures. Keeping the submitted answers would need a new mechanism, so treat it as out of scope unless the plan decides otherwise.

### 4. Gap D: an auth outage (handed over from Phase 1)

- The middleware works out `checkFailed`, but uses it only for `/dashboard` and `/survey`; it is a local variable, and `App.Locals` has only `supabase` and `user` (`src/middleware.ts:32-58`, `src/env.d.ts`).
- `/api/survey` is deliberately outside that list (`src/middleware.ts:6-9`). The endpoint sees `user === null` and redirects to plain `/auth/signin` (`src/pages/api/survey.ts:12-15`).
- The fix needs the middleware to pass the result on, for example as a new field in `App.Locals`. Adding `/api/survey` to `PROTECTED_ROUTES` would also work with less code, but contradicts the documented decision and would reuse the dashboard wording unchanged.
- The existing message says "Wait a moment, then open your dashboard again." (`src/lib/copy.ts:27`). It does not mention that the survey answers were not saved. Here that claim would be true, because the save was not attempted.

### 5. Server and database rules against the spec (risk #6)

| Rule (`context/foundation/survey-spec.md`, Tier 1 and 2) | Endpoint                     | Database                                            |
| -------------------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| Goal is weight loss in v1                                | Yes                          | No: `strength` and `healthy_lifestyle` are accepted |
| Known values for the five choice answers                 | Yes                          | Yes (enums)                                         |
| Exactly five different training days                     | Yes                          | Partly: nested arrays pass                          |
| Two intense days, both training days                     | Yes                          | Partly: nested arrays pass                          |
| Jumping: yes or no                                       | Yes                          | Yes, for a completed survey                         |
| Trainers exist in the catalogue                          | Yes, unknown ids are dropped | No, any distinct text                               |
| Timezone is real                                         | Yes, otherwise ignored       | Length only; reading falls back to Europe/Warsaw    |
| Completed only with all answers                          | Yes                          | Yes (`profiles_survey_completed_requires_answers`)  |

Constraints: `supabase/migrations/20260930100000_add_survey_answers_to_profiles.sql:91-135`; timezone: `supabase/migrations/20261217160000_create_day_proposals_and_profile_timezone.sql:160-163`.

**Endpoint results on the local app.** Each was refused with its validation message and left the row unchanged: four training days, a repeated day, an intense day outside the five, one intense day, goal `strength`, 90 minutes, `impact_allowed=yes`, and a missing cardio answer.

**Every day choice the endpoint accepts gives a valid week.** All 210 combinations of five training days and two intense days produced one intense and one moderate strength session, one intense and two moderate cardio sessions (tested with regular experience in week 5, so no intensity limits applied).

### 6. Gap A: what an owner can store outside the form (risk #6)

A signed-in person may UPDATE their own row through the database API with the publishable key; protection is per row, not per column. This was accepted for `survey_version` and `survey_completed_at` (`context/foundation/survey-spec.md`, Data contract item 4). It only affects that person's own data.

Tried on local Supabase as the owner:

| Direct write                                       | Stored?      | Effect                                                                                       |
| -------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------- |
| `intense_days: [["mon"],["wed"]]`                  | Yes          | Five sessions shown, **none intense**, for a person entitled to two                          |
| `training_days: [["mon","tue","wed","thu","fri"]]` | Yes          | **Two sessions** shown instead of five; no error                                             |
| An intense day outside the five                    | No (`23514`) | —                                                                                            |
| Five entries, one of them null                     | No (`23514`) | —                                                                                            |
| `goal: "strength"`                                 | Yes          | None today: the week builder does not read the goal                                          |
| Unknown trainer id                                 | Yes          | None: it matches no video                                                                    |
| Invalid timezone                                   | Yes          | Europe/Warsaw is used (`src/lib/services/todays-pick.ts:54-55`)                              |
| Completion date in 2099                            | Yes          | By the code, today's row is rebuilt on each load (`src/lib/services/todays-pick.ts:203-204`) |

Why nested arrays pass: `cardinality`, `array_is_distinct` and `<@` all look at the elements and ignore the nesting. The API then returns a nested list, and the week builder cannot find those days (`src/lib/services/coaching-week.ts:105-111`).

Saving the normal form again repaired the row. Options:

- **Add a migration** requiring one-dimensional arrays, for example `array_ndims(training_days) = 1`. It fixes the cause and fits `rls-check`. It needs `npm run db:push` by a human before release (test plan §6.4), and production must have no nested rows first. Recommended, because it is the only place that covers a direct write.
- **Check the profile when reading it** and treat a malformed one as a load error. No migration, but it leaves bad data stored.
- **Accept and document it.** The person can harm only their own plan.

The same shape applies to `preferred_trainers`; its effect is harmless, so include it only if the migration is written anyway.

### 7. Existing tests and gaps

| Check                                  | Proves                                                                                                    | Does not prove                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `scripts/smoke.mjs:154-163`            | Four training days redirect to an error; a valid survey redirects to the dashboard                        | That the answers were stored correctly, or were unchanged after the refusal |
| `scripts/rls-check.mjs:390-432`        | An owner's direct write reads back                                                                        | Anything about the endpoint: the script builds its own payload              |
| `scripts/rls-check.mjs:434-542`        | Four or six training days; one, three or foreign intense days; missing answer; mixed trainers are refused | Duplicates, nested arrays, and that the row is unchanged afterwards         |
| `src/middleware.test.ts`               | Auth failures on `/dashboard` and `/survey`                                                               | `/api/survey`                                                               |
| Vitest for `survey.ts` or the endpoint | Nothing: neither has a test file                                                                          | —                                                                           |

### 8. Cheapest tests

| What to prove                                                                                                                                                                         | Layer                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Each spec rule refuses a bad value; boundaries; duplicates; unknown trainers; timezone                                                                                                | Unit: `src/lib/services/survey.test.ts`              |
| Refusal sends no UPDATE; failures, including an empty reply, redirect with approved text; the UPDATE has the right filter and columns, and no `timezone` key when the zone is missing | Vitest: the real `POST` with `createFakeSupabase`    |
| An auth outage on `/api/survey` explains itself and sends no UPDATE                                                                                                                   | Vitest: real middleware followed by the real `POST`  |
| A saved survey reads back unchanged; a refused one leaves it unchanged; a second save replaces it                                                                                     | Integration: `smoke`, reading `GET /survey`          |
| Nested arrays are refused, and the row is unchanged                                                                                                                                   | Integration: `rls-check`, if the migration is chosen |

Practical notes for the plan:

- `smoke` needs no new access for read-back. `GET /survey` contains the stored answers as JSON in the form's `props` attribute (`initialAnswers`, HTML-escaped, in Astro's `[type, value]` format). It does not include `timezone`.
- `smoke` should first save values that differ from every default, then refuse a submission in which **another, valid** answer also differs. Otherwise a partial write would go unnoticed.
- The fake ignores filters, so assert `id=eq.<user>` on the request URL (test plan §6.2, item 4). `singleRow({ id })` is the right answer for the PATCH; `updated` (204, no body) is not, because this code asks for the row.
- The fake has no helper for the 5-second limit. Throwing an `AbortError` as the answer reproduced the same result without waiting.
- Take expected values from the survey spec, not from `SurveyForm.tsx` or from current output. The form and the server repeat the same rules, so one cannot check the other.

## Code References

- `src/pages/api/survey.ts:12-15` - signed-out redirect, also used during an outage (D)
- `src/pages/api/survey.ts:38-45` - failed-save message and success check (C, E)
- `src/lib/services/survey.ts:24-105` - validation
- `src/lib/services/survey.ts:107-128` - the UPDATE
- `src/lib/services/survey.ts:170-181` - trainer normalisation
- `src/pages/survey.astro:16-47` - loading saved answers (B)
- `src/components/survey/SurveyForm.tsx:112-121` - initial and kept trainers
- `src/middleware.ts:20-58` - sign-in check and protected routes
- `supabase/migrations/20260930100000_add_survey_answers_to_profiles.sql:76-135` - array helper and constraints (A)
- `src/lib/services/testing/fake-supabase.ts` - fake responses

## Architecture Insights

- The endpoint is the only place with the full set of rules. The database is a second layer that is deliberately looser.
- Failures are redirects with `?error=`, so tests should check the message and the requests sent, not just the redirect.
- `/api/survey` uses only `locals`, `request` and `redirect`, so it can be tested without a server.

## Historical Context (from prior changes)

- `context/archive/2026-09-28-training-survey/reviews/impl-review.md` - the zero-row save was found and fixed there with `.select("id").single()`. Still in place. Writable completion columns were accepted.
- `context/archive/2026-09-28-training-survey/reviews/plan-review.md` (F4) - losing submitted answers on a refusal was accepted.
- `context/archive/2026-12-17-curated-video-catalogue/reviews/impl-review.md` (F1) - the failed **trainer** load was fixed with hidden fields. Gap B is the other half, a failed **answers** load.
- `context/archive/2026-12-17-todays-pick/reviews/impl-review.md` (F4) - a missing timezone no longer clears the stored one. Still true, without a test.
- `context/archive/2026-12-18-testing-todays-answer/reviews/impl-review.md` (F2) - a timed-out save may have been stored. Confirmed for the client's behaviour: the result has `status: 0` and no code.

## Related Research

- `context/archive/2026-12-18-testing-todays-answer/research.md`
- `context/archive/2026-12-19-testing-release-and-data-safety/research.md`

## Open Questions

For `/10x-plan` to settle with the user:

1. **Gap A**: add the migration (recommended), check on read, or accept?
2. **Gap B**: keep the saved trainers with a marker (recommended), or block the form?
3. **New wording, needs approval before implementation** (`context/foundation/lessons.md`). Starting points only:
   - Failed save, outcome unknown: "We couldn't confirm that your survey was saved. Please save it again."
   - Auth outage on save: "We couldn't check your sign-in, so your survey was not saved. Wait a moment, then try again."
4. **`goal` in the database**: leave it open, as the enum intends for later versions (recommended), or restrict it?

**Not verified**: gap B in a browser; a real 5-second timeout against a real database; whether production holds any nested arrays.
