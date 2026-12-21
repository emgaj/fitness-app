# Clickable week calendar wording (S-09)

Every string the clickable calendar adds, changes or removes on the dashboard. Everything else stays as approved for S-08 (`context/archive/2026-12-20-dashboard-redesign/copy.md`). The mockup that shows each string in place: `mockups/calendar.html`.

Status: **approved by the owner on 2026-12-21, as proposed.**

## New

| Where                                    | Text                                                                 | Notes                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Week, today's day                        | Today                                                                | A small label on today's day, shown whether or not today is selected. With the pink, it marks today without relying on colour. The link also carries `aria-current="date"`.                                                                                           |
| Week, the selected day (not today)       | Selected                                                             | A small label on the selected day, next to its raspberry outline. The link also carries `aria-current="true"`. Not shown on today, which carries "Today" instead.                                                                                                     |
| Week, each day's link (accessible name)  | {Mon…Sun} {slot line or Rest} [Done / No session] [Today] [Selected] | No new words: the link's name is the day's visible text, as it reads now, plus the two labels above.                                                                                                                                                                  |
| Log your own workout, top                | To log another day, choose it in the week above.                     | Points from the form to the calendar, which replaces the day dropdown.                                                                                                                                                                                                |
| Week, last week's days                   | Last week                                                            | A small label over the one or two days before today that fall in last week (two on a Monday, one on a Tuesday, none from Wednesday). A dashed line separates them from this week. On wide screens they sit in their own weekday columns, the same row, before Monday. |
| Last week's days, each link              | Sat / Sun (visible); screen reader: "{Sat/Sun}, last week"           | The visible text is the existing short weekday, the slot line or Rest, and Done / No session, as for this week's past days. ", last week" is read by screen readers only.                                                                                             |
| Form heading, a selected day you can log | Today / {Weekday} / {Weekday}, last week                             | E.g. "Today", "Tuesday", "Sunday, last week". Sits right under "Log your own workout", so it names the day only. Focus lands here after a day is chosen.                                                                                                              |
| Form, a day that already has a workout   | You logged: {slot line}.                                             | Reused from "Done for today" (approved). Shown under the heading, above the pre-checked type and intensity.                                                                                                                                                           |
| Future day, heading                      | {Weekday}                                                            | E.g. "Friday".                                                                                                                                                                                                                                                        |
| Future day, line                         | Planned: {slot line}. / Planned: Rest.                               | E.g. "Planned: Cardio · moderate." Read-only, no form.                                                                                                                                                                                                                |

## Changed

| Text                                               | Was                                          | Now                                                                                                                                                                                                                          |
| -------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Remove (screen reader: Remove {Weekday}'s workout) | One Remove per row in "Your logged workouts" | One Remove beside "Save workout", only when the selected day has a workout. Wording unchanged; the screen-reader name still uses the weekday name, also for today and for last week's days (e.g. "Remove Sunday's workout"). |

## Removed

| Text                                        | Was                                                 | Why                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Day                                         | Label of the day dropdown in "Log your own workout" | The calendar replaces the dropdown. Last week's days more than two days back are no longer offered on the dashboard. |
| Today / weekday names (as dropdown options) | Options of the day dropdown                         | Same. "Today" and the weekday names return as the form heading.                                                      |
| Your logged workouts                        | Heading of the list under the form                  | Each day's workout is changed or removed from that day.                                                              |
| {Weekday}: {slot line}                      | Each row of that list                               | Same.                                                                                                                |

## Dropped from the first proposal

- The "Earlier" row and its strings: the owner chose to log only the days the calendar shows.
- The future day's second line, "You can log workouts for today and the last 6 days.": the dashboard now offers fewer days than that, so the line would mislead.

## Unchanged

Everything else in the S-08 list, including: This week; Mon … Sun; the slot line; Rest; Done; No session; Log your own workout; Type; Cardio / Strength; Intensity; Light / Moderate / Intense; the two-sentence hint; Save workout; Remove; and every `?error=` message.

## Approval

- [x] Owner approves this list: 2026-12-21, no changes.
