# Session Confirmation — Plan Brief

> Full plan: `context/changes/session-confirmation/plan.md`

## What & Why

The dashboard asks whether the previous session happened and stores the answer (roadmap S-03, FR-008, FR-011). The app cannot see whether a workout took place, and nobody returns right after training, so the question comes on the next visit. S-04 needs these answers before the plan can adapt to what a person really did.

## Starting Point

The dashboard stores one proposal row per training day on which the app was opened. Nothing records whether the session happened. People can still rewrite their own old proposal rows through the API, which makes those rows a weak basis for S-04.

## Desired End State

A person who opens the app after a training day sees "Did you do Tuesday's session?" above today's plan. They answer with one tap and can correct it. The week strip shows `Done` or `No session` on past training days. Today's plan never waits for the answer and does not change because of it yet.

## Key Decisions Made

| Decision                 | Choice                                            | Why (1 sentence)                                          |
| ------------------------ | ------------------------------------------------- | --------------------------------------------------------- |
| Which day                | Only the latest proposed day before today         | One quick question, matching "the previous session"       |
| Days not opened          | Not asked about                                   | The app proposed nothing that day                         |
| Same day                 | Question appears from the next day                | Nobody is asked before they have trained                  |
| Look-back                | Up to 6 days, across Sunday to Monday             | A weekday name stays unambiguous                          |
| Correction               | While that day is still the latest                | A wrong tap can be fixed, and only one day is editable    |
| Placement                | Above today's plan, without blocking it           | Keeps the "start now" promise                             |
| Progression week         | Left to S-04, with a roadmap note                 | This change only records facts                            |
| Storage                  | New answers table, plus a freeze on old proposals | Type and intensity keep one source that no longer changes |
| Past sessions can't load | Today's plan still shows, with a message          | A side read must not cause a dead end                     |
| Wording                  | Approved in full                                  | `lessons.md` requires approval for all new text           |

## Scope

**In scope:**

- The question, the answer and its correction
- Marks for past days in the week strip
- The new table, the freeze on proposals and the isolation checks
- Unit, endpoint and smoke tests
- Release, docs and roadmap notes for S-04

**Out of scope:**

- Any change to the plan or today's pick (S-04)
- Own workouts (S-05), moved and one-off sessions (S-06)
- Which of the three videos was done
- Marking today's session as done on the same day
- History beyond the current week

## Architecture / Approach

`session_confirmations` holds one yes/no per person per date and points to that day's `day_proposals` row. Pure functions choose the day to ask about and the marks. The dashboard and `POST /api/session-confirmation` share the first one, so an old browser tab cannot answer for the wrong day. The question is a plain HTML form that works without JavaScript.

## Phases at a Glance

| Phase                   | What it delivers                         | Key risk                                                               |
| ----------------------- | ---------------------------------------- | ---------------------------------------------------------------------- |
| 1. Schema               | Answers table, freeze, isolation checks  | The freeze could hide a broken ownership check if test dates are wrong |
| 2. Service and endpoint | Rules, dashboard data, saving, tests     | Reporting an answer as saved when it was not                           |
| 3. Dashboard            | Question, correction, marks, smoke steps | The week strip is tight on a phone                                     |
| 4. Release and handover | Production migration, docs, S-04 notes   | Code must not go live before the migration                             |

**Prerequisites:** S-02 is live (done). Local Supabase for phases 1 and 3. A linked, logged-in Supabase CLI for phase 4.
**Estimated effort:** Four phases, each ending with a check by you. You run the production migration and approve the release.

## Open Risks & Assumptions

- A session is lost from the balance if the person does not answer before a newer session replaces it.
- Editing the survey removes `No session` from earlier days that week on which the app was not opened, because the app no longer knows what was planned.
- Proposals from yesterday to tomorrow (UTC) stay editable by their owner, because time zones differ.
- Less active people stay at week-1 intensity until S-04 ships.

## Success Criteria (Summary)

- On the next visit, a person can answer, correct the answer, and find it after a reload.
- Past training days without a session are visible, and today's plan is always there.
- A failed save is never shown as saved, and nobody can reach another person's answers.
