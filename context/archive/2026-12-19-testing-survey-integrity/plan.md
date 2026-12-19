# Survey Integrity Implementation Plan

## Overview

Rollout Phase 3 of `context/foundation/test-plan.md`. Prove that survey answers are stored faithfully (risk #3) and that invalid submissions change nothing (risk #6), and fix the five gaps the research found:

- **A**: nested day lists written straight to the database give a broken week.
- **B**: saving after the saved answers failed to load erases the trainer choice.
- **C**: a failed save shows raw technical text.
- **D**: submitting during a sign-in outage leads to an unexplained sign-in page.
- **E**: an empty reply to the save counts as success.

## Current State Analysis

- `POST /api/survey` validates everything on the server and refused all eight invalid submissions tried. It has no Vitest tests.
- `saveSurveyAnswers` sends one UPDATE and asks for the row's id back. The endpoint looks only at `error`, so a reply with neither error nor row passes as saved (`src/pages/api/survey.ts:38-45`).
- The middleware knows whether the sign-in check failed, but keeps that to itself (`src/middleware.ts:32-58`).
- The database CHECK constraints ignore how an array is nested.
- `smoke` checks only redirects after a survey submission. `rls-check` writes its own payload, not the endpoint's.

## Desired End State

- The person reaches `/dashboard` after a save only when the database returned their row.
- Every failed save, outage and signed-out submission shows approved wording, never raw text.
- Saved trainers survive a save made after a failed load, unless the person chose something.
- The database refuses nested day lists.
- `npm test`, `npm run rls-check` and `npm run smoke` prove all of this, and test plan §6.5 explains how to repeat the pattern.

### Key Discoveries:

- A network failure and the 5-second limit both give `status: 0` and an empty `error.code`. The row may have been stored (research §3).
- `GET /survey` carries the stored answers as JSON in the form island's `props`, so `smoke` can read them back without new access (research §8).
- All 210 day choices the endpoint accepts give a valid week (research §5).
- The stored timezone is already kept when a submission has none (`src/lib/services/survey.ts:120-121`). The trainer fix follows the same pattern.

## What We're NOT Doing

- Keeping the answers the person just entered after a failed save. The form shows the stored answers.
- Restricting `goal`, trainer ids, timezone, `survey_version` or `survey_completed_at` in the database. Direct writes to these have no harmful effect today (research §6).
- Adding the nesting rule to `preferred_trainers`, where nesting is harmless.
- Changing what an ordinary form without a chosen trainer means: it still stores `no_preference`.
- Changing other existing messages, or which error wins when the page has both a save error and a load error.
- Component or browser tests, or a new test tool.
- Making tests block the production deploy (rollout Phase 4).

## Approved copy

Approved on 2026-12-19. Use it verbatim; any other wording needs approval first (`context/foundation/lessons.md`).

| When                                                 | Where shown    | Text                                                                                                      |
| ---------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------- |
| A save fails and it is unknown whether it was stored | `/survey`      | We couldn't confirm that your survey was saved. Check your answers below and save again.                  |
| A survey is submitted while the sign-in check fails  | `/auth/signin` | We couldn't check your sign-in, so your survey was not saved. Wait a moment, then open your survey again. |
| A survey is submitted by someone who is signed out   | `/auth/signin` | You're signed out, so your survey was not saved. Sign in, then fill it in again.                          |

The existing message for a missing profile (`PGRST116`) stays as it is.

## Implementation Approach

Fix behaviour first, next to the tests that prove it. Tests run the real endpoint, middleware and Supabase client, and fake only the HTTP responses (test plan §6.2). The migration stands alone in its commit. The last phase proves everything against a real local database and records the pattern.

Take expected values from `context/foundation/survey-spec.md` and the approved copy, never from `SurveyForm.tsx` or current output. For each new test, break the rule once, see the test fail, then restore it.

## Critical Implementation Details

- **Test file location**: Astro turns `.ts` files in `src/pages/` into routes unless the name starts with an underscore. Name the endpoint test `src/pages/api/_survey.test.ts`; Vitest's `src/**/*.test.ts` pattern still finds it.
- **Release order**: pushing to `main` deploys, and the pre-push check blocks while production lacks the migration. A human applies it with `npm run db:push` first. If a stored row is nested, adding the constraint fails and changes nothing; stop and ask, never edit the row.

## Phase 1: Honest save results

### Overview

Close gaps C, D and E, with endpoint tests.

### Changes Required:

#### 1. Approved messages

**File**: `src/lib/copy.ts`

**Intent**: Add the three approved messages next to `AUTH_CHECK_FAILED`.

**Contract**: Three exported string constants, text exactly as in "Approved copy".

#### 2. Result of the sign-in check

**File**: `src/middleware.ts`, `src/env.d.ts`

**Intent**: Let the endpoint tell an outage from a signed-out person. `/api/survey` stays out of `PROTECTED_ROUTES`, as documented there.

**Contract**: `App.Locals` gains `authCheckFailed: boolean`, set on every request before `next()` from the existing `checkFailed` value. Redirects for `/dashboard` and `/survey` do not change.

#### 3. Survey endpoint

**File**: `src/pages/api/survey.ts`

**Intent**: Explain every case in which the answers were not, or may not have been, stored.

**Contract**:

- No user: redirect to `/auth/signin?error=…` with the outage message when `authCheckFailed`, otherwise the signed-out message.
- Success means no error **and** a returned row. Only then redirect to `/dashboard`.
- `PGRST116` keeps its message. Every other failure, including a missing row without an error, uses the unconfirmed-save message. No client or database text reaches the URL.

#### 4. Shared fake session

**File**: `src/lib/services/testing/fake-session.ts` (new), `src/middleware.test.ts`

**Intent**: Move the session cookie helper out of the middleware test, so the endpoint test can use it too.

**Contract**: Test-only module exporting the fake user and `sessionCookie(expiresIn)`. Existing middleware assertions stay unchanged.

#### 5. Endpoint tests

**File**: `src/pages/api/_survey.test.ts` (new)

**Intent**: Prove that a failure is reported as a failure and a refusal writes nothing.

**Contract**: Each test asserts the exact redirect, the requests sent, and that `unexpected` is empty. Cases:

- A valid submission sends one UPDATE, filtered by the person's id, with exactly the expected answers, and goes to `/dashboard`.
- Failed save: 500, network failure, `AbortError`, empty 200 and empty 404 give the unconfirmed message; none gives `/dashboard`. `PGRST116` gives the profile message.
- An invalid submission, an unreadable body and a failed trainer list send no UPDATE.
- Through the real middleware: an outage (500, 429, network failure) and a signed-out person (no session, 401) give their own messages and send no database request.

### Success Criteria:

#### Automated Verification:

- Endpoint and middleware tests pass: `npx vitest run src/pages/api/_survey.test.ts src/middleware.test.ts`
- All tests pass: `npm test`
- Types and lint pass: `npx astro sync`, then `npx astro check` and `npm run lint`
- The build succeeds and has no route for the test file: `npm run build`

#### Manual Verification:

- With the local auth container stopped, saving a survey shows the outage message on the sign-in page
- After deleting the session cookies, saving a survey shows the signed-out message

**Implementation Note**: After automated verification passes, pause for human confirmation of the manual checks before the next phase. This applies to every phase.

---

## Phase 2: Answer rules

### Overview

Close gap B and cover every survey rule with unit tests.

### Changes Required:

#### 1. Page and form

**File**: `src/pages/survey.astro`, `src/components/survey/SurveyForm.tsx`

**Intent**: When the saved answers could not be loaded, tell the endpoint that the form does not know the saved trainers. Nothing visible changes.

**Contract**: The page passes a boolean prop, true only when loading the profile returned an error. The form then renders a hidden field `saved_trainers_unknown` with the value `true`; otherwise the field is absent.

#### 2. Survey service

**File**: `src/lib/services/survey.ts`, `src/types.ts`

**Intent**: Keep the stored trainers when the form did not know them and the person chose nothing. Correct the outdated comments that say an invalid timezone is saved as NULL, here and in `SurveyForm.tsx`.

**Contract**: `SurveySubmission.preferred_trainers` may be `null`, meaning "leave the stored value". `SurveyAnswers` does not change.

| Marker present | Submitted trainers         | Stored result      |
| -------------- | -------------------------- | ------------------ |
| No             | None, or unknown ids only  | `no_preference`    |
| Yes            | None, or unknown ids only  | Unchanged          |
| Either         | `no_preference` only       | `no_preference`    |
| Either         | At least one known trainer | The known trainers |

`saveSurveyAnswers` omits `preferred_trainers` from the UPDATE when it is `null`, as it does for `timezone`. For a person who never saved a survey the column stays NULL, which the dashboard already reads as no preference.

#### 3. Rule tests

**File**: `src/lib/services/survey.test.ts` (new)

**Intent**: Prove each rule of the survey spec on the server side, starting from one valid submission and changing one thing per test.

**Contract**: Cases:

- Every allowed value of each choice answer is accepted and returned unchanged.
- Each required answer missing, and each with an unknown value, is refused under its own field.
- Goals other than weight loss are refused.
- Training days: four, six, a repeated day and an unknown day are refused; unordered days are returned in week order.
- Intense days: one, three, a repeated day and a day outside the five are refused.
- `impact_allowed`: `false` is kept as `false`; anything except `true` and `false` is refused.
- Every row of the trainer table above, and the timezone rule, including that the UPDATE body has no key for a value that must be kept.
- All 210 accepted day choices give a week with five sessions on the chosen days.

### Success Criteria:

#### Automated Verification:

- Survey rule tests pass: `npx vitest run src/lib/services/survey.test.ts`
- All tests pass: `npm test`
- Types, lint and build pass: `npx astro check`, `npm run lint`, `npm run build`

#### Manual Verification:

- With a trainer saved, open `/survey` while the local database API container is stopped, start it again, fill in the required answers and save: the trainer is still selected afterwards
- In the normal form, unchecking every trainer and saving still stores "No preference"

---

## Phase 3: Database rule

### Overview

Close gap A at its source. The commit contains only the migration.

### Changes Required:

#### 1. Migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_require_flat_survey_days.sql` (new; current timestamp, later than the newest existing file)

**Intent**: Refuse nested `training_days` and `intense_days`, because the app cannot read days inside a nested list.

**Contract**: Two named CHECK constraints on `public.profiles`, `profiles_training_days_flat` and `profiles_intense_days_flat`. Each allows NULL, otherwise requires `array_ndims(...) = 1`. Existing constraints, grants and policies stay as they are. A comment explains why `cardinality` alone is not enough.

### Success Criteria:

#### Automated Verification:

- The migration applies to the local database: `npx supabase migration up --local`
- Generated types do not change: `npm run db:types`, then `git diff --exit-code src/db/database.types.ts`
- The isolation check still passes: `npm run rls-check`
- The release check is blocked and names only this migration: `npm run migration-check`

#### Manual Verification:

- A human has read the migration and confirms that its commit contains nothing else

---

## Phase 4: Real-database proof and docs

### Overview

Prove the results against local Supabase, then record the pattern.

### Changes Required:

#### 1. Read-back in the smoke test

**File**: `scripts/smoke.mjs`

**Intent**: Replace "the redirect looked right" with "the stored answers are right".

**Contract**: A helper reads the stored answers from the form's `props` in `GET /survey` and fails clearly if it cannot find them. Compare days regardless of order. `timezone` is not on the page and stays covered by unit tests. Steps, in order:

1. Save survey A, whose answers differ from the form's defaults and include a trainer: it reads back exactly.
2. Submit four training days together with a different, valid session length: refused, and A still reads back.
3. Save A's answers without trainers but with `saved_trainers_unknown`: A's trainer is still stored.
4. Save survey B, which differs from A in every answer except the goal: B reads back exactly.

Both surveys include today as a training day, so the existing dashboard steps keep working. Failure output names the answers that differ.

#### 2. Database rule assertions

**File**: `scripts/rls-check.mjs`

**Intent**: Prove that a direct write cannot store nested or repeated days, and that a refused write changes nothing.

**Contract**: In `checkSurveyConstraints`, expect violations of the two new constraints for nested training days and nested intense days, and of the existing constraints for repeated days. Store a known valid row first and read it back unchanged after the refusals.

#### 3. Test plan and agent guide

**File**: `context/foundation/test-plan.md`, `context/foundation/survey-spec.md`, `AGENTS.md`

**Intent**: Make the pattern reusable and keep the descriptions current.

**Contract**:

- §6.5: location and naming (including the underscore rule), reference tests, run commands, and steps for failed saves, refused submissions and read-back.
- §6.6: Phase 3 notes with what shipped and the known gaps: entered answers are not kept after a failure; owners can still write other values to their own row directly; a save and a load error together show only the save error.
- §4: refresh the Vitest file counts and the endpoint row.
- `survey-spec.md`, Data contract: the day lists must be flat.
- `AGENTS.md`: the `smoke` and `rls-check` descriptions, only where they changed.

### Success Criteria:

#### Automated Verification:

- The isolation check passes with the new assertions: `npm run rls-check`
- The smoke test passes against a production preview: `npm run build`, `npm run preview`, then `BASE_URL=http://localhost:4321 npm run smoke`
- The smoke test fails when the save temporarily skips one answer, and passes again once restored
- All tests and checks pass: `npm test`, `npm run lint`, `npx astro check`
- Documents are formatted: `npx prettier --check` on the changed Markdown files

#### Manual Verification:

- §6.5 is clear enough to follow for a new endpoint
- A human has applied the migration with `npm run db:push`, and `npm run migration-check` passes, before anything that contains it is pushed to `main`

---

## Testing Strategy

### Unit Tests:

- Survey rules, the trainer table and the timezone rule as plain functions.
- The real endpoint with faked HTTP responses, alone and behind the real middleware.

### Integration Tests:

- `smoke`: the app's own save, read back from the database.
- `rls-check`: what the database refuses when the form and endpoint are bypassed.

### Manual Testing Steps:

1. Sign in locally and save a survey with a trainer.
2. Stop the local auth container, change an answer and save. Check the outage message, then start the container again.
3. Delete the session cookies on an open survey page and save. Check the signed-out message.
4. Stop the database API container, open `/survey`, start the container again, complete the form and save. Check that the trainer is kept.

A failed save itself is hard to cause by hand, because the trainer list is read first from the same service. The endpoint tests cover it.

## Performance Considerations

None. No request is added to the app.

## Migration Notes

- The migration only adds constraints. Current code already satisfies them, so phases 1 and 2 may be released before it.
- Adding a constraint checks the existing rows. If one is nested, the migration fails as a whole and production stays as it was.
- To undo it, add another migration that drops the two constraints.

## References

- Related research: `context/changes/testing-survey-integrity/research.md`
- Test patterns: `context/foundation/test-plan.md` §6.2, §6.4
- Survey rules: `context/foundation/survey-spec.md`
- Similar tests: `src/middleware.test.ts`, `src/lib/services/get-today.test.ts`
- Keeping a stored value: `src/lib/services/survey.ts:120-121`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Honest save results

#### Automated

- [x] 1.1 Endpoint and middleware tests pass: `npx vitest run src/pages/api/_survey.test.ts src/middleware.test.ts` — 4abed17
- [x] 1.2 All tests pass: `npm test` — 4abed17
- [x] 1.3 Types and lint pass: `npx astro sync`, then `npx astro check` and `npm run lint` — 4abed17
- [x] 1.4 The build succeeds and has no route for the test file: `npm run build` — 4abed17

#### Manual

- [x] 1.5 With the local auth container stopped, saving a survey shows the outage message on the sign-in page — 4abed17
- [x] 1.6 After deleting the session cookies, saving a survey shows the signed-out message — 4abed17

### Phase 2: Answer rules

#### Automated

- [x] 2.1 Survey rule tests pass: `npx vitest run src/lib/services/survey.test.ts` — 1cae388
- [x] 2.2 All tests pass: `npm test` — 1cae388
- [x] 2.3 Types, lint and build pass: `npx astro check`, `npm run lint`, `npm run build` — 1cae388

#### Manual

- [x] 2.4 With a trainer saved, open `/survey` while the local database API container is stopped, start it again, fill in the required answers and save: the trainer is still selected afterwards — 1cae388
- [x] 2.5 In the normal form, unchecking every trainer and saving still stores "No preference" — 1cae388

### Phase 3: Database rule

#### Automated

- [x] 3.1 The migration applies to the local database: `npx supabase migration up --local` — 73868b2
- [x] 3.2 Generated types do not change: `npm run db:types`, then `git diff --exit-code src/db/database.types.ts` — 73868b2
- [x] 3.3 The isolation check still passes: `npm run rls-check` — 73868b2
- [x] 3.4 The release check is blocked and names only this migration: `npm run migration-check` — 73868b2

#### Manual

- [x] 3.5 A human has read the migration and confirms that its commit contains nothing else — 73868b2

### Phase 4: Real-database proof and docs

#### Automated

- [x] 4.1 The isolation check passes with the new assertions: `npm run rls-check` — 5bc0172
- [x] 4.2 The smoke test passes against a production preview: `npm run build`, `npm run preview`, then `BASE_URL=http://localhost:4321 npm run smoke` — 5bc0172
- [x] 4.3 The smoke test fails when the save temporarily skips one answer, and passes again once restored — 5bc0172
- [x] 4.4 All tests and checks pass: `npm test`, `npm run lint`, `npx astro check` — 5bc0172
- [x] 4.5 Documents are formatted: `npx prettier --check` on the changed Markdown files — 5bc0172

#### Manual

- [x] 4.6 §6.5 is clear enough to follow for a new endpoint — 5bc0172
- [x] 4.7 A human has applied the migration with `npm run db:push`, and `npm run migration-check` passes, before anything that contains it is pushed to `main` — 5bc0172
