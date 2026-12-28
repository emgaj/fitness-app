# Four-Day Week — Plan Brief

> Full plan: `context/changes/four-day-week/plan.md`
> Research: `context/archive/2026-12-22-shorter-week-coaching-rules/research.md`

## What & Why

HomeFit accepts only five training days, so a person who trains four has to promise a day they will not keep, and their week is built on a wrong picture. This change lets them tick four days and get a week, a daily answer and free-day advice made for four (roadmap S-11).

## Starting Point

The coaching rules for four days are written and checked, with 10 examples that the app's tests still skip. The database, the survey, the coaching code and several lines of text allow or mention only five days.

## Desired End State

A person ticks four or five days in the same survey question. A four-day week holds two strength and two cardio sessions, two of them intense for people who are ready for it. On a free day, the app recommends rest once the week is full. Five-day people keep the same plan.

## Key Decisions Made

| Decision                      | Choice                                                                          | Why                                                             | Source   |
| ----------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------- | -------- |
| Content of the week           | Two strength, two cardio, two intense days                                      | Two strength sessions a week is the floor the evidence supports | Research |
| Extra session on a free day   | Not recommended once sessions done and still ahead reach four                   | The app must not grow the week on its own                       | Research |
| Changing days during the week | The new days apply at once, and sessions already done count                     | Works like every other survey change and needs no new data      | Plan     |
| How the survey asks           | One question; the person ticks four or five days                                | No extra step                                                   | Plan     |
| Rest reason for a full week   | "Your week already has as many sessions as you planned. Take today to recover." | True whether the sessions are done or still ahead               | Plan     |
| Survey and home page wording  | "four or five" (every line is listed in the plan)                               | Says what is allowed before anyone ticks a day                  | Plan     |
| Three days                    | Still refused                                                                   | It is the next roadmap item, S-12                               | Plan     |

## Scope

**In scope:**

- Database rule, coaching code, survey, approved wording, tests, documents and release

**Out of scope:**

- The three-day week
- A limit on sessions in the week in which someone changes their days
- A message that a shorter week gives less exercise
- Any change to the coaching rules

## Architecture / Approach

Work from the inside out: the database allows four days, the coaching code learns to plan them, and only then does the survey accept them. The coaching code is ported from the checked reference in `scripts/week-check.mjs`. The number of days is never stored on its own; it is the count of ticked days.

## Phases at a Glance

| Phase                                 | What it delivers                                              | Key risk                                                   |
| ------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| 1. Database accepts four or five days | A new rule for the number of days, checked locally            | A migration cannot simply be undone                        |
| 2. Coaching code plans four days      | The four-day week, light strength, the rest rule and its text | An accidental change for five-day people                   |
| 3. Survey and wording                 | Four or five days can be ticked; smoke and browser checks     | Form and server disagreeing about what is allowed          |
| 4. Documents and release              | Updated documents, production migration, release              | Order: the migration must reach production before the code |

**Prerequisites:** F-06 is done. Local Supabase runs, and the Supabase CLI is linked to production.
**Estimated effort:** Medium, four phases. Two stops need the owner: the production migration and the push to `main`.

## Open Risks & Assumptions

- In the week of the change, dropping one day leaves up to five sessions. Swapping days late in the week as well can lead to seven. Accepted.
- Once someone has saved four days, going back to the old version would break the plan for some of them. A fix forward is safer.
- Three of the 210 four-day choices can lose a strength session if the person follows every recommendation. The specification already accepts this.

## Success Criteria (Summary)

- A person with four training days gets the week the coaching rules describe, for every possible choice of days.
- A person with five training days keeps exactly the same plan.
- On a free day of a full week, a four-day person is advised to rest, for a reason that is true.
