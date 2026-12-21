# Log, change and remove a workout by clicking a day in the week calendar — Implementation Plan

## Overview

Make every day in the dashboard's "This week" calendar a control. Clicking today or one of the six days before it opens "Log your own workout" for that day, so the person can log, change or remove the workout there. Clicking a future day shows what is planned for it, read-only. The calendar replaces the day dropdown. Today is selected by default, and the selected day is plain to see. The S-08 review fixes that touch the same files land first.

## Current State Analysis

- `src/components/today/WeekStrip.astro` renders Monday to Sunday as an `<ol>` with `aria-current="date"` on today. Nothing in it is interactive. Its props are weekdays only (`week`, `today: Weekday`, `past`), with no dates (WeekStrip.astro:10-14).
- `src/components/today/OwnWorkout.astro` is a script-free `<details>` form. A `<select name="local_date">` lists Today plus the six previous weekdays (`SESSION_LOOKBACK_DAYS = 6`, session-confirmation.ts:19), newest first, with Today as the default (OwnWorkout.astro:20-24, :64-75). The type and intensity radio pills follow. "Your logged workouts" lists `past.entries`, each with its own Remove form (:100-126).
- `POST /api/own-workout` takes `action` (save/remove), `local_date`, `type`, `intensity`. It refuses dates outside today-6..today (`isLoggable`), upserts one row per day, and redirects to `/dashboard` or `/dashboard?error=…`. A logged day replaces that day's proposed session.
- `src/pages/dashboard.astro` reads only `?error=`. The middleware sets `no-store` on every SSR response, so `/dashboard?day=…` is never cached.
- **The Monday problem:** the calendar shows Mon–Sun, but logging reaches six days back, so on a Monday the six earlier loggable days are all in last week.
- `scripts/smoke.mjs` `readWorkoutForms` (:343-360) requires the save form to hold exactly 7 `<option>` ISO dates, newest first. It drives "log strength yesterday → today changes → remove → log today → remove → refuse 30 days back" (:768-800). The week text check (:470, :523) strips tags after "This week" and expects `<Mon> Rest`.
- S-08 review follow-ups (`context/archive/2026-12-20-dashboard-redesign/follow-ups/review-fixes.md`):
  - F1: the phone walk's width check cannot fail inside `overflow-x-clip`.
  - F2: the page has no h1.
  - F3: `focusRing` and the button classes are copied in six files.
  - F4: the contrast of a checked radio on pink is unmeasured.
  - F5: smoke does not require `rel="noopener"` on video links.

## Desired End State

- Each calendar day is a link to `/dashboard?day=<ISO date>#log`. The link for the selected day carries `aria-current`, and today is selected when no valid `day` is given.
  - For a loggable day (today-6..today), the page opens with the form unfolded. The form shows the day's name as its heading and is set for that day through a hidden `local_date`. If that day already has a workout, its type and intensity are pre-checked, with "Remove" beside "Save workout".
  - For a future day of this week, the page opens with a short read-only line: the day's name and its planned slot, or Rest. The form is not offered for that day.
- Loggable days that fall before this Monday appear as an "Earlier" row of day links above the calendar's days in the form. On a Monday, that row has all six.
- The "Your logged workouts" list and the day `<select>` are gone, because every loggable day is reachable by a click.
- Invalid, too old or malformed `day` values fall back to today, silently. The server's checks in `/api/own-workout` are unchanged and still refuse anything outside the window.
- The review fixes F1, F2, F3 and F5 are done, and F4 is measured and fixed if needed.
- What the app proposes is unchanged: no file in `src/lib/services/`, `src/pages/api/` or `src/types.ts` changes, apart from adding a pure date helper if one is missing.

### Key Discoveries:

- `shiftDate`, `weekdayOf` and `isLoggable` already exist (`src/lib/services/local-date`, session-confirmation.ts:40-41). Day dates come from `today.date`.
- `past.entries` has `{date, weekday, slot}` for every own workout in the window. That is enough to pre-check a selected day's workout without service changes.
- Only two `<script>` tags exist in the app, and the dashboard has none. Links keep it that way.

## What We're NOT Doing

- No React island or client script. Selection works through links and a server render.
- No change to the coaching rules, the services, the API, the database or the types.
- No logging for future days, and nothing for days older than six days.
- The previous-session question stays where it is and does not move into the calendar (roadmap unknown; agent's choice, see Decisions).
- No change to the video picks or the rest of the page's order.
- No screenshot or layout-snapshot tests.
- No new wording beyond the list approved in Phase 2.

## Implementation Approach

Phase 1 lands the S-08 review fixes. They touch the same files and need no new copy, so later phases build on a clean base. Phase 2 makes the mockup and the wording list and waits for the owner's approval (lessons.md: never ship copy without confirmation). Phase 3 builds the clickable calendar to the approved mockup and updates smoke in the same commit. Phase 4 adds the browser walk where a browser matters (keyboard focus and a narrow phone), updates the docs and releases.

## Critical Implementation Details

- **Smoke must change in the same commit as the form.** `readWorkoutForms` stops reading `<option>`s. Instead it reads the calendar's day links and the selected day's save form, keeping the same order, "index 0 = today, 1 = yesterday". Every check must stay as strict as before: exactly 7 loggable days, ISO dates, and refusal of 30 days back by a direct POST.
- **The week text check** (smoke.mjs:470, :523) must still read `<Mon> Rest` after tags are stripped. Link wrappers add no text. Any screen-reader-only text added to day links goes outside the section that smoke strips, or smoke's pattern changes in the same commit.
- **`?day=` is read and validated on the server only.** It must be an ISO date inside this week or the loggable window, or it is ignored. Never echo it into the page unescaped.
- **h1 change (F2):** smoke reads `Today</h2>` followed by the slot `<p>` (smoke.mjs:370). Change the pattern to `Today</h1>` in the same commit, and run the deliberate-break check.

## Phase 1: S-08 review fixes

### Overview

Close F1, F2, F3 and F5, and measure F4. No copy changes.

### Changes Required:

#### 1. Shared class strings (F3)

**File**: `src/lib/styles.ts` (new); `src/pages/dashboard.astro`, `src/pages/index.astro`, `src/components/today/{TodayPlan,VideoCard,PathCard,PreviousSession,OwnWorkout}.astro`
**Intent**: One source for `focusRing` and the main and other button class strings, so a missed copy can't drop the navy outline.
**Contract**: Exports `focusRing`, `mainButton`, `otherButton` (strings for `cn()`). The rendered classes are unchanged.

#### 2. "Today" becomes the h1 (F2)

**File**: `src/components/today/TodayPlan.astro`, `scripts/smoke.mjs`
**Intent**: The page gets a top heading without new copy.
**Contract**: `<h1>Today</h1>` followed directly by the slot `<p>`. Smoke's pattern becomes `Today<\/h1>\s*<p…>`. The other headings keep their levels; "This week" stays h2.

#### 3. Phone walk guards the width (F1)

**File**: `tests/e2e/dashboard-phone.spec.ts`
**Intent**: The walk fails when content is cut off, not only when the document scrolls.
**Contract**: Assert that every link, button and heading in `main` ends inside the viewport width, and that today's first "Start workout" link lies within the first 800 px.

#### 4. Smoke checks rel on video links (F5)

**File**: `scripts/smoke.mjs`
**Contract**: `VIDEO_LINK` requires `rel="noopener` in the same tag.

#### 5. Contrast of a checked radio on pink (F4)

**File**: `src/components/today/OwnWorkout.astro` (only if needed)
**Intent**: Measure the checked radio's dot and border against `--accent`. If either is below 3:1 (non-text contrast), mark the checked state with the border and weight only, on white.

### Success Criteria:

#### Automated Verification:

- Lint, types and unit tests pass
- Smoke passes against the production preview
- The phone walk passes twice, and fails when a card is made 500 px wide
- Smoke fails when "Today" is put back to h2 without changing the pattern, and when `rel` is removed from VideoCard

#### Manual Verification:

- The F4 contrast values are recorded in the plan, and the fix is applied if they are below 3:1

## Phase 2: Mockup and wording

### Overview

A static mockup of the clickable calendar, plus the exact new and removed strings, for the owner to approve.

### Changes Required:

#### 1. Mockup

**File**: `context/changes/clickable-week-calendar/mockups/calendar.html`
**Intent**: At 360 and 1280 px, show these states:

- today selected (the default)
- yesterday selected with a logged workout (pre-checked, with Remove)
- a future day selected (read-only line)
- a Monday with the "Earlier" row
- keyboard focus on a day
  **Contract**: Theme values only, reusing the S-08 mockup's styles. The selected day has a visible marker other than colour: the outline plus a text cue.

#### 2. Wording list

**File**: `context/changes/clickable-week-calendar/copy.md`
**Intent**: Every new, changed and removed string: the form heading for a selected day, the future-day line, "Earlier", the day links' accessible names, and Remove. Removed: "Day" (select label) and "Your logged workouts". Everything else is reused from S-08's copy.md.

### Success Criteria:

#### Automated Verification:

- The mockup uses no colour outside the theme's values and the drawings

#### Manual Verification:

- The owner approves the mockup at 360 and 1280 px
- The owner approves the wording list

## Phase 3: Clickable calendar

### Overview

Build the approved calendar: day links, server-side selection, the day's form and the read-only future day. Change smoke in the same commit.

### Changes Required:

#### 1. Read the selected day

**File**: `src/pages/dashboard.astro`, `src/components/today/TodayPlan.astro`
**Intent**: Read `?day=`, validate it against `today.date` (an ISO date that is either loggable or a later day of this week), and pass `selectedDate` down. Anything else falls back to today.
**Contract**: `selectedDate: string` (ISO). This is a pure helper in the page, or a new pure function next to `isLoggable`, with unit tests.

#### 2. WeekStrip days become links

**File**: `src/components/today/WeekStrip.astro`
**Intent**: Each day is an `<a href="/dashboard?day=<date>#log">` with `aria-current` on the selected day ("date" stays on today). It keeps the drawings, words and marks, and adds the focusRing.
**Contract**: New props `todayDate: string` and `selectedDate: string`. The text inside the section after tags are stripped is unchanged.

#### 3. The day form

**File**: `src/components/today/OwnWorkout.astro`
**Intent**: The `<details id="log">` is `open` when a day other than the default is selected.

- For a loggable day: the heading names the day; there is a hidden `local_date`; the day's entry from `past.entries` is pre-checked; a Remove form appears when an entry exists.
- For a future day: the read-only line instead of the form.
- An "Earlier" row of day links covers loggable days before this Monday.
- The `<select>` and "Your logged workouts" go.
  **Contract**: Fields posted to `/api/own-workout` are unchanged.

#### 4. Smoke

**File**: `scripts/smoke.mjs`
**Intent**: `readWorkoutForms` reads the 7 loggable dates from the day links (calendar plus Earlier), newest first, then opens `/dashboard?day=<date>` to read that day's save and remove forms. All existing steps keep their assertions.

### Success Criteria:

#### Automated Verification:

- Lint, types and unit tests pass, including tests for the `day` validation: today, six back, seven back, a future day this week, next week, malformed
- No file in `src/lib/services/` (except the new pure helper and its test), `src/pages/api/` or `src/types.ts` changed
- Smoke passes against the production preview, and fails when the day links point at the wrong date
- Browser walks pass

#### Manual Verification:

- At 360, 768 and 1280 px the page matches the approved mockup in each state
- Keyboard: Tab reaches each day link, then the form, with a visible navy outline. Enter selects a day, and focus lands on the form heading
- A screen reader announces the selected day (`aria-current`) and the day's name in the form heading
- Every visible string matches the approved wording list

## Phase 4: Calendar walk, docs and release

### Overview

A browser walk for what only a browser shows, docs, and the release.

### Changes Required:

#### 1. Walk

**File**: `tests/e2e/dashboard-calendar.spec.ts`
**Intent**: At 360 px, click yesterday in the calendar, see the form open for yesterday, log a workout, and see yesterday marked Done. The selected day must lie inside the viewport. Find elements by role and name.
**Contract**: test-plan §6.8: new account, no waits, run twice, deliberate break.

#### 2. Docs

**File**: `context/foundation/test-plan.md` (risk row: a click logs to the wrong day, or a day can't be reached on a phone or by keyboard), `AGENTS.md` (one line: day selection is `?day=` with a server render, no island), `context/foundation/roadmap.md` (record the answers to S-09's unknowns).

#### 3. Release

As S-08: push the branch, CI `ci` and `smoke`, the owner's approval, push to `main`, then a live check.

### Success Criteria:

#### Automated Verification:

- The walk passes twice in a row, and fails when the day link points at today
- All walks and the release build pass
- CI jobs `ci` and `smoke` pass for the pushed commit

#### Manual Verification:

- The owner approves the push to main, and the live calendar logs a workout for yesterday on a phone and a computer

## Testing Strategy

### Unit Tests:

- `day` parameter validation: a pure function with boundary cases.

### Integration Tests:

- Smoke covers save, change, remove and refuse through the new day links.
- `_own-workout.test.ts` stays as it is.

### Manual Testing Steps:

1. Open the dashboard on a phone. Today is selected.
2. Click yesterday, log Strength · moderate, and see yesterday show Done and today's proposal adjust.
3. Click a future day and see the plan, read-only.
4. Check on a Monday with the Earlier row (change the device date or time zone).

## Performance Considerations

Selecting a day is a full page load, the same as today's save. No extra queries.

## Migration Notes

None. No database changes.

## References

- Roadmap S-09: `context/foundation/roadmap.md`
- S-08 archive: `context/archive/2026-12-20-dashboard-redesign/` (plan, copy.md, mockup, follow-ups)
- Week reshaping (the logging window): `context/archive/2026-12-19-week-reshaping/plan.md:43, :368`
- test-plan §6.8 browser walks

## Decisions chosen by the agent

The owner asked to plan without approvals. Each choice below is the recommended option, made by the agent. The owner can change any of them before Phase 3.

| #   | Question                                | Choice                                                                         | Alternative not taken                                             |
| --- | --------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| 1   | How does a click select a day?          | Links to `/dashboard?day=…#log`, server render, no script                      | Radio tiles bound to the form (`form=` attribute); a React island |
| 2   | Monday problem (last week's days)       | An "Earlier" row of day links in the form for loggable days before this Monday | A rolling 7-day calendar (breaks the Mon–Sun week plan)           |
| 3   | Future day                              | Read-only line: day and planned slot or Rest                                   | Not clickable                                                     |
| 4   | Previous-session question into calendar | No, stays where it is                                                          | Answer it from the day's panel                                    |
| 5   | "Your logged workouts" list             | Removed; each day's workout is changed or removed from its day                 | Keep the list as a second way in                                  |
| 6   | S-08 review follow-ups                  | F1, F2, F3, F5 as Phase 1, F4 measured; F6 left for S-10                       | A separate change                                                 |
| 7   | Browser walk                            | One walk at 360 px: click yesterday, log, see Done                             | Smoke only                                                        |

## Addendum (implementation)

- Phase 1, F4 (measured 2026-12-21): a checked radio's fill (`--primary` #c0326b) on its pink pill (`--accent` #ffd9e6) is 4.17:1. On white it is 5.37:1, and the label text on pink is 9.07:1. All are at least 3:1, so no change is made.
- Phase 1, the shared class strings (F3): every link, button, summary, field and heading on the home page and on three dashboard states (no survey, training day, unplanned day) was listed before and after. The class strings are identical, except "Today", which is now an h1 (F2).
- Phase 1, smoke (1.2): 4 steps fail ("dashboard proposes intense strength today" and the three after it, all reading "Cardio · intense" for "Strength · intense"). The unchanged HEAD code (a044579, the code now in production) fails the same 4 steps. Cause: from 10:00 UTC, smoke's later zone (Pacific/Kiritimati) is already the next day, and its answer to the previous session reaches Warsaw's current week. This is not caused by this phase. Fixed by dd1ec98 (survey C's steps run on a new account), merged here as 643490f; smoke then passed all steps at 10:21 UTC.
- Phase 2, owner decisions (2026-12-21). They replace Decisions 2 and 5, and the Phase 3 contract where they differ:
  - **Range:** the calendar is Mon–Sun plus the 2 days before today when they fall in last week (9 days on a Monday, 8 on a Tuesday, 7 otherwise). Last week's days show what they held, are labelled "Last week", and can be logged, changed and removed.
  - **Older days:** the "Earlier" row is dropped. Only days shown in the calendar can be logged from the dashboard. `/api/own-workout` still accepts six days back.
  - **Wide layout:** one long row (8–9 columns), with a "Last week" label and a divider before Monday. On phones, rows.
  - **Selected-day cues:** "Today" and "Selected" labels sit under the session line.
  - **Data:** showing last week's 1–2 days needs what they held (slot, Done / No session, own workout). That is a read-only extension of what the dashboard loads (`past` covers only this week now). It is the one allowed change in `src/lib/services/` and `src/types.ts`, with unit tests; what the app proposes stays unchanged.
  - **Smoke:** `readWorkoutForms` reads the calendar's loggable day links (7 to 9), not a fixed 7. The "<Mon> Rest" week check reads only this week's days. The 30-days-back refusal stays a direct POST.
  - The wording list (copy.md) was approved as proposed.
  - The mockup (`mockups/calendar.html`, one long row on wide screens) was approved by the owner on 2026-12-21.
- Phase 3, built (2026-12-21):
  - **Day link target:** links go to `/dashboard?day=<date>#log-day`, which is the form's day heading (`tabindex="-1"`). Following the link moves focus there without a script. The subagent's focus script was removed, because the plan says no client script.
  - **Data:** `past.lastWeek` holds last week's 1–2 shown days, built by the same rules as this week's past days. A day that was never opened falls back to last week's plan, recomputed read-only (`lastWeekPlan` in `todays-pick.ts`). This is the read-only extension allowed in the Phase 2 decisions, so 3.2 holds. Proposals, the API and the database are unchanged.
  - **Day check:** `calendarDates` and `selectedDate` sit next to `isLoggable` in `session-confirmation.ts`, rather than in a separate helper file. Any other `?day=` value gives today, and the raw value is never shown.
  - **Form:** the form opens when the selected day is not today, so the page opens with it folded, as in the mockup. A click on Today's tile goes to `#log-day`, which opens it with focus on the heading (checked in Chromium; review F1). Remove sits beside Save, using `form="own-workout-remove"`. `<ol id="this-week">` is smoke's anchor for this week's text.
  - **Checks:**
    - Smoke passed all steps.
    - Break check: with every day link pointed at the wrong date, 7 smoke steps fail ("the week links to …"). The file was then restored.
    - 4 browser walks pass.
    - At 360, 768 and 1280 px, in five states (default, yesterday, 2 days back, a future day, a bogus `?day`), nothing scrolls sideways or is cut off.
    - Keyboard: Tab reaches each day link, which shows a navy outline. Enter on yesterday's link lands focus on the h3 "Sunday, last week", and the next Tab goes to the Cardio radio.
    - `aria-current` is "date" on today and "true" on the selected day. The link names read "Sun, last week … Selected".
- Phase 4, release (2026-12-21): the owner approved the push. `13632d4` went to `main` after CI `ci` and `smoke` passed, and production served the new build (`Layout.D9CXNmNp.css`) about 150 s later. The signed-out checks pass: `/` gives 200, and `/dashboard` and `/dashboard?day=…` redirect to sign-in. The live logging check on a phone and a computer was skipped at the owner's request, because the browser pane's production sign-in had expired. Later the same day the owner ran the live check themselves and reported it fine, so 4.4 is done.

## Progress

### Phase 1: S-08 review fixes

#### Automated

- [x] 1.1 Lint, types and unit tests pass — 11e3532
- [x] 1.2 Smoke passes against the production preview — 11e3532
- [x] 1.3 The phone walk passes twice, and fails when a card is made 500 px wide — 11e3532
- [x] 1.4 Smoke fails when "Today" is put back to h2 without changing the pattern, and when rel is removed from VideoCard — 11e3532

#### Manual

- [x] 1.5 The F4 contrast values are recorded in the plan, and the fix is applied if they are below 3:1 — 11e3532

### Phase 2: Mockup and wording

#### Automated

- [x] 2.1 The mockup uses no colour outside the theme's values and the drawings — 59639d6

#### Manual

- [x] 2.2 The owner approves the mockup at 360 and 1280 px — 59639d6
- [x] 2.3 The owner approves the wording list — 59639d6

### Phase 3: Clickable calendar

#### Automated

- [x] 3.1 Lint, types and unit tests pass, including tests for the day validation — 57aa0fc
- [x] 3.2 No file in src/lib/services/ (except the new pure helper and its test), src/pages/api/ or src/types.ts changed — 57aa0fc
- [x] 3.3 Smoke passes against the production preview, and fails when the day links point at the wrong date — 57aa0fc
- [x] 3.4 Browser walks pass — 57aa0fc

#### Manual

- [x] 3.5 At 360, 768 and 1280 px the page matches the approved mockup in each state — 57aa0fc
- [x] 3.6 Keyboard: Tab reaches each day link, then the form, with a visible navy outline; Enter selects a day, and focus lands on the form heading — 57aa0fc
- [x] 3.7 A screen reader announces the selected day and the day's name in the form heading — 57aa0fc
- [x] 3.8 Every visible string matches the approved wording list — 57aa0fc

### Phase 4: Calendar walk, docs and release

#### Automated

- [x] 4.1 The walk passes twice in a row, and fails when the day link points at today — 13632d4
- [x] 4.2 All walks and the release build pass — 13632d4
- [x] 4.3 CI jobs ci and smoke pass for the pushed commit — 13632d4

#### Manual

- [x] 4.4 The owner approves the push to main, and the live calendar logs a workout for yesterday on a phone and a computer — 13632d4
