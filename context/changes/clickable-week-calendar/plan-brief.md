# Plan Brief: Clickable week calendar (S-09)

Full plan: [plan.md](plan.md)

## What and why

Today a person logs their own workout by unfolding a form and choosing the day in a dropdown. S-09 makes the "This week" calendar the way in. Clicking today or a recent day opens the form for that day, to log, change or remove its workout. Clicking a future day shows what is planned, read-only. Today is selected by default, and the selected day is plain to see (the owner's notes from S-08).

## Starting point

- The calendar (`WeekStrip.astro`) is static, Monday to Sunday.
- The form (`OwnWorkout.astro`) is a script-free `<details>` with a day `<select>` covering today and six days back. "Your logged workouts" lists entries with Remove.
- `POST /api/own-workout` already enforces the six-day window. Nothing in the services or API needs to change.
- Smoke reads the dropdown's 7 options, so it changes with the form.
- Five S-08 review fixes are open in the same files.

## Key decisions (chosen by the agent, as the owner asked; change any before Phase 3)

| Decision                    | Choice                                                                   |
| --------------------------- | ------------------------------------------------------------------------ |
| How a click selects a day   | A link to `/dashboard?day=…#log`, rendered on the server, with no script |
| Last week's loggable days   | An "Earlier" row of day links in the form (all six on a Monday)          |
| Future day                  | A read-only line: the day and its planned slot, or Rest                  |
| Previous-session question   | Stays where it is                                                        |
| "Your logged workouts" list | Removed; every day is reached from its own link                          |
| S-08 review fixes           | First phase: F1, F2, F3, F5, plus the F4 contrast measurement            |
| Browser walk                | One walk at 360 px: click yesterday, log, see Done                       |

## Phases

1. **S-08 review fixes.** Shared class strings, "Today" as the h1, a phone walk that catches cut-off content, and smoke checking `rel`. No new copy.
2. **Mockup and wording.** The owner approves both before any build (lessons.md).
3. **Clickable calendar.** Day links, server-side selection, the day's form and the future-day line. Smoke is updated in the same commit.
4. **Walk, docs and release.** A calendar walk at 360 px, a test-plan risk row, AGENTS.md, the roadmap's unknowns answered, then CI, the owner's approval and the push to main.

## Not doing

No React island, no script, and no change to services, the API, the database or types. No logging for future days or for days older than six. The previous-session question does not move. No layout snapshots.

## Risks

- Smoke's form reader is strict, so it must change in the same commit and be just as strict.
- `?day=` is user input: it is validated on the server only and falls back to today.
- Each selection is a page load. That is acceptable, because saving already is one.

Prerequisites: S-08 is released and archived (done). Estimated effort: 4 phases, similar to S-08.
