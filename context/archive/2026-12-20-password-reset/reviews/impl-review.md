<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Password Reset Implementation Plan

- **Plan**: context/changes/password-reset/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-22
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 7 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | WARNING |

Checks at fd298c2: `release-build`, `rls-check`, `catalogue-check` and `smoke` pass. The browser walks give 6 passed, 1 failed (F3); the password-reset walk passes. The owner reset a password in production on 2026-12-22. No way to set another person's password was found, and the app's own answers do not tell a known address from an unknown one.

## Findings

### F1 — The reset link's session is trusted before it is checked

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/reset-link.ts:20, 40
- **Detail**: `isRecoverySession` reads the posted access token without a signature check. When that token's `exp` is past or missing, `setSession` never sends it to Supabase and only redeems the posted refresh token. A made-up token with a refresh token from an ordinary session is therefore accepted, although the comment promises "only a session from a reset link". Someone could send a link that signs the person who presses Continue in to the sender's account. No password can be changed this way, because the new-password step checks the real token. Reproduced against a fake `fetch`; confirmed in auth-js `_setSession`.
- **Fix**: Check the posted access token first with the cookie-free client's `getUser(access_token)`, inside the same time limit, and call `setSession` only when that succeeds.
  - Strength: Makes the comment true and also fixes F2.
  - Tradeoff: One more request to Supabase when the button is pressed.
  - Confidence: HIGH — the cause is visible in the installed library.
  - Blind spot: The refresh token is still not compared with the access token; only the sender's own tokens could be mixed.
- **Decision**: FIXED — a client without cookies has Supabase check the token before anything is stored; tests with an expired token and one without an expiry

### F2 — A refused link can sign the person out

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/pages/api/auth/reset-link.ts:40
- **Detail**: The plan says a refused link "leaves an existing session alone". When Supabase answers `session_not_found`, auth-js `_getUser` removes the browser's stored session. Example: two reset links open in two tabs; after finishing in one, Continue in the other also signs the person out. The test named "a session that has ended or is forged" uses `bad_jwt` and no existing cookie, so it misses this. Reproduced with a fake answer; that hosted Supabase answers `session_not_found` here is inferred.
- **Fix**: The change in F1, plus a test with an existing session cookie and `session_not_found`.
- **Decision**: FIXED — by the change in F1; test with an existing session and `session_not_found`

### F3 — The calendar walk fails when its time zone is on a Monday, which blocks releases

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: tests/e2e/dashboard-calendar.spec.ts:40
- **Detail**: Not part of this change (it came with S-09), but found by this review's checks. The walk looks for a link named "Sun, last week"; the browser gives "Sun , last week", because the hidden words are a separate box. The calendar itself is right. The case occurs only when the walk's zone is on a Monday: by the zone rule in the file, in winter from about 11:00 to midnight on Sundays and from midnight to about 11:00 on Tuesdays, Polish time. CI's `smoke` job failed for this reason on 1ab48b8, so nothing can be released in those hours.
- **Fix**: Allow the space in the walk's pattern (`\s*,`), in both the last-week and the this-week form, and run it while the zone is on a Monday.
- **Decision**: FIXED — the pattern allows the space; the walk failed before and passed after while its zone was on a Monday

### F4 — Important reset behaviour has no test

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: src/pages/api/auth/_password-reset.test.ts:91
- **Detail**: The test helper drops the part of the address behind `#`, so nothing would notice if a failed check stopped giving the session back and the link was lost. Also untested: that no token is logged by the reset-link endpoint, the page `/auth/reset-link?token_hash=…`, and the new-password page's guard against an ordinary session.
- **Fix**: Record the `#` part in the helper and assert it on the retry; add the log assertion and the two page checks.
- **Decision**: FIXED — endpoint tests assert the part behind `#` and every log line; smoke opens both pages

### F5 — Failures after the email step leave no log line

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/reset-link.ts:49, src/pages/api/auth/new-password.ts:40
- **Detail**: Only the request for an email logs failures. If a hosted setting made every save fail, people would see "We couldn't confirm that your password was changed" and Workers Logs would show nothing.
- **Fix**: Log status and code in the two "unknown outcome" branches, never the token or the address.
- **Decision**: FIXED — `logResetFailure` writes step, status and code only

### F6 — A hand-made request can cause a 500

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/api/auth/reset-link.ts:12, 40; forgot-password.ts:13; new-password.ts:16
- **Detail**: `formData()` throws on a body that is not a form, and `setSession` throws a plain `SyntaxError` on a malformed token header. Neither is caught. No form in the app sends such a request. Sign-in and sign-up have the same older pattern.
- **Fix**: Catch both in the three reset endpoints and use their existing refusal redirects.
- **Decision**: SKIPPED — left for later on 2026-12-22; does not block the release or the archive

### F7 — A good link is called invalid without JavaScript or after a reload

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/auth/reset-link.astro:18-47
- **Detail**: The session is read by a script and then removed from the address bar. Reloading before Continue loses it, and without JavaScript it is never read. Both end in "This link is invalid, has expired or was already used", and the person must ask for another link. Without JavaScript a new link fails too.
- **Fix**: List both under the known gaps in test-plan.md §6.6. A message for browsers without JavaScript would need approved wording.
  - Strength: Honest, and changes no behaviour.
  - Tradeoff: The dead end stays for the few people without JavaScript.
  - Confidence: MEDIUM — read from the code, not run.
  - Blind spot: How often a phone drops the tab while the person is elsewhere.
- **Decision**: SKIPPED — left for later on 2026-12-22; does not block the release or the archive

### F8 — "Password changed" can be opened without changing anything

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/auth/password-changed.astro:7
- **Detail**: Opening the address directly, even signed out, shows "You're signed in here and signed out on your other devices."
- **Fix**: Redirect to sign-in when nobody is signed in and the sign-in check did not fail.
- **Decision**: SKIPPED — left for later on 2026-12-22; does not block the release or the archive

### F9 — The Continue page does not name the account

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/auth/reset-link.astro:17
- **Detail**: Someone can send their own real reset link. Continue replaces the current session at once, and the account is named only on the next page. The plan chose to name it there.
- **Fix**: Accept it as a limit of emailed links. A warning before replacing another person's session would need approved wording.
  - Strength: No new page state for a rare case.
  - Tradeoff: A person who leaves at "Set a new password" stays in the other account.
  - Confidence: MEDIUM — depends on who will use the app.
  - Blind spot: None significant.
- **Decision**: SKIPPED — left for later on 2026-12-22; does not block the release or the archive

### F10 — Notes that no longer match the app

- **Severity**: 🔵 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: README.md:298, AGENTS.md:52, context/foundation/test-plan.md:48, src/pages/auth/new-password.astro:9, plan.md:33, 37
- **Detail**: README leaves out that Site URL must have no slash at the end, the approved email subject for the custom template, and that "require the current password" must stay off. AGENTS.md says the endpoint logs only failures of existing accounts; it logs every failure. test-plan.md says S-10 "will" change these pages. The comment in new-password.astro says the page explains missing configuration on opening; it does so only after a submit. The plan still lists the default link as out of scope, and "the wording is unchanged" is not true of the email: people get Supabase's default text, not the approved one.
- **Fix**: Correct each statement. The approved email can be sent only once custom SMTP is set up.
- **Decision**: SKIPPED — left for later on 2026-12-22; does not block the release or the archive
