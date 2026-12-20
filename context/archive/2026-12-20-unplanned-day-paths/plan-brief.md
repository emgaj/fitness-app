# Unplanned Day Paths — Plan Brief

> Full plan: `context/changes/unplanned-day-paths/plan.md`

## What & Why

On a day the person did not plan to train, the dashboard today only says "Rest day". This change recommends one of three paths (move a later session to today, do an extra session, or rest) and keeps the others open. It is S-06, the last must-have slice of the first milestone.

## Starting Point

The coaching spec already decides which path to recommend, and a checker proves those rules. The app has none of them: it knows only planned sessions and own workouts, and it cannot store a chosen path or free a planned day.

## Desired End State

On an unplanned day the person sees one recommended path with its reason or session, and the alternatives below it. After choosing a move or an extra session they get videos, the coming days adapt at once, and they can undo it the same day. The next visit asks whether the session happened.

## Key Decisions Made

| Decision          | Choice                                                                  | Why                                                              |
| ----------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Counts when       | At once for the plan; confirmed by the next visit's question            | Same habit as planned sessions                                   |
| Skipped move      | After a "no", the source day is planned again                           | A session that never happened should not be lost                 |
| Unanswered choice | Not recorded once a newer day is asked about, so the source day returns | One rule for every unanswered day                                |
| Own workout       | Replaces the chosen session and cancels the move                        | Matches how a logged workout replaces a proposal today           |
| Undo              | Until the end of the same day                                           | A wrong tap should cost nothing                                  |
| Movable sessions  | One, chosen by the rules; if none is safe, the app says why             | The app leads and never breaks recovery rules                    |
| Videos            | Only after choosing                                                     | Every stored proposal is a path the person chose                 |
| Rest              | No button, nothing stored                                               | It would change nothing in the plan                              |
| Released day      | Shows "Rest"                                                            | The PRD says it behaves like any unplanned day                   |
| Storage           | Two columns on `day_proposals`, with a narrow delete for undo           | The question, videos and week strip keep working from one record |

## Scope

**In scope:**

- The recommendation, choosing, undoing, and the effect on the rest of the week
- One additive migration, a new endpoint, and the approved wording
- Spec version 4 with the decisions above

**Out of scope:**

- Choosing among several movable sessions, or moving against the recovery rules
- Moves between weeks, choices for other days, two sessions on one day
- A stored rest choice and a "Moved to" label in the week strip

## Architecture / Approach

Pure coaching rules, locked to the spec's fixtures, decide the paths. A chosen path is today's `day_proposals` row with an origin and, for a move, its source day. Whether the source day is free is derived from the counted sessions, so cancelling a move needs no stored state. The dashboard and the endpoint share one derivation, so the endpoint accepts only what the dashboard would offer.

## Phases at a Glance

| Phase             | What it delivers                                     | Key risk                                                    |
| ----------------- | ---------------------------------------------------- | ----------------------------------------------------------- |
| 1. Coaching rules | Moves, extra sessions, released days, recommendation | A released day still counted as planned in one of the rules |
| 2. Database       | Origin, source day, limited delete, isolation checks | A delete policy that allows more than undo                  |
| 3. Dashboard data | Paths and chosen sessions from stored data           | A stale choice deciding its own validity                    |
| 4. Endpoint       | Choose and undo                                      | Accepting an offer that has changed                         |
| 5. Dashboard UI   | The three paths and the chosen session               | Alternatives competing with the recommendation              |
| 6. Release        | Smoke steps, docs, production migration and release  | Code reaching production before the migration               |

**Prerequisites:** S-04 and the coaching spec, both done. Local Supabase for Phases 2, 5 and 6. Your approval for the production migration and for the push to `main`.
**Estimated effort:** One implementation session per phase, six in total.

## Open Risks & Assumptions

- A person who does a moved session but ignores the question sees the source day return, until they log the workout.
- A day that became unplanned after its planned session was shown can still be asked about the next day. This already happens after a survey edit.
- After a rollback, the previous version ignores moves until the new one is back. No data is lost.

## Success Criteria (Summary)

- On any unplanned day, exactly one path is recommended, with a reason when it is rest.
- A move keeps the week at five sessions, and an extra session adds one without using a planned day.
- The choice survives a reload, can be undone, and never reaches another person's data.
