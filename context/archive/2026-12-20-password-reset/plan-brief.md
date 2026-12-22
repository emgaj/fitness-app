# Password Reset — Plan Brief

> Full plan: `context/changes/password-reset/plan.md`

> **Changed after the release:** the hosted email template is locked, so the app also accepts Supabase's default link. See "Change after the release" in the plan.

## What & Why

A person who forgets their password is locked out of HomeFit, as happened to the owner on 2026-12-20. This change adds a reset by email.

## Starting Point

The app has sign-in, sign-up and sign-out only. Supabase can send a reset email, but its default link works only in the browser that asked for it and can be used up by an email scanner.

## Desired End State

"Forgot password?" on the sign-in page leads to an email. Its link works on any device: press Continue, set a new password, and you are signed in here and signed out elsewhere.

## Key Decisions Made

| Decision                 | Choice                                            | Why                                                                 |
| ------------------------ | ------------------------------------------------- | ------------------------------------------------------------------- |
| Link                     | Our own page with a token hash                    | Works on any device; needs an email provider for the hosted project |
| Opening the link         | A Continue button                                 | An email scanner that opens the link cannot use it up               |
| Answer to a request      | Same message, cookies and time (2 s) for everyone | Nothing reveals whether an address has an account                   |
| Who may set a password   | Only a session from a reset link, for one hour    | An unlocked browser is not enough to take over an account           |
| Invalid, expired or used | One message                                       | Supabase reports them identically                                   |

## Scope

**In scope:** five pages, three endpoints, the email template, tests, smoke steps, documentation, the list of hosted settings.

**Out of scope:** Supabase's default link, changing a password while signed in, new password rules, changes to sign-up or the dashboard.

## Architecture / Approach

Forgot password → email → `/auth/reset-link` (nothing used yet) → Continue → recovery session in cookies → `/auth/new-password` → `/auth/password-changed`. All steps are server redirects.

## Phases at a Glance

| Phase               | What it delivers                        | Key risk                             |
| ------------------- | --------------------------------------- | ------------------------------------ |
| 1. Server endpoints | Three endpoints with failure tests      | A difference that reveals an account |
| 2. Pages and forms  | Five pages and the sign-in link         | Wording                              |
| 3. Email and checks | Template, smoke with a real email, docs | CI now needs the test mailbox        |

**Prerequisites:** Docker for local Supabase. For production: an email provider.

## Open Risks & Assumptions

- Production reset does not work until the owner has set up SMTP and the template.
- A send that fails after 2 seconds, or only for known addresses, is visible only in the logs.
- The unused token appears in the page address, so Cloudflare's logs can contain it. It works once, for an hour.

## Success Criteria (Summary)

- A forgotten password can be replaced using only the mailbox, on any device.
- The answer is the same for known and unknown addresses.
- Every failed link or save says what happened and what to do next.
