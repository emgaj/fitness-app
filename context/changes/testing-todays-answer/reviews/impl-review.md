<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Testing Today's Answer

- **Plan**: context/changes/testing-todays-answer/plan.md
- **Scope**: Full plan (commits `9a4b683`, `78d12e8`, `af350a8`, `8b66180`, `a238e32`)
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-18
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 2 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Automated criteria re-run on `a238e32`: 317 unit tests, lint, `astro check`, Prettier and build pass; `smoke` passes all 13 steps against the production preview. Every manual row was confirmed by the user.

## Findings

### F1 — Rate-limited refresh signs the person out but says "wait"

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/middleware.ts (`authCheckFailed`)
- **Detail**: When the access token has expired and the refresh request gets a 429, the auth library deletes the session cookie. The middleware treats 429 as "we couldn't check" and shows the approved message, which tells the person to wait and open the dashboard again. That cannot work, because the session is gone. Reproduced with the real middleware: 429 writes an empty cookie with max-age 0 and the message is shown; 500 keeps the cookie; 400 clears it and shows the plain page. The plan's rule for 429 considered only an unexpired token, and so does the test that asserts the session survives. The lost session itself predates this change; the misleading message is new.
- **Fix A ⭐ Recommended**: On a 429, show the message only if a session still exists; otherwise use the plain sign-in redirect. Add an expired-token test.
  - Strength: What the page says is always true. A few lines in one function.
  - Tradeoff: The person still has to sign in again after a rate-limited refresh, as before this change.
  - Confidence: HIGH — the library has already removed the session by then, so checking needs no further request.
  - Blind spot: The hosted project's refresh limit was not checked.
- **Fix B**: Keep the session cookie when the refresh was rate-limited, so waiting does work.
  - Strength: Matches the approved message and saves a sign-in.
  - Tradeoff: The app would override the library's cookie handling, in the code that protects sessions.
  - Confidence: MEDIUM — cookie writes happen inside the client, before the middleware sees the error.
  - Blind spot: Interaction with concurrent requests and refresh-token rotation is untested.
- **Decision**: FIXED via Fix A — tests added for an expired session refused with 400 and 429

### F2 — A timed-out survey save shows raw text and may have been saved

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/survey.ts:39-44, context/foundation/test-plan.md §6.6
- **Detail**: The new 5-second limit also covers writes. A slower survey save ends with the raw text `AbortError: This operation was aborted`, although the database may still store it. The plan's Migration Notes accept that outcome and saving again is safe, but the hand-off to rollout Phase 3 (Survey integrity) mentions only "a failed save shows raw client error text". The "may have been saved" case would be lost, and it affects the wording.
- **Fix**: Add the case to the §6.6 hand-off: after a timeout the answers may have been saved, so the wording must not claim they were not.
- **Decision**: FIXED — hand-off extended

### F3 — The test helper still retries, so a cookbook recipe fails

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/lib/services/testing/fake-supabase.ts (`createFakeSupabase`), context/foundation/test-plan.md §6.2
- **Detail**: `createFakeSupabase` builds its client without `retry: false`, unlike the app's client since Phase 3. Following §6.2 with `networkFailure` on a service read sends a second, unexpected request, so the `unexpected` assertion fails (reproduced; `failure(503)` takes the same path). No existing test is affected. The comment on `failure()` is also out of date.
- **Fix**: Pass the app's `db` options in `createFakeSupabase` and correct the comment.
- **Decision**: FIXED — checked with a network failure and a 503

### F4 — The 5-second limit does not cover a stalled response body

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/supabase.ts (comment on `db`)
- **Detail**: The library stops its timer once response headers arrive. With a body that never finishes, the request was still pending after 60 simulated seconds. The code comment, `AGENTS.md` and test-plan §6.6 say every request ends after 5 seconds. This is an unlikely failure, and the option is the one the plan specified.
- **Fix**: Say in those three places that the limit is on waiting for a response, and list the stalled body as a known gap in §6.6.
- **Decision**: FIXED — wording corrected in all three places

### F5 — Test plan still says there are two test files

- **Severity**: 👁️ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/test-plan.md §4
- **Detail**: The introduction says Vitest has two test files, both in `src/lib/services/`. There are five, two of them elsewhere. The table below it was updated in Phase 4.
- **Fix**: Update the count and locations.
- **Decision**: FIXED

## Considered, not raised

- A JSON 408 from auth would count as signed out. Nothing suggests Supabase Auth sends one.
- `smoke` can fail if Warsaw midnight falls between its two dashboard loads, a window of under a second.
- The test-plan §3 status still says `change opened`; `/10x-test-plan` owns that column.
- Extra files in `9a4b683` were included at the user's choice.

## Checked and cleared

No way around sign-in, open redirect or script injection through `?error=`; no endless rebuild; writes were never retried, so they lose nothing; `smoke` picks a valid week from any weekday.

## Triage outcome

All five findings were fixed on 2026-12-18. Afterwards 321 unit tests, lint, `astro check`, `week-check` and the build pass, and `smoke` passes against the production preview.
