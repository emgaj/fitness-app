# Testing Today's Answer — Plan Brief

> Full plan: `context/changes/testing-todays-answer/plan.md`
> Research: `context/changes/testing-todays-answer/research.md`

## What & Why

This is Phase 1 of the test rollout. It proves that every time a person opens the app they get a correct, stable plan or a clear message, even when data is missing or Supabase fails. Four small behaviour fixes ship with the tests.

## Starting Point

The pick logic is mostly sound, but the code that loads today's plan has almost no automated tests. An auth outage looks like being signed out, and database failures take about 7 seconds to show.

## Desired End State

Picks are kept or rebuilt by tested rules, and the label always matches the videos. During an outage, people quickly see a message that says what happened. The smoke test checks real picks on every day of the week.

## Key Decisions Made

| Decision                 | Choice                                         | Why                                                               | Source   |
| ------------------------ | ---------------------------------------------- | ----------------------------------------------------------------- | -------- |
| How to fake failures     | Real Supabase client, faked HTTP response      | The real client still turns failures into errors                  | Research |
| Row decision             | Pure, unit-tested helper                       | This untested decision already hid one bug                        | Research |
| Auth outage              | Explain it on the sign-in page                 | People should not be told they are signed out when they are not   | Plan     |
| Slow database failures   | No retries, 5 s timeout per request            | People see the error quickly; 2 s could cut off healthy saves     | Plan     |
| Slow auth refresh (25 s) | Known gap                                      | Giving up mid-refresh can lose a renewed session                  | Plan     |
| Label race               | Show the load error if the stored slot differs | Label and videos can never disagree                               | Plan     |
| Video re-tagged today    | Rebuild today's picks                          | Same rule as for retired videos                                   | Plan     |
| No-repeat wording        | Clarify the PRD to match approved rule Q5      | PRD, code and tests then agree                                    | Plan     |
| Dashboard error markup   | Check by hand once                             | A failing proxy in CI costs more than a one-line mapping deserves | Plan     |

Approved sign-in message: `We couldn't check your sign-in. Wait a moment, then open your dashboard again.`

## Scope

**In scope:**

- Tests for the row decision, loading today's plan, the sign-in middleware and the database client
- The four fixes: auth message, database limits, label race, re-tagged videos
- Smoke improvements, the PRD line, test-plan cookbook §6.1 and §6.2, and `AGENTS.md`

**Out of scope:**

- Shortening the 25 s auth wait
- Survey saves during an outage (rollout Phase 3)
- Rebuilding when a video becomes high-impact during the day
- New dependencies, browser tests, migrations and CI changes

## Architecture / Approach

Work outwards from the rule: pure decision, then `getToday`, then the middleware and client, then the running app. Tests replace only the network response. Expected values come from the approved rules, not from current output.

## Phases at a Glance

| Phase                        | What it delivers                                          | Key risk                                        |
| ---------------------------- | --------------------------------------------------------- | ----------------------------------------------- |
| 1. Row decision              | Tested create/keep/rebuild helper and the re-tagging rule | Expected values copied from the code            |
| 2. Today's answer end to end | Every failure and path of `getToday`; label race fixed    | A broken fake looks like a passing failure test |
| 3. Outages                   | Auth message, no retries, 5 s timeout                     | The client setting affects every page           |
| 4. Smoke, docs and cookbook  | Training day every run, three links checked, docs updated | A run that crosses midnight in Warsaw can fail  |

**Prerequisites:** local Supabase running for Phases 3 and 4.
**Estimated effort:** one implementation session per phase, with a manual check after each.

## Open Risks & Assumptions

- Without retries, a brief database blip shows an error that was hidden before.
- A timed-out save may still have been stored. Saving the survey again is safe.
- Tests run in Node, not in the Worker runtime. Smoke covers the Worker.
- Pushing to `main` deploys these changes to production.

## Success Criteria (Summary)

- No failure leaves a person with a blank page or a misleading answer on the dashboard.
- Picks stay the same on reload, change only when a rule says so, and always match the label.
- `npm test` and `npm run smoke` pass on any day of the week.
