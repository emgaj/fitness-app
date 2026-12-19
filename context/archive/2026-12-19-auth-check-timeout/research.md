---
date: 2026-12-19T12:57:25+0100
researcher: Claude Code
git_commit: 4abed17d4058034d5a4a64095c367cb5af85f532
branch: claude/silly-fermi-b96bdd
repository: fitness-app
topic: "Make pages fail promptly when Supabase Auth does not respond"
tags: [research, auth, middleware, supabase-client]
status: complete
last_updated: 2026-12-19
last_updated_by: Claude Code
---

# Research: Make pages fail promptly when Supabase Auth does not respond

## Research Question

Where should a time limit on Supabase Auth requests go, can one fix also cover the expired-session delay of about 25 s (test plan §6.6), and can giving up on a token refresh sign the person out or lose a rotated token?

## Summary

A limit per request is not enough. With an expired session the client repeats a failed refresh for up to 30 s, so the limit must cover the whole sign-in check. A deadline around `getUser()` in the middleware does that for both cases. The same deadline must also stop refresh requests, so that an abandoned check cannot rotate the token after the response has been sent. Giving up keeps the session cookie.

## Detailed Findings

Client source read: `@supabase/auth-js` 2.116.0, `@supabase/ssr` 0.12.7. Line numbers are in `node_modules/@supabase/auth-js/dist/module/`.

### Why it waits

- `src/middleware.ts` awaits `getUser()` before every SSR response. `db.timeout` in `src/lib/supabase.ts` applies to database requests only; the auth client has no equivalent setting.
- `GoTrueClient.js` `__loadSession` refreshes a session that has less than 90 s left, so the delay also affects sessions that are about to expire.
- `GoTrueClient.js:4013` `_refreshAccessToken` repeats a refresh after a network failure or a 5xx, with waits of 200, 400, 800 ms and so on, while the next wait still fits in 30 s. The limit is a constant.

### What giving up does to the session

- `lib/fetch.js` `_handleRequest` turns a rejected fetch, aborted ones included, into `AuthRetryableFetchError`.
- `_callRefreshToken` removes the session only for errors that are _not_ retryable. An aborted refresh therefore leaves the cookie alone. Answering with an invented 4xx to end the retry loop would sign the person out, so that approach is rejected.
- Auth may have rotated the token even though the app gave up. Probed on local Supabase (GoTrue 2.196.0, `refresh_token_reuse_interval = 10`): a refresh answer was discarded and the old token sent again after 13 s. It returned 200 with the same replacement token. The hosted project was not probed.

### Other callers

- **Sign-out**: when the request to Auth fails, `_signOut` still removes the session from the browser, so limiting that request is safe. When the session first needs a refresh and that fails, it returns early and the cookie stays: the person is sent to `/` still signed in. That behaviour exists today.
- **Sign-out after an abandoned check** waits for the same refresh loop, so sign-out needs its own overall limit.
- **Sign-in** does not retry. It shows the client's raw error text.
- **Sign-up** sends an email and can be slow but successful, so stopping it can report a failure for an account that exists.

## Historical Context (from prior changes)

- `context/foundation/test-plan.md` §6.6 records the 25 s gap and says the client has no setting for it. That is still true.
- `src/middleware.ts` already explains a failed check through `locals.authCheckFailed`; a timeout only has to produce the same kind of error.

## Open Questions

None. The user chose the limit and the wording on 2026-12-19 (see `plan.md`).
