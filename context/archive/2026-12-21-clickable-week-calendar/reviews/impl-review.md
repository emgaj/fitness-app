<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Clickable week calendar (S-09)

- **Plan**: context/changes/clickable-week-calendar/plan.md
- **Scope**: Full plan (completed phases only; Phase 4 has the live check 4.4 open)
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-21
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | WARNING |
| Safety & Quality    | PASS    |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Automated criteria were re-run on 2026-12-21:

- lint, astro check (0 errors) and vitest (1173 tests) pass.
- The build passes, smoke passes all steps, and the 5 browser walks pass.

Manual rows 2.2, 2.3 and 3.5–3.8 have recorded evidence: owner approvals and a measured walk in the Addendum.

## Findings

### F1 — Clicking Today unfolds the form, contrary to the plan note

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/today/DayLink.astro:41, src/components/today/OwnWorkout.astro:64
- **Detail**:
  - The Addendum says "a click on Today's tile leaves it folded".
  - Today's link also goes to `#log-day`. A fragment pointing inside a closed `<details>` opens it.
  - Verified in Chromium: the form was folded before the click, then open after it, with focus on the "Today" heading.
  - Browsers that do not open it would land on a hidden target.
- **Fix A ⭐ Recommended**: Keep the behaviour and correct the plan note.
  - Strength: clicking Today to log today opens today's form with focus on it, which is what the click is for.
  - Tradeoff: differs from the mockup's folded "today" state after a click. The default page load is still folded.
  - Confidence: HIGH, since it was measured in Chromium.
  - Blind spot: WebKit and Firefox were not tested. Older browsers may leave the target hidden.
- **Fix B**: Drop the fragment from today's link (`/dashboard?day=<today>`).
  - Strength: matches the note and the mockup in every browser.
  - Tradeoff: clicking Today then shows nothing new, so the click seems to do nothing.
  - Confidence: MEDIUM.
  - Blind spot: smoke's link regex expects `#log-day` on every link, so it would need changing too.
- **Decision**: FIXED via Fix A — behaviour kept; the plan Addendum note now says a click on Today opens the form with focus on its heading.

### F2 — A hand-typed last-week `?day` opens a form when the calendar is hidden

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: src/components/today/TodayPlan.astro:23-24, 117-118
- **Detail**:
  - When `past` cannot load, `week` is null and the calendar is hidden. TodayPlan clamps only a future day back to today.
  - A typed `?day=<last Sunday>` on a Monday still opens a "Sunday, last week" form for a day the page does not show.
  - The API re-validates the date, so nothing wrong is saved.
- **Fix**: In TodayPlan, when `week` is null, treat any selected day other than today as today, not only future days.
- **Decision**: FIXED — TodayPlan treats any selected day as today when the week is hidden (`today.week === null`). Not covered by an automated test; checked by reading.

### F3 — Two `aria-current` items in one list

- **Severity**: ℹ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality (accessibility)
- **Location**: src/components/today/DayLink.astro:42
- **Detail**:
  - When another day is selected, today has `aria-current="date"` and the selected day has `aria-current="true"`. Screen readers announce both as "current".
  - The visible "Selected" label is also in the link's name, so the meaning comes through.
- **Fix**: Accept as is (this follows the plan's decision). Option: keep `aria-current` on today only and rely on the "Selected" label.
- **Decision**: FIXED — `aria-current` only on today; the selected day is named by its "Selected" label. Smoke and the calendar walk check this; break check: putting `aria-current="true"` back fails smoke.

### F4 — A refused save loses the selected day

- **Severity**: ℹ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality (UX)
- **Location**: src/pages/api/own-workout.ts (unchanged)
- **Detail**:
  - The `?error=` redirect goes to bare `/dashboard`, so after a refused save the form comes back folded on today.
  - It cannot save the wrong day. The API was kept unchanged on purpose.
- **Fix**: Later change: keep `day` in the error redirect.
- **Decision**: QUEUED — follow-ups/review-fixes.md (needs an API change).

### F5 — The smoke `Today</h1>` match can be vacuous on rest and logged days

- **Severity**: ℹ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality (test quality)
- **Location**: scripts/smoke.mjs:448
- **Detail**:
  - When the heading pattern misses, the result is `null`. Steps that expect `null` would then pass even if the heading markup changed.
  - The h2→h1 change was caught only by the training-day steps.
- **Fix**: Make `dashboardShows` assert that the `Today</h1>` heading exists before reading the session line.
- **Decision**: FIXED — `dashboardShows` checks `<h1>Today</h1>` on every call. The first version of the check required a session line and failed on a logged day, which shows the old pattern was vacuous there. Break check: h1→h2 fails 7 smoke steps.

### F6 — Last week's unopened days use today's survey answers

- **Severity**: ℹ OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Architecture
- **Location**: src/lib/services/todays-pick.ts:330
- **Detail**:
  - `lastWeekPlan` recomputes last week from the current answers, so a survey changed this week reshapes last week's never-opened days.
  - A re-survey this week means those days show no mark, because of the `surveyDate` guard.
  - This is consistent with the plan's "read-only recompute".
- **Fix**: No change. It is documented here.
- **Decision**: ACCEPTED — consistent with the read-only recompute; documented here.
