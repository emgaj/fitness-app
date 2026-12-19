# Survey Integrity — Plan Brief

> Full plan: `context/changes/testing-survey-integrity/plan.md`
> Research: `context/changes/testing-survey-integrity/research.md`

## What & Why

Prove that survey answers are stored exactly as given, that a failed save is reported as a failure, and that invalid submissions change nothing. This is rollout Phase 3 of the test plan (risks #3 and #6). The research found five gaps, which this change also fixes.

## Starting Point

Normal saves work and the server refuses invalid submissions, but almost nothing tests this. The automated checks look only at the redirect, and some failures are unclear or look like success.

## Desired End State

A person reaches the dashboard only after a confirmed save. Any other result is explained in plain words. Saved trainers are not erased by accident, and the database refuses day lists that would break the week.

## Key Decisions Made

| Decision                            | Choice                                            | Why (1 sentence)                                                      | Source   |
| ----------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------- | -------- |
| Nested day lists                    | New database rule                                 | Only the database sees a write that bypasses the app                  | Plan     |
| Saving after answers failed to load | Keep the saved trainers unless the person chooses | Nothing is erased silently, and the form stays usable                 | Plan     |
| Entered answers after a failed save | Not kept                                          | The form then shows what is really stored, and the change stays small | Plan     |
| Failed-save message                 | Says the save could not be confirmed              | A timed-out save may still have been stored                           | Plan     |
| Outage during a save                | Own message: the survey was not saved             | The save was never attempted, so this is certain                      | Plan     |
| Signed out during a save            | Own message as well                               | A lost save must never be silent                                      | Plan     |
| Empty reply to a save               | Counts as a failure                               | Success requires the database to return the row                       | Research |
| Test tools                          | Existing ones only                                | Vitest, `smoke` and `rls-check` reach every case                      | Research |

The exact approved wording is in the plan under "Approved copy".

## Scope

**In scope:**

- Five fixes: save results, empty replies, outage and signed-out messages, kept trainers, database rule
- Unit and endpoint tests, read-back in `smoke`, new assertions in `rls-check`
- Test plan cookbook §6.5 and §6.6

**Out of scope:**

- Keeping entered answers after a failure
- Stricter database rules for goal, trainers, timezone or completion fields
- Browser tests, new tools, and making tests block the deploy

## Architecture / Approach

The middleware passes the result of its sign-in check to the endpoint. The endpoint counts a save as successful only when the row comes back. A hidden field tells it when the form did not know the saved trainers. Endpoint tests run the real code and fake only the HTTP responses; `smoke` and `rls-check` use a real local database.

## Phases at a Glance

| Phase                           | What it delivers                                        | Key risk                                           |
| ------------------------------- | ------------------------------------------------------- | -------------------------------------------------- |
| 1. Honest save results          | Clear messages and endpoint tests                       | A test file in `src/pages/` could become a route   |
| 2. Answer rules                 | Tests for every rule; trainers kept after a failed load | An ordinary "no trainer" save must not change      |
| 3. Database rule                | Migration for flat day lists, in its own commit         | It fails if production already has a nested row    |
| 4. Real-database proof and docs | Read-back in `smoke`, `rls-check` assertions, cookbook  | `smoke` depends on how the page embeds the answers |

**Prerequisites:** local Supabase running; the Supabase CLI linked and logged in for the release check.
**Estimated effort:** 4 phases, each with a short manual check.

## Open Risks & Assumptions

- You must apply the migration with `npm run db:push` before pushing it to `main`. Phases 1 and 2 can be released earlier.
- It is not known whether production has a nested row. If it does, the migration stops without changing anything.
- An Astro upgrade could change how the page embeds the answers. `smoke` would then fail with a clear message.

## Success Criteria (Summary)

- Saved answers read back exactly, and a refused submission leaves them unchanged.
- No failed or unconfirmed save ever leads to the dashboard or shows technical text.
- A direct write of nested days is refused.
