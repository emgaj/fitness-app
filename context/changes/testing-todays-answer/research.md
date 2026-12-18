---
date: 2026-12-18T21:42:07+01:00
researcher: emgaj
git_commit: ad1de3255669e97cde6d8dce8d9c89bbca7a03be
branch: main
repository: emgaj/fitness-app
topic: "Ground rollout Phase 1 (Today's answer): risks #1 and #4"
tags: [research, testing, todays-pick, dashboard, middleware, smoke]
status: complete
last_updated: 2026-12-18
last_updated_by: emgaj
---

# Research: Today's answer (test-plan Phase 1, risks #1 and #4)

**Date**: 2026-12-18T21:42:07+01:00
**Researcher**: emgaj
**Git Commit**: ad1de3255669e97cde6d8dce8d9c89bbca7a03be
**Branch**: main
**Repository**: emgaj/fitness-app

## Research Question

For risks #1 (error, blank day or misleading answer when data is missing or the database fails) and #4 (wrong, unstable or repeated picks): where does each failure really live, is the §2 response guidance right, what is already tested, and what is the cheapest useful test? Include the tests deferred as F7 in the archived todays-pick review.

## Summary

- **Both risks are real, and no blocker was found.** The logic is mostly sound today; the gap is proof. None of the branches in `getToday` has an automated test except through one smoke path.
- **Risk #1 is well handled after sign-in and weak before it.** All nine database failures and empty reads I injected returned `{ kind: "error" }`, which the dashboard turns into the approved message. If Supabase **Auth** fails, though, a signed-in person is redirected to a plain sign-in page with no explanation.
- **Slow failure is part of risk #1.** With the installed client, an unreachable database took about 7 s to produce the error message, and an unreachable auth service with an expired token took about 25 s. The PRD target for a proposal is 2 s.
- **"No data means rest day" does not happen in the inspected code.** `rest_day` is returned only from a complete profile whose template has no slot today.
- **Risk #4's keep/rebuild decision is F7, still untested.** It now has five inputs, not the two that existed when F7 was written: missing row, survey edit, type mismatch, intensity mismatch, retired or missing video.
- **Two narrow race gaps were found**: one can show one slot's label over another slot's videos for a single load; the other can ignore a survey edit for the rest of the day.
- **Cheapest useful layers**: a pure helper for the decision (unit), `getToday` run through the real Supabase client with a fake `fetch` (unit speed, real error handling), and small additions to `smoke`.

## Evidence used

- Code read at the commit above. `src/`, `scripts/` and `supabase/` had no uncommitted changes.
- `npm test`: 246 passed, 2 files.
- **Probe**: a throwaway script outside the repo ran the real `getToday` with the real `@supabase/supabase-js` 2.116.0 client and a fake `fetch`, and `createServerClient` from `@supabase/ssr` 0.12.7 with a fake session. It ran in Node, not workerd, with no real database. Results marked "probe" come from it.

## Detailed Findings

### Risk #1: how each failure reaches the page

`getToday` catches exceptions ([todays-pick.ts:230-236](../../../src/lib/services/todays-pick.ts)):

```ts
try {
  return await loadToday(supabase, userId, now);
} catch {
  return { kind: "error" };
}
```

The dashboard renders that kind as the approved copy ([dashboard.astro:37-41](../../../src/pages/dashboard.astro)): `We couldn't load today's plan. Refresh the page to try again.`

| Case                                    | Result                                                         | Where                                        | Evidence     |
| --------------------------------------- | -------------------------------------------------------------- | -------------------------------------------- | ------------ |
| Profile read fails (500)                | `error`                                                        | `todays-pick.ts:246`                         | probe        |
| Profile row missing                     | `error`                                                        | `.single()`, `todays-pick.ts:245-246`        | probe        |
| Column missing (unmigrated schema, 400) | `error`                                                        | `todays-pick.ts:246`                         | probe        |
| Videos read fails                       | `error`                                                        | `todays-pick.ts:278`                         | probe        |
| History read fails                      | `error`                                                        | `todays-pick.ts:278`                         | probe        |
| Saving today's row fails                | `error`                                                        | `todays-pick.ts:343`                         | probe        |
| Catalogue empty                         | `error`                                                        | `todays-pick.ts:315`                         | probe        |
| Profile read: network failure           | `error` after about 7.1 s                                      | client retries, then `:246`                  | probe        |
| Read-back fails                         | `error`                                                        | `todays-pick.ts:351`                         | code only    |
| Survey not finished                     | `survey_incomplete`                                            | `todays-pick.ts:249`                         | probe        |
| Rest day while the catalogue is down    | valid `rest_day`                                               | returns at `:259`, before the catalogue read | probe        |
| Supabase not configured                 | redirect to sign-in, with the layout's "not configured" banner | `middleware.ts:27-36`, `Layout.astro:22-35`  | code only    |
| Auth service fails                      | redirect to sign-in, **no explanation**                        | `middleware.ts:22-36`                        | probe + code |

#### Finding 1: an auth outage looks like being signed out

[middleware.ts:22-26](../../../src/middleware.ts) reads only `data.user` and drops the error:

```ts
const {
  data: { user },
} = await supabase.auth.getUser();
context.locals.user = user ?? null;
```

For a 500, a 503 and a network failure, the probe returned `user: null` with `AuthRetryableFetchError`. Lines 31-36 then redirect `/dashboard` to `/auth/signin` with no `?error=`. The session cookie was not changed in the probe, so the person is back in once auth recovers, but the page wrongly suggests they were signed out.

This is the clearest "misleading answer" found. Fixing it needs a product decision and **approved wording** (`lessons.md`, "Never ship user-facing copy without confirmation").

#### Finding 2: failures are slow

The database client retries GET requests up to three times, after 1 s, 2 s and 4 s, when the fetch rejects or the status is 503 or 520 (`node_modules/@supabase/postgrest-js/src/fetchWithRetry.ts`). Nothing in `src/lib/supabase.ts` changes that or sets a timeout.

- Profile read returning 503: 7.0 s to `error` (probe).
- Auth unreachable with an expired access token: 25.4 s and 8 fetches (probe).
- A plain 500 is not retried and failed at once (probe).

Until then the person waits on a page that has not loaded. The 2-second target is in the PRD's non-functional requirements. Whether it covers failures is a product decision.

#### Finding 3: one dashboard branch cannot be reached through the app

[dashboard.astro:10](../../../src/pages/dashboard.astro) returns `error` when there is no client or user. The middleware sends both cases to sign-in first, because `/dashboard` is protected. It is a harmless fallback; do not spend a test on it.

#### Finding 4: "Refresh the page" does not fix every error

A missing profile row or an empty slot in the catalogue will not heal on refresh. Both are unlikely: signup creates the profile (asserted by `rls-check`), and `catalogue-check` requires at least three suitable videos per slot. `getToday` also logs nothing when it returns `error`. Error tracking is deliberately parked in the roadmap, so this is an observation only.

### Risk #4: how picks are created, kept and rebuilt

The decision is an inline expression ([todays-pick.ts:289-296](../../../src/lib/services/todays-pick.ts)):

```ts
const stale =
  todayRow !== undefined &&
  (Date.parse(profile.survey_completed_at) > Date.parse(todayRow.generated_at) ||
    todayRow.type !== type ||
    todayRow.intensity !== intensity ||
    [todayRow.pick_video_id, todayRow.alt_1_video_id, todayRow.alt_2_video_id].some(
      (id) => id !== null && byId.get(id)?.is_active !== true,
    ));
```

| State of today's row                               | Expected | Rule it comes from                        |
| -------------------------------------------------- | -------- | ----------------------------------------- |
| No row                                             | create   | Q1                                        |
| Survey saved after the row was generated           | rebuild  | Q10                                       |
| Survey saved at or before that time                | keep     | Q10 ("later than")                        |
| Stored type or intensity differs from today's slot | rebuild  | review F1                                 |
| Any stored video retired or missing                | rebuild  | review F6                                 |
| Alternatives empty (`null`), everything else fresh | keep     | Q6 allows fewer than three                |
| New video added, survey unchanged                  | keep     | PRD guardrail: the plan survives a reload |

- **Label and videos**: the label comes from the freshly computed slot and the videos from the stored row (`:355-366`). The F1 check keeps them together on a normal load.
- **Yesterday's pick**: `proposalHistory` excludes it by calendar date (`:95-97`) and `rankVideos` filters it out (`:146`). Both are unit-tested. That `getToday` connects them correctly is not.
- **Local day**: `localDate` uses the stored zone or Europe/Warsaw (`:48-58`). Midnight in two zones is tested.
- **Same inputs, same order**: ranking uses no randomness and no clock, and ends with a tie-break on video id (`:165`).

#### Finding 5: a race can show the wrong label for one load

After a write, the read-back selects only the three video ids (`:345-350`), not the type or intensity. If another tab stored a row for a different slot in between, this request shows its own label over the other tab's videos. The probe reproduced it: label `S-M` with pick `cardio-a`. It needs two loads around a survey edit, and the next load repairs it through the F1 check.

#### Finding 6: a survey edit can be missed for the day (inference, not reproduced)

`survey_completed_at` is stamped before the save is committed (`survey.ts:123`), and `generated_at` is stamped when the dashboard starts loading (`dashboard.astro:10`). If a dashboard load starts between those moments, it reads the old answers but writes a later `generated_at`. The row then looks fresh, so the edit is ignored until the next day unless the slot changed or a video was retired. The window is one save's latency. Record it, but do not build a timing test for it.

### Existing tests

| Test                    | Proves                                                         | Does not prove                              |
| ----------------------- | -------------------------------------------------------------- | ------------------------------------------- |
| `todays-pick.test.ts`   | ranking, history, local date, timezone parsing                 | create/keep/rebuild; anything in `getToday` |
| `coaching-week.test.ts` | the template against the spec fixtures and all 210 day choices | the link from slot to videos                |
| `smoke.mjs`             | the page renders after the survey; a reload is stable          | see the gaps below                          |
| `rls-check.mjs`         | `day_proposals` isolation and constraints                      | pick logic                                  |
| `catalogue-check.mjs`   | at least three suitable videos per slot                        | pick logic                                  |

Gaps in `smoke`:

1. **On weekends it does not test picks.** The survey picks Monday to Friday (`smoke.mjs:102-106`), so a Saturday or Sunday run (Warsaw time) only sees a rest day.
2. **Reload stability checks only the first video link** (`:73`, `:76`). The two alternatives could change unnoticed.
3. **The unfinished-survey step accepts an error page.** It asserts only status 200 (`:141-144`), and the dashboard error is also a 200.

### F7: the deferred tests

F7 proposed a pure `todayRowAction(todayRow, profile, todaySlot)` returning `"create" | "rebuild" | "keep"`. That is still the right idea, but the signature is out of date: the F6 rule also needs to know which videos are active. F7's blind spot stands: the helper does not prove the write and read-back. The `getToday` tests below cover that.

## Verdict on the §2 guidance

| Risk | Guidance                                                                             | Verdict                                                                                                        |
| ---- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| #1   | Every failure shows a clear message or valid answer                                  | **Keep, and widen** to failures before the page loads (auth) and to slow failures                              |
| #1   | Challenge "no data means rest day"                                                   | **Keep as a regression test**; the current code does not do this                                               |
| #1   | Do not mock away the failure                                                         | **Keep.** Fake the HTTP response, not the Supabase client, so the real client still turns failures into errors |
| #1   | Layer: unit + integration                                                            | **Confirmed**                                                                                                  |
| #4   | Picks stable, rebuilt when they should be, match the label, exclude yesterday's pick | **Confirmed**; add the retired-video rule (F6)                                                                 |
| #4   | A stable reload does not mean correct picks                                          | **Confirmed**; the smoke check compares one link with itself                                                   |
| #4   | Expected values not copied from output                                               | **Confirmed.** Take them from Q1-Q10, F1, F6 and the spec fixtures                                             |
| #4   | Layer: unit                                                                          | **Mostly.** The decision is unit-testable; the write and read-back need the fake-`fetch` tests                 |

**Hot-spot evidence.** The count is right: 4 commits in 30 days in `src/lib/services/`. It is only partly useful. Two of the four touch the pick service (`4e20112`, `9e7eed7`); the others add the template port and the trainer list. It also points away from the weakest risk #1 spot, which is `src/middleware.ts`.

**Speculative or low value**: the unreachable dashboard branch (finding 3), a timing test for finding 6, and a profile that is "complete" but has missing answers, which the `profiles_survey_completed_requires_answers` constraint forbids.

## Recommended tests, cheapest first

1. **Unit: the row decision (F7).** Extract the pure helper and cover each row of the decision table, including equal timestamps and each of the three video positions.
2. **Unit: `getToday` with a fake `fetch`.** Cover each failure in the risk #1 table, plus create, keep (no write), rebuild, yesterday's pick excluded, label matching videos, and a rest day. No new dependency is needed; the probe shows it works.
   - Use status 500 for failures. A 503 or a rejected GET costs about 7 s per test because of the retries.
   - §4 of the test plan lists API mocking as "not planned". This is a hand-written `fetch` function, not a mocking tool, but the plan should note it there.
3. **Smoke additions.** Choose training days that include today in Europe/Warsaw (the survey sends no timezone, so the app uses that zone), compare all three links on reload, and assert that the unfinished-survey page has no error message.
4. **Middleware auth failure**, only if finding 1 is fixed. Extracting the "signed out or auth failed" decision would make it unit-testable.

Not recommended: Astro's Container API or a browser test. The remaining untested piece is the short mapping from `error` to its message in `dashboard.astro`. If proof is wanted, a small local proxy that fails one database route during `smoke` would do it with existing tools.

## Code References

- `src/lib/services/todays-pick.ts:90-106` - history and yesterday's pick
- `src/lib/services/todays-pick.ts:125-167` - ranking
- `src/lib/services/todays-pick.ts:230-367` - `getToday` and `loadToday`
- `src/lib/services/todays-pick.ts:329-342` - insert or guarded update
- `src/pages/dashboard.astro:10-41` - result to message
- `src/middleware.ts:18-42` - auth check and redirect
- `src/lib/services/survey.ts:107-128` - survey save and its timestamp
- `scripts/smoke.mjs:71-111`, `:141-156` - today-screen checks and survey days
- `.github/workflows/ci.yml:23`, `:58-62` - where unit tests and smoke run

## Architecture Insights

- `getToday` receives its client, user id and clock as arguments, so it can be tested without Astro or workerd.
- The `ci` job has no Supabase; the `smoke` job does. Tests 1 and 2 fit the first, test 3 the second.
- Vitest runs in Node, so it does not prove timezone behaviour in workerd.

## Historical Context (from prior changes)

- `context/archive/2026-12-17-todays-pick/reviews/impl-review.md` - F1 and F6 widened the rebuild rule; F7 deferred its tests and says the gap is why F1 was missed. F1 and F6 were checked by hand with a scratch script that was not kept as a test.
- `context/archive/2026-12-17-todays-pick/plan.md` - approved decisions Q1-Q10 and copy. Its concurrency note describes an older update guard (`generated_at < survey_completed_at`); the code now matches the exact `generated_at` it read (`todays-pick.ts:336`).
- `context/foundation/lessons.md` - new wording needs approval.

## Related Research

- `context/archive/2026-10-04-coaching-week-spec/research.md` - source of the slot rules (not re-read for this work).

## Open Questions

None blocks planning. Each needs an answer in `/10x-plan`:

1. **Auth outage (finding 1):** fix it in this phase, with approved wording, or record it as a known gap?
2. **Slow failures (finding 2):** is a 7 to 25 s wait acceptable, or should retries or a timeout be limited?
3. **Label race (finding 5):** fix it here by also reading back type and intensity, or accept it because the next load repairs it?
4. **No-repeat wording:** the PRD guardrail says "The same video is never proposed two days in a row". Approved decision Q5 excludes only yesterday's _pick_, so yesterday's alternatives may return. US-01 and the code agree with Q5. Tests should follow Q5; should the PRD line be clarified?
