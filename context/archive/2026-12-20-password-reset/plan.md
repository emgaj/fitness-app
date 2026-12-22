# Password Reset Implementation Plan

## Overview

A person who forgot their password can ask for an email, open its link on any device, press Continue and set a new password. The whole flow runs on the server, in the same redirect style as the other auth endpoints.

## Current State Analysis

- `src/pages/auth/` has sign-in, sign-up and confirm-email pages; `src/pages/api/auth/` has signin, signout and signup. Nothing handles a forgotten password.
- `src/lib/supabase.ts` uses `createServerClient` from `@supabase/ssr`, which forces the PKCE flow: a reset requested with it stores a verifier cookie, and the default emailed link works only in that browser.
- Supabase's default link (`{{ .ConfirmationURL }}`) is used up when it is first opened, also by an email scanner.
- `limitAuthRequests` in `src/lib/supabase.ts` treats every request to `/auth/v1/user` as the sign-in check. Changing a password is `PUT /auth/v1/user`, so today it would get the check's signal and no time limit of its own.
- Local `site_url` is `http://127.0.0.1:3000`, where nothing runs. CI starts Supabase without its test mailbox (`mailpit`).

## Desired End State

The flow below works against local Supabase and its test mailbox, with every failure explained in approved wording. `smoke` proves it in CI. Production works once the owner has made the hosted changes listed in Phase 3.

### Key Discoveries:

Measured against local Supabase Auth v2.196.0 on 2026-12-20:

- `POST /recover` answers 200 for an unknown address, but 429 `over_email_send_rate_limit` when a known address asks again too soon. A known address also took longer (77 ms against 9 ms). Failure to send can happen only for a known address.
- `POST /verify` with `type: recovery` and the token hash returns a session. A reused, an expired and an invented token all answer 403 `otp_expired`, so the message cannot tell them apart.
- The session's access token has `amr: [{ method: "otp", timestamp }]`. Nothing else in this app creates such a session on the server.
- `PUT /user` answers 422 `same_password`, 422 `weak_password` and, above 72 characters, 400 `validation_failed`.
- Changing the password ends every other session of that person and keeps the current one.

Hosted Supabase ([template change](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier), [SMTP](https://supabase.com/docs/guides/auth/auth-smtp)): free projects created on or after 2026-06-03 cannot edit templates with the built-in sender, and that sender emails only members of the project's team, 2 messages an hour.

## Change after the release (2026-12-20)

The hosted project cannot change its email templates, as the owner confirmed, so the link planned below could not be sent. The app now also accepts Supabase's default link: the request passes `redirectTo`, and `/auth/reset-link` takes the finished session from behind the `#`, shows the same Continue button and posts it to the same endpoint. The wording is unchanged. Local Supabase keeps the default template so that `smoke` follows production's link. Of the hosted changes in Phase 3, only the Site URL is still needed; SMTP is needed before people outside the Supabase team can reset a password.

## What We're NOT Doing

- Supporting Supabase's default link. Until the hosted template is changed, the flow does not work in production.
- Changing a password from within the app while signed in, or changing the email address.
- A "your password was changed" email, a captcha, or rate limits of our own. Supabase's limits apply.
- Extra password rules. The minimum stays 6 characters.
- Changing sign-up, its confirmation email or the dashboard.
- Hiding account existence on the sign-up page.

## Implementation Approach

| Step | Route                            | What it does                                                                  |
| ---- | -------------------------------- | ----------------------------------------------------------------------------- |
| 1    | `/auth/forgot-password`          | Form for the address                                                          |
| 2    | `POST /api/auth/forgot-password` | Asks Supabase to send the email; redirects to step 3 after a fixed 2 seconds  |
| 3    | `/auth/reset-sent`               | The same answer for every address                                             |
| 4    | `/auth/reset-link?token_hash=…`  | Opened from the email. Shows Continue and does **not** use the token          |
| 5    | `POST /api/auth/reset-link`      | `verifyOtp({ type: "recovery", token_hash })`, which sets the session cookies |
| 6    | `/auth/new-password`             | Form for the new password. Needs a recovery session no older than one hour    |
| 7    | `POST /api/auth/new-password`    | `updateUser({ password })`                                                    |
| 8    | `/auth/password-changed`         | Confirmation and a link to the dashboard                                      |

None of these goes into `PROTECTED_ROUTES`: a plain redirect to sign-in would explain nothing. All get `no-store` from the middleware.

## Critical Implementation Details

**The request must not use the request's own client.** `locals.supabase` sets a PKCE cookie and removes it again when Supabase reports an error, so the `Set-Cookie` header would reveal a known address. Step 2 uses a separate client with the implicit flow and no stored session.

**Same answer and same time.** Every answer to a well-formed address is sent at 2 seconds. Sending continues through `locals.cfContext.waitUntil` and, like a sign-up, has no limit of its own, because a slow email can still succeed. "We couldn't send a link" is shown only when the failure cannot depend on the address: no response at all, a 502 or 503, or `over_request_rate_limit`. Any other failure gives the normal answer and a log line with status and code, never the address or the token.

**A recovery session is required, not just any session.** Otherwise an unlocked browser would be enough to take over an account. Step 6 and 7 read `amr` from the access token, which the middleware has just had checked by Supabase.

## Approved copy

Nothing below may change without the owner's confirmation (`context/foundation/lessons.md`).

| Where              | Text                                                                                                                                                                                                                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in page       | Link: `Forgot password?`                                                                                                                                                                                                                                                            |
| Forgot password    | Heading `Reset your password` · text `Enter your email address and we'll send you a link to set a new password.` · field `Email` · button `Send link` / `Sending...` · link `Back to sign in`                                                                                       |
| — field errors     | `Email is required` · `Enter a valid email address` (both exist today)                                                                                                                                                                                                              |
| — not sent         | `We couldn't send a link. Wait a moment, then try again.`                                                                                                                                                                                                                           |
| — bad link         | `This link is invalid, has expired or was already used. Request a new one below.`                                                                                                                                                                                                   |
| Reset sent         | Heading `Check your email` · text `If there's an account for that address, you'll get a link to set a new password. It works for one hour. If nothing arrives, check your spam folder or try again.` · links `Try again`, `Back to sign in`                                         |
| Emailed link opens | Heading `Set a new password` · text `Press Continue to choose a new password.` · button `Continue`                                                                                                                                                                                  |
| — check failed     | `We couldn't check your link. Wait a moment, then press Continue again.`                                                                                                                                                                                                            |
| New password       | Heading `Set a new password` · text `For <email>` · fields `New password`, `Confirm new password` · placeholders `Min. 6 characters`, `Re-enter your password` · button `Save password` / `Saving...`                                                                               |
| — field errors     | `Password is required` · `Password must be at least 6 characters` · `Please confirm your password` · `Passwords do not match` · hint `N more characters needed` (all exist today) · new: `Password can't be longer than 72 characters`                                              |
| — too weak         | `Choose a stronger password.`                                                                                                                                                                                                                                                       |
| — same password    | `That's already your password, so nothing was changed. Choose a different one or keep using it.`                                                                                                                                                                                    |
| — outcome unknown  | `We couldn't confirm that your password was changed. Wait a moment, then try again.`                                                                                                                                                                                                |
| — session unknown  | `We couldn't check your reset link, so your password was not changed. Wait a moment, then try again.`                                                                                                                                                                               |
| Password changed   | Heading `Password changed` · text `You're signed in here and signed out on your other devices.` · link `Go to dashboard`                                                                                                                                                            |
| Email              | Subject `Reset your HomeFit password` · heading `Reset your password` · text `We received a request to reset the password for your HomeFit account. The link works once, for one hour.` · link `Set a new password` · text `If you didn't ask for this, you can ignore this email.` |

Missing configuration keeps today's `Supabase is not configured`.

## Phase 1: Server endpoints

### Overview

The three endpoints and the client changes they need, proven by tests.

### Changes Required:

#### 1. Supabase client

**File**: `src/lib/supabase.ts`

**Intent**: Add the cookie-free client for reset requests and give a password change the normal 5-second limit.

**Contract**: `createResetRequestClient(): SupabaseClient<Database> | null`, with `flowType: "implicit"`, `persistSession: false`, `autoRefreshToken: false` and the same missing-configuration alarm as `createClient`. In `limitAuthRequests`, only `GET /auth/v1/user` and a token refresh count as the sign-in check.

#### 2. Reset rules

**File**: `src/lib/services/password-reset.ts`

**Intent**: Pure rules, testable without Supabase.

**Contract**: `isRecoverySession(accessToken, now)` is true only for an `otp` entry in `amr` at most 3600 seconds old, and false for a token it cannot read. `newPasswordError(password, confirmation)` returns the approved message or null; 72 counts UTF-8 bytes, as Supabase does. `isValidEmail` uses the forms' existing pattern. `requestFailedForEveryone(error)` decides when "We couldn't send a link" is allowed.

#### 3. Endpoints and messages

**Files**: `src/pages/api/auth/forgot-password.ts`, `reset-link.ts`, `new-password.ts`, `src/lib/copy.ts`

**Intent**: The POST steps of the table above.

**Contract**:

- `forgot-password`: an invalid address returns to the form with its message; otherwise `/auth/reset-sent`, or the form with "We couldn't send a link".
- `reset-link`: success goes to `/auth/new-password`; a missing token or a 4xx other than 429 goes to `/auth/forgot-password` with the bad-link message and leaves an existing session alone; anything else goes back to `/auth/reset-link` with the token and "We couldn't check your link".
- `new-password`: checks the sign-in check, then the recovery session, then the password, then saves. Success needs a returned user, not only a missing error. A rejected or missing session goes to `/auth/forgot-password` with the bad-link message.

#### 4. Tests

**Files**: `src/lib/services/password-reset.test.ts`, `src/pages/api/auth/_password-reset.test.ts`, `src/auth-timeout.test.ts`

**Intent**: Failures in the style of `test-plan.md` §6.5: real middleware, endpoint and client, fake HTTP, exact messages.

**Contract**: A known address, an unknown one, a too-early repeat, a 500, a 504 and a hanging request give an identical status, location, cookies and time. No token or address is logged. A normal password session cannot change the password, and no request is sent. Reused link, timeout, network failure, 5xx, same, weak and over-long password each give their message. Hanging `verify` and `PUT /user` end after 5 seconds.

### Success Criteria:

#### Automated Verification:

- `npm test` passes with the new tests
- `npx astro check` and `npm run lint` pass
- Breaking each of these makes a test fail: the separate client, the recovery-session check, the time limit on the password change

---

## Phase 2: Pages and forms

### Overview

The five pages and the link from sign-in.

### Changes Required:

#### 1. Pages

**Files**: `src/pages/auth/forgot-password.astro`, `reset-sent.astro`, `reset-link.astro`, `new-password.astro`, `password-changed.astro`, `signin.astro`

**Intent**: The approved wording in the existing card layout.

**Contract**: `reset-link` is plain Astro: a POST form with the token in a hidden field, and a redirect with the bad-link message when there is no token. It never calls Supabase. `new-password` redirects the same way without a recovery session, and names the account's email address so that a link for someone else's account is noticed.

#### 2. Forms

**Files**: `src/components/auth/ForgotPasswordForm.tsx`, `src/components/auth/NewPasswordForm.tsx`

**Intent**: React islands like `SignUpForm`, using the existing field, toggle, error and button components.

**Contract**: Props `serverError`. Rules come from `password-reset.ts`, so form and endpoint cannot disagree.

### Success Criteria:

#### Automated Verification:

- `npx astro check` and `npm run lint` pass
- `npm run build` passes

#### Manual Verification:

- Every page and message shows the approved wording, on desktop and at phone width

---

## Phase 3: Email, end-to-end check and documentation

### Overview

The email template, a smoke test through the real mailbox, and the list of hosted settings.

### Changes Required:

#### 1. Local Supabase

**Files**: `supabase/templates/recovery.html`, `supabase/config.toml`

**Intent**: Send our own link locally, with the same template the owner pastes into the hosted project.

**Contract**: The link is `{{ .SiteURL }}/auth/reset-link?token_hash={{ .TokenHash }}`. `site_url` becomes `http://localhost:4321`. `[auth.email.template.recovery]` sets subject and file.

#### 2. Smoke test and CI

**Files**: `scripts/smoke.mjs`, `.github/workflows/ci.yml`

**Intent**: Prove the flow with a real email.

**Contract**: New steps before the final sign-out: identical answers for a known and an unknown address, the email arrives, opening the link twice does not use it, Continue opens the form, a mismatch is refused, the new password is saved, the old one no longer signs in, the new one does, and the used link is refused. The mailbox address is `MAILBOX_URL`, by default `http://localhost:54324`; an unreachable mailbox fails the step. CI no longer excludes `mailpit`. Job names stay as they are.

#### 3. Documentation

**Files**: `README.md`, `AGENTS.md`, `context/foundation/test-plan.md`

**Intent**: Routes, hosted settings, the smoke test's new requirement and a §6.6 note with known gaps.

#### 4. Hosted changes, made by the owner only

1. **SMTP**: Authentication → Emails → SMTP Settings. Enable custom SMTP with the provider's host, port, user, password and a sender address it has verified.
2. **Template**: Authentication → Emails → Reset password. Paste the subject and the content of `supabase/templates/recovery.html`.
3. **Site URL**: Authentication → URL Configuration. It must be exactly `https://home-fit.emilia-gajek.workers.dev`, without a slash at the end. Redirect URLs need no change.
4. **Email link expiry**: keep 3600 seconds, because the wording promises one hour.
5. **Password rules**: keep the minimum at 6. If there is an option that requires the current password for a change, leave it off.

### Success Criteria:

#### Automated Verification:

- `npm run release-build` passes
- `npm run smoke` passes against a production preview and local Supabase with its mailbox
- `npm run rls-check` and `npm run catalogue-check` still pass

#### Manual Verification:

- The whole flow works in a browser, opening the link in a browser without the first one's cookies
- The owner has made the hosted changes and reset a password in production after the release

---

## Testing Strategy

Rules are unit-tested, failures are tested at the endpoints, and `smoke` covers the real email. Local verification uses a second Supabase stack with its own project id and ports, so the stack shared with the main checkout is neither stopped nor reconfigured.

## Migration Notes

No database migration. Hosted changes can be made before the release: nothing uses the template until then. A code rollback leaves the template pointing at a page that no longer exists.

## References

- `src/pages/api/auth/signin.ts`, `src/middleware.ts`, `src/auth-timeout.test.ts`
- `context/foundation/test-plan.md` §6.2, §6.5
- `context/foundation/lessons.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Server endpoints

#### Automated

- [x] 1.1 `npm test` passes with the new tests — 63c7bf2
- [x] 1.2 `npx astro check` and `npm run lint` pass — 63c7bf2
- [x] 1.3 Breaking each of these makes a test fail: the separate client, the recovery-session check, the time limit on the password change — 63c7bf2

### Phase 2: Pages and forms

#### Automated

- [x] 2.1 `npx astro check` and `npm run lint` pass — e834a1a
- [x] 2.2 `npm run build` passes — e834a1a

#### Manual

- [x] 2.3 Every page and message shows the approved wording, on desktop and at phone width — e834a1a

### Phase 3: Email, end-to-end check and documentation

#### Automated

- [x] 3.1 `npm run release-build` passes — 70530e3
- [x] 3.2 `npm run smoke` passes against a production preview and local Supabase with its mailbox — 70530e3
- [x] 3.3 `npm run rls-check` and `npm run catalogue-check` still pass — 70530e3

#### Manual

- [x] 3.4 The whole flow works in a browser, opening the link in a browser without the first one's cookies — 70530e3
- [x] 3.5 The owner has made the hosted changes and reset a password in production after the release — 70530e3
