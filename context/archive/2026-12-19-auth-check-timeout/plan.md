# Auth Check Timeout Implementation Plan

## Overview

Every page waits for Supabase Auth without a limit. Give the sign-in check, sign-out and the sign-in form a 5-second limit, and explain the failure with approved wording.

## Current State Analysis

See `research.md`. `POST /api/survey` took 60 s with the local auth container stopped, and an expired session adds a retry loop of up to 30 s.

## Desired End State

- `/dashboard`, `/survey` and `/api/survey` answer within about 5 s when Auth hangs, with the outage messages they already have. Public pages load, as signed out.
- The same holds for an expired session, whether Auth hangs, is unreachable or answers 5xx.
- The session cookie is not changed by a check that was given up.

### Decisions (user, 2026-12-19)

- Limit: **5 seconds**, the same as database requests, for the whole check.
- Sign-in form: same limit. On a timeout, network failure or 5xx it shows: "We couldn't sign you in. Wait a moment, then try again."
- Sign-up is unchanged.

## What We're NOT Doing

- Limiting sign-up, or changing its messages.
- Verifying sessions locally instead of asking Auth.
- Fixing sign-out when an expired session cannot be refreshed: the cookie stays and the person is not told.
- Limiting database bodies that stall (test plan §6.6).
- Editing `context/foundation/test-plan.md`; another change is working on it. The §6.6 update is handed over.

## Implementation Approach

One deadline in the middleware covers `getUser()`, retries included. When it passes, the middleware continues with a retryable auth error, and aborts a signal that the client's `fetch` uses for `/user` and refresh requests.

## Critical Implementation Details

- **State sequencing**: the client's retry loop keeps running after the deadline. Once the signal is aborted, no further refresh may be sent: its new token could no longer reach the browser.
- **Timing & lifecycle**: the overall sign-out limit must end slightly later than the limit on its request, because the client clears the cookie only after that request has failed.

## Phase 1: Limit the sign-in check and sign-out

### Changes Required:

#### 1. Client limits

**File**: `src/lib/supabase.ts`

**Intent**: Limit auth requests, except sign-up.

**Contract**: exports `AUTH_TIMEOUT_MS` and `withTimeout(work, ms, onTimeout)`. `createClient` takes an optional `authCheckSignal`, which governs `/user` and refresh requests. Other auth requests get 5 s each.

#### 2. Callers

**Files**: `src/middleware.ts`, `src/pages/api/auth/signout.ts`

**Intent**: Put the deadline around `getUser()` and around sign-out.

**Contract**: a check that runs out of time sets `locals.authCheckFailed`.

#### 3. Tests

**File**: `src/auth-timeout.test.ts` (new, because another change is working on the survey tests)

**Contract**: a hanging fetch and fake timers prove the limit on the three routes, for a valid and an expired session; that no cookie is written; and that no refresh is sent after the deadline.

### Success Criteria:

#### Automated Verification:

- Tests pass: `npm test`
- Lint passes: `npm run lint`
- Type check passes: `npx astro check`

#### Manual Verification:

- Through a proxy that never answers auth requests, the running app answers the three routes in about 5 s and keeps the cookie

## Phase 2: Limit the sign-in form

### Changes Required:

#### 1. Message

**Files**: `src/lib/copy.ts`, `src/pages/api/auth/signin.ts`

**Intent**: Show the approved message when Auth could not answer. A rejected password keeps its current text.

#### 2. Documentation

**File**: `AGENTS.md`

**Intent**: Record the limit next to the database one.

### Success Criteria:

#### Automated Verification:

- Sign-in tests cover a hang, a network failure, a 5xx and a wrong password: `npm test`
- Lint passes: `npm run lint`
- Type check passes: `npx astro check`

## Measured on workerd (2026-12-19)

Through a local proxy that never answers auth requests: `/dashboard`, `/survey`, `/api/survey` and `/` answered in 5.1 s with a valid and with an expired session, set no cookie, and sent no auth request afterwards. Both sessions worked again once Auth answered. Sign-in took 5.1 s without a session. Sign-out took 10.1 s (valid) and 10.6 s (expired), because the middleware's check runs first.

## References

- Research: `context/changes/auth-check-timeout/research.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles.

### Phase 1: Limit the sign-in check and sign-out

#### Automated

- [x] 1.1 Tests pass — 46901b7
- [x] 1.2 Lint passes — 46901b7
- [x] 1.3 Type check passes — 46901b7

#### Manual

- [x] 1.4 Through a proxy that never answers auth requests, the running app answers the three routes in about 5 s and keeps the cookie — 46901b7

### Phase 2: Limit the sign-in form

#### Automated

- [x] 2.1 Sign-in tests cover a hang, a network failure, a 5xx and a wrong password — 46901b7
- [x] 2.2 Lint passes — 46901b7
- [x] 2.3 Type check passes — 46901b7
