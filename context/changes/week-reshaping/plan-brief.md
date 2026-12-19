# Week Reshaping — Plan Brief

> Full plan: `context/changes/week-reshaping/plan.md`

## What & Why

People can log their own workout, and the rest of their week changes to account for it. The PRD calls this the test of the product: a plan that never reacts to what actually happened has not proven anything.

The change combines roadmap items S-04 and S-05. Under the coaching spec, yes/no answers never change the current week, so S-04 alone would have had almost no visible effect.

## Starting Point

The dashboard shows today's videos from a fixed weekly template and asks whether the previous session happened. Nothing reacts to the answer. The reshaping rules exist in the coaching spec, its fixtures and a reference script, but not in the app.

## Desired End State

Someone who logs strength for yesterday sees today's strength session become cardio, with a short line saying the plan was adjusted. A reload shows the same plan, and removing the entry brings the original back. After a long run of training days the app advises rest, says why, and still offers light videos.

## Key Decisions Made

| Decision           | Choice                                            | Why                                                     |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------- |
| Scope              | S-04 and S-05 together                            | Own workouts are what makes the week change             |
| Log window         | Today and the previous 6 days                     | Sunday's workout must count on Monday                   |
| Same day           | Own workout replaces the proposed session         | Follows the spec and keeps one session per day          |
| Correction         | Replace or remove                                 | A mistake must not leave the week wrongly reshaped      |
| Today logged       | Logged workout and next session instead of videos | Today is done; the app does not push a second session   |
| Explanation        | One general line                                  | An unexplained change looks like a bug                  |
| Week number        | Calculated, applied at once                       | A late answer still counts, and nothing extra is stored |
| Answered "No"      | Breaks a run of consecutive days                  | Never advises rest because of a skipped session         |
| Unreadable history | Stored videos or the load error, no week strip    | A guessed plan would be misleading                      |

## Scope

**In scope:**

- The counterbalancing map, recompute and progression week
- Logging, replacing and removing an own workout
- Advised rest on a training day
- A small amendment to the coaching spec

**Out of scope:**

- Moved and one-off sessions, and recommendations on unplanned days (S-06)
- Two sessions on one day
- A separate explanation for each rule

## Architecture / Approach

Pure functions, ported from the reference script and locked to the fixtures, calculate the week from the survey and the recorded history. The history comes from confirmed proposals and a new `own_workouts` table. Only today's videos are stored, as now, and they are rebuilt when today's session changes. The form is plain HTML that posts and redirects.

## Phases at a Glance

| Phase                   | What it delivers                                 | Key risk                                           |
| ----------------------- | ------------------------------------------------ | -------------------------------------------------- |
| 1. Coaching engine      | The rules as tested pure functions               | The port differs from the spec in an untested case |
| 2. Database             | `own_workouts` and a stored rest reason          | First table whose owners can delete rows           |
| 3. Logging endpoint     | Save, replace and remove                         | Reporting a failed change as done                  |
| 4. Dashboard data       | The week built from recorded sessions            | Today's plan now depends on more reads             |
| 5. Dashboard UI         | Form, new states and smoke test                  | Too much on a phone screen                         |
| 6. Release and handover | Production, docs, and S-05 closed in the roadmap | Migration must reach production before the code    |

**Prerequisites:** S-03 is live, local Supabase runs, and you can approve the production migration and the push to `main`.
**Estimated effort:** six phases, with a pause for checks after each one.

## Open Risks & Assumptions

- People with confirmed sessions may move to a higher week number when this ships, which can unlock intense sessions.
- A late entry or answer can change today's videos after they were shown. This was accepted.
- Someone who does both the proposed session and their own workout on one day can record only one.

## Success Criteria (Summary)

- Logging a workout changes the current or coming days as the coaching spec says, and a reload shows the same plan.
- Past days never change, except the one that was logged.
- A failed save or an unreadable history never looks like success or produces a guessed plan.
