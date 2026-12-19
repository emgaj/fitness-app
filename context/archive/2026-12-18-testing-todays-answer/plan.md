# Testing Today's Answer Implementation Plan

## Overview

Rollout Phase 1 of `context/foundation/test-plan.md`. Prove that every dashboard load gives a correct, stable answer or a clear message, even when data is missing or Supabase fails (risks #1 and #4). Four small behaviour fixes ship with the tests that cover them.

## Current State Analysis

- `getToday` ([todays-pick.ts:230](../../../src/lib/services/todays-pick.ts)) returns `{ kind: "error" }` for every database failure the research injected, but no automated test covers any of those branches.
- The create/keep/rebuild decision is an inline expression (`todays-pick.ts:289-296`). Its tests were deferred as F7 in the todays-pick review.
- `src/middleware.ts:22-26` drops the auth error, so an auth outage looks like being signed out.
- Database reads are retried for about 7 s before the error appears. `src/lib/supabase.ts` sets no retry or timeout option.
- `scripts/smoke.mjs` sees only a rest day on weekends, compares one of three links on reload, and accepts an error page in its unfinished-survey step.

## Desired End State

- Today's row is rebuilt when the survey was saved later, the slot changed, or a stored video was retired, removed or **re-tagged** to another type or intensity. Otherwise it is kept.
- The slot label and the videos never disagree. If another tab stored a different slot during this load, the person sees the existing load error.
- If the auth check itself fails, the sign-in page says: `We couldn't check your sign-in. Wait a moment, then open your dashboard again.` People who are really signed out see the plain page, as today.
- A failed database read is reported without retries, and one that hangs is abandoned after 5 seconds.
- `npm test` covers all of the above. `smoke` checks a training day on every day of the week.

Verify with `npm test`, `npm run smoke`, and the manual outage checks in Phase 3.

### Key Discoveries:

- `getToday` takes its client, user id and clock as arguments (`todays-pick.ts:230`), so it runs in Vitest unchanged.
- Probed on 2026-12-18 with temporary tests, since removed:
  - Vitest can import the real `src/middleware.ts` and `src/lib/supabase.ts` when `astro:env/server` is mocked and the global `fetch` is stubbed.
  - `getUser()` fails with `AuthRetryableFetchError` for 500, 503 and network errors, and with `AuthApiError` for 401, 403 and 429. With no session it returns `AuthSessionMissingError` without a request.
  - `db: { retry: false, timeout }` returns an error at once for a rejected fetch and a 503, and after the timeout for a request that hangs.
- Approved rules to test against: Q1-Q10 in `context/archive/2026-12-17-todays-pick/plan.md`, plus review findings F1 and F6.

## What We're NOT Doing

- **Shortening the auth wait.** An expired session with auth unreachable can still take about 25 s, and the sign-in page may repeat the check. The client has no setting for it, and giving up mid-refresh can lose a renewed session cookie. Recorded as a known gap.
- **`POST /api/survey` during an outage.** It still redirects to a plain sign-in page when auth fails, and shows raw client error text when a save fails. Both belong to rollout Phase 3 (Survey integrity).
- **The survey-edit timing window** (research finding 6). Recorded, with no timing test.
- **Rebuilding when a stored video becomes high-impact during the day.** Only type and intensity re-tags trigger a rebuild.
- **Excluding yesterday's alternatives.** Q5 stands: only yesterday's pick is excluded.
- **An automated test of the dashboard's error markup.** It is checked by hand once.
- **The unreachable no-client branch** in `dashboard.astro:10`.
- New test dependencies, browser tests, Astro's Container API, migrations, hooks or CI changes.

## Implementation Approach

Fake only the HTTP response and keep the real Supabase client, so the client still turns failures into errors. Take expected values from the approved rules, never from current output. Work from the pure decision outwards: helper, service, request boundary, then the running app.

## Critical Implementation Details

- **Debug & observability**: `getToday` catches every exception, so a fake `fetch` that throws on an unexpected request would look like a passing failure test. The fake must record unexpected requests, and each test must assert there were none.
- **Timing & lifecycle**: in Phase 2, use status 500 for failures. Until Phase 3 turns retries off, a 503 or a rejected GET costs about 7 s per test. In auth tests, give the fake session an expiry at least an hour ahead, so no token refresh starts.

## Phase 1: Row decision

### Overview

Make the create/keep/rebuild decision a tested pure function and add the re-tagged-video rule.

### Changes Required:

#### 1. Decision helper

**File**: `src/lib/services/todays-pick.ts`

**Intent**: Extract the inline `stale` expression so it can be tested without a database, and use it in `loadToday`. Add one rule: a stored video whose current type or intensity differs from today's slot makes the row out of date.

**Contract**: Exported `todayRowAction(...)` returning `"create" | "rebuild" | "keep"`. Inputs: today's row or `undefined`, `survey_completed_at`, today's `CatalogueSlot`, and the catalogue by video id (active flag, type, intensity). No clock and no I/O. The survey rule stays strictly "later than". A `null` alternative never triggers a rebuild. Update the rule comment above the decision.

#### 2. Decision tests

**File**: `src/lib/services/todays-pick.test.ts`

**Intent**: Cover every row of the decision table, with test names that cite the rule.

**Contract**:

| State of today's row                                                   | Expected  |
| ---------------------------------------------------------------------- | --------- |
| No row                                                                 | `create`  |
| Survey saved after `generated_at`                                      | `rebuild` |
| Survey saved at exactly `generated_at`, or before it                   | `keep`    |
| Equal instants written in different formats (`Z` and `+00:00`)         | `keep`    |
| Stored type differs; stored intensity differs (separate cases)         | `rebuild` |
| A video retired, missing, or re-tagged, in each of the three positions | `rebuild` |
| Alternatives are `null`, everything else fresh                         | `keep`    |
| A new matching video is added to the catalogue                         | `keep`    |

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including every row of the decision table: `npm test`
- Lint passes: `npm run lint`
- Type check passes: `npx astro sync && npx astro check`

#### Manual Verification:

- Each decision test's expected value traces to Q1, Q6, Q10, F1, F6 or the re-tagging decision, not to current output

**Implementation Note**: After completing this phase and all automated verification passes, pause for manual confirmation before the next phase. Progress checkboxes live in `## Progress`.

---

## Phase 2: Today's answer end to end

### Overview

Run the real `getToday` through the real Supabase client with a fake `fetch`, and fix the label race.

### Changes Required:

#### 1. Fake Supabase HTTP helper

**File**: `src/lib/services/testing/fake-supabase.ts`

**Intent**: Give tests a real `SupabaseClient<Database>` whose HTTP responses they control. Phase 3 and later rollout phases can reuse it.

**Contract**: A test-only module that no app code imports. It answers by method and table, including successive answers for the same route, because `day_proposals` is read twice. It records every request (method, URL, headers, body) and exposes unexpected ones. Single-row reads return an object; a missing row returns 406 with code `PGRST116`.

#### 2. Label race fix

**File**: `src/lib/services/todays-pick.ts`

**Intent**: After a write, never show this request's label over a row that another tab stored for a different slot.

**Contract**: The read-back also selects `type` and `intensity`. If either differs from today's slot, return `{ kind: "error" }`. The wording does not change, and the next load repairs the row.

#### 3. `getToday` tests

**File**: `src/lib/services/get-today.test.ts`

**Intent**: Prove risk #1 (every failure becomes an explicit result) and the wiring behind risk #4.

**Contract**: Use a fixed `now`. Each test asserts that there were no unexpected requests.

- **Failures, each returning `error`**: the profile read fails; the profile row is missing; the videos read fails; the history read fails; the insert fails; the update fails; the read-back fails; no video matches the slot.
- **Not a rest day**: an empty or failed read never returns `rest_day`.
- **Survey unfinished**: returns `survey_incomplete` and makes no further reads.
- **Rest day**: names the next planned day and slot, and still works while the catalogue is failing.
- **Create**: the saved row holds today's local date, the slot's type and intensity, the ranked ids and `now`, and the request ignores duplicates.
- **Keep**: returns the stored picks and sends no write.
- **Rebuild**: updates only the row it read, guarded by that row's `generated_at`.
- **No repeat**: yesterday's pick appears in none of the three proposals; yesterday's alternatives may.
- **Label match**: every proposed video has the type and intensity of the returned slot.
- **Race**: a read-back with the same slot but other video ids shows the stored ids; a read-back with a different slot returns `error`.
- **Local day**: one instant gives different dates for two stored time zones.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including every `getToday` case listed above: `npm test`
- The different-slot race test fails against the code before the fix and passes after it
- Lint passes: `npm run lint`
- Type check passes: `npx astro sync && npx astro check`

#### Manual Verification:

- Temporarily removing one error check in `loadToday` makes the matching failure test fail

**Implementation Note**: Pause for manual confirmation before the next phase.

---

## Phase 3: Outages

### Overview

Explain an auth outage instead of implying a sign-out, and report database failures quickly.

### Changes Required:

#### 1. Approved wording

**File**: `src/lib/copy.ts`

**Intent**: Keep the approved message with the other approved strings.

**Contract**: An exported constant with exactly `We couldn't check your sign-in. Wait a moment, then open your dashboard again.`

#### 2. Auth failure handling

**File**: `src/middleware.ts`

**Intent**: Tell "signed out" from "we couldn't check", and explain the second case on protected pages.

**Contract**: Read `error` from `getUser()`. The check counts as failed for any error **except** a missing session or an API rejection with a 4xx status other than 429. On a protected route with no user and a failed check, redirect to `/auth/signin?error=<encoded message>`. All other no-user cases keep the plain `/auth/signin` redirect. `Cache-Control: NO_STORE` stays on both. Use the client library's error guards rather than matching names or messages.

#### 3. Database client limits

**File**: `src/lib/supabase.ts`

**Intent**: Show a database failure promptly instead of after about 7 s of hidden retries.

**Contract**: Pass `db: { retry: false, timeout: 5000 }` to `createServerClient`. This affects every page and endpoint that uses the client. Add a short comment with the reason.

#### 4. Request-boundary tests

**Files**: `src/middleware.test.ts`, `src/lib/supabase.test.ts`

**Intent**: Prove both changes through the real middleware and the real client.

**Contract**: Mock only `astro:env/server` and stub the global `fetch`.

- **Middleware, on `/dashboard`**: 500, 503, 429 and a network failure redirect with the approved message; 401, 403 and no session redirect without one; a valid user reaches the page with `locals.user` set; unset Supabase variables redirect without a message. Every response is `no-store`.
- **Middleware, elsewhere**: `/survey` behaves like `/dashboard` during an outage. A public page still loads during one.
- **Client**: a 503 or rejected read makes exactly one request and returns an error; a request that hangs is abandoned at 5 s, using fake timers.

### Success Criteria:

#### Automated Verification:

- Unit tests pass, including the middleware and client cases listed above: `npm test`
- Lint passes: `npm run lint`
- Type check passes: `npx astro sync && npx astro check`
- Production build succeeds: `npm run build`

#### Manual Verification:

- With the local database API stopped, the dashboard shows `We couldn't load today's plan. Refresh the page to try again.` within about 5 seconds
- With local auth stopped, opening the dashboard while signed in shows the approved message on the sign-in page
- After auth restarts, opening the dashboard again works without signing in

**Implementation Note**: Pause for manual confirmation before the next phase.

---

## Phase 4: Smoke, docs and cookbook

### Overview

Close the smoke gaps and record the patterns for later phases.

### Changes Required:

#### 1. Smoke script

**File**: `scripts/smoke.mjs`

**Intent**: Test picks on every day of the week, and stop accepting error pages as success.

**Contract**:

- Training days are today in Europe/Warsaw and the next four days. Intense days are today and two days later. The invalid survey drops the last training day, which keeps both intense days valid.
- The today screen must be a training day with exactly three video links. The reload must show the same three links in the same order.
- The unfinished-survey step and both today steps assert that the page does not contain the load-error message.
- Anonymous redirects match `/auth/signin` exactly, so an outage redirect cannot pass as a signed-out one.

#### 2. PRD guardrail

**File**: `context/foundation/prd.md`

**Intent**: Align the guardrail with approved decision Q5.

**Contract**: Replace the line under Guardrails with: `The same video is never the day's pick two days in a row, and yesterday's pick is not offered as an alternative.` Leave `shape-notes.md` as the historical record.

#### 3. Test plan

**File**: `context/foundation/test-plan.md`

**Intent**: Fill in the cookbook entries this phase owns and record what stays open.

**Contract**:

- §4: the API-mocking row says that a hand-written fake `fetch` is used with the real client and no mocking tool. The unit row mentions request-boundary tests.
- §6.1 and §6.2: location, naming, reference test and run command.
- §6.6: Phase 1 notes with the known gaps (25 s auth wait, the survey-edit timing window, dashboard error markup checked by hand) and the two `/api/survey` points handed to rollout Phase 3.

#### 4. Agent guidelines

**File**: `AGENTS.md`

**Intent**: Keep the Testing section true.

**Contract**: Replace "keep tests to pure modules" with a rule that also allows tests which run app code through the real Supabase client with a fake `fetch`. Mention the new smoke checks and the client's retry and timeout setting.

### Success Criteria:

#### Automated Verification:

- Smoke passes against a production preview with local Supabase: `BASE_URL=http://localhost:4321 npm run smoke`
- All unit tests pass: `npm test`
- Lint passes: `npm run lint`
- Changed documents are formatted: `npx prettier --check AGENTS.md context/foundation/prd.md context/foundation/test-plan.md`

#### Manual Verification:

- Test-plan §6.1 and §6.2 are enough to add a similar test without reading this plan

**Implementation Note**: Pause for manual confirmation before closing the change.

---

## Testing Strategy

### Unit Tests:

- The row decision, with boundary cases for time and video position
- `getToday`, the middleware and the client through faked HTTP responses

These run in Node, not workerd. A faked response does not prove how the database applies a filter, so the tests assert the filter that was sent. `rls-check` and `smoke` cover the real database.

### Integration Tests:

- `smoke`: survey to today's plan to reload, against local Supabase and the production preview

### Manual Testing Steps:

1. Sign in locally and complete the survey with today as a training day.
2. Stop the local PostgREST container, reload the dashboard and time the error message. Restart the container.
3. Stop the local auth container and open the dashboard. Check the sign-in message. Restart the container and open the dashboard again.

## Performance Considerations

A single hanging database request now ends after 5 s instead of waiting without a limit. `getToday` makes up to four sequential round trips, so several slow but successful requests can still add up. The PRD's 2-second target for a healthy load is unchanged.

## Migration Notes

No schema change. Pushing to `main` deploys the Phase 3 behaviour to production; `wrangler rollback` reverts it.

A timed-out save may still have been stored by the database even though the person sees a failure. Saving the survey again is safe.

## References

- Related research: `context/changes/testing-todays-answer/research.md`
- Quality contract: `context/foundation/test-plan.md`
- Approved pick rules: `context/archive/2026-12-17-todays-pick/plan.md`
- Deferred tests (F7): `context/archive/2026-12-17-todays-pick/reviews/impl-review.md`
- Similar tests: `src/lib/services/todays-pick.test.ts:52`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Row decision

#### Automated

- [x] 1.1 Unit tests pass, including every row of the decision table: `npm test` — 9a4b683
- [x] 1.2 Lint passes: `npm run lint` — 9a4b683
- [x] 1.3 Type check passes: `npx astro sync && npx astro check` — 9a4b683

#### Manual

- [x] 1.4 Each decision test's expected value traces to Q1, Q6, Q10, F1, F6 or the re-tagging decision, not to current output — 9a4b683

### Phase 2: Today's answer end to end

#### Automated

- [x] 2.1 Unit tests pass, including every `getToday` case listed above: `npm test` — 78d12e8
- [x] 2.2 The different-slot race test fails against the code before the fix and passes after it — 78d12e8
- [x] 2.3 Lint passes: `npm run lint` — 78d12e8
- [x] 2.4 Type check passes: `npx astro sync && npx astro check` — 78d12e8

#### Manual

- [x] 2.5 Temporarily removing one error check in `loadToday` makes the matching failure test fail — 78d12e8

### Phase 3: Outages

#### Automated

- [x] 3.1 Unit tests pass, including the middleware and client cases listed above: `npm test` — af350a8
- [x] 3.2 Lint passes: `npm run lint` — af350a8
- [x] 3.3 Type check passes: `npx astro sync && npx astro check` — af350a8
- [x] 3.4 Production build succeeds: `npm run build` — af350a8

#### Manual

- [x] 3.5 With the local database API stopped, the dashboard shows `We couldn't load today's plan. Refresh the page to try again.` within about 5 seconds — af350a8
- [x] 3.6 With local auth stopped, opening the dashboard while signed in shows the approved message on the sign-in page — af350a8
- [x] 3.7 After auth restarts, opening the dashboard again works without signing in — af350a8

### Phase 4: Smoke, docs and cookbook

#### Automated

- [x] 4.1 Smoke passes against a production preview with local Supabase: `BASE_URL=http://localhost:4321 npm run smoke` — 8b66180
- [x] 4.2 All unit tests pass: `npm test` — 8b66180
- [x] 4.3 Lint passes: `npm run lint` — 8b66180
- [x] 4.4 Changed documents are formatted: `npx prettier --check AGENTS.md context/foundation/prd.md context/foundation/test-plan.md` — 8b66180

#### Manual

- [x] 4.5 Test-plan §6.1 and §6.2 are enough to add a similar test without reading this plan — 8b66180
