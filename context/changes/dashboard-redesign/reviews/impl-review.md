<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Dashboard redesign with today's answer first, in HomeFit's look

- **Plan**: context/changes/dashboard-redesign/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-21
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 4 observations

Plan drift: every planned change matches. No change in `src/lib/`, `src/pages/api/`, `src/types.ts` or `src/styles/`. The wording matches `copy.md`. All seven smoke invariants still hold. The only extra is the roadmap's S-08 status going to in-progress, which is the workflow's normal update. Safety: no XSS, no new-tab link without `rel`, no change to the forms' origin check, no typed-in colour, no animation. The new smoke patterns are not looser than before and cannot backtrack badly. Automated criteria: CI (`ci` and `smoke`) passed for 29b1d43, and the release build, the 4 browser walks and smoke passed locally. 3.5, the live check, was done after the release.

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | WARNING |

## Findings

### F1 — The phone walk's sideways-scroll check cannot fail

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: tests/e2e/dashboard-phone.spec.ts:80-84, src/pages/dashboard.astro:38
- **Detail**: Everything on the dashboard sits inside `<div class="overflow-x-clip">`, copied from index.astro. A clipped child wider than 360 px is cut off without widening the document, so `scrollWidth <= innerWidth` passes even when a card or button is cut off. Risk #8 ("the page scrolls sideways or content is cut off") is only half protected. The break check (3.2) tested the order half, not the width half. Also, the walk checks only the top of the "Today" heading, not that today's pick is on the first screen.
- **Fix**: Check that the right edge of every card or link in `main` lies inside the viewport. Also check that today's first "Start workout" link is within 800 px. Break it on purpose (a `w-[500px]` card) to see the walk go red.
  - Strength: The walk then guards both halves of risk #8 without changing the page.
  - Tradeoff: A few more lines in the walk, and another deploy.
  - Confidence: HIGH — the clip behaviour was confirmed in dashboard.astro:38.
  - Blind spot: Dropping `overflow-x-clip` instead may be fine, but whether any drawing needs it has not been checked.
- **Decision**: DEFERRED — owner asked to go on without approvals; queued in follow-ups/review-fixes.md

### F2 — The dashboard has no h1

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/dashboard.astro:37-85, src/components/today/TodayPlan.astro:44
- **Detail**: The removed "Dashboard" h1 left the page without one. "Today" is an h2, so screen-reader heading navigation starts at level 2. Related: the `<summary>` "Log your own workout" is not a heading, so its h3 "Your logged workouts" sits under "This week" (OwnWorkout.astro:102).
- **Fix**: Make "Today" the h1, with no new wording. Smoke reads `Today</h2>` (smoke.mjs:370), so change that pattern in the same commit.
  - Strength: A proper outline without new copy.
  - Tradeoff: Touches a smoke invariant, so smoke must be re-run and a break check done.
  - Confidence: HIGH.
  - Blind spot: The heading levels of the other sections are not re-checked.
- **Decision**: DEFERRED — owner asked to go on without approvals; queued in follow-ups/review-fixes.md

### F3 — focusRing and button class strings are copied in six files

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: dashboard.astro:26, TodayPlan.astro:29, VideoCard.astro:14, PathCard.astro:19, PreviousSession.astro:17, OwnWorkout.astro:38
- **Detail**: AGENTS.md requires the focusRing classes. With six copies, a missed one silently loses the navy outline.
- **Fix**: Export `focusRing` and the button class strings from one module and import them everywhere. No visual change.
- **Decision**: DEFERRED — owner asked to go on without approvals; queued in follow-ups/review-fixes.md

### F4 — A checked radio sits on pink

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/today/OwnWorkout.astro:82-83
- **Detail**: The checked option turns `bg-accent`, as in the approved mockup. That bends "form fields only on white".
- **Fix**: Measure the contrast of the radio on pink. If it falls short, mark the checked state with the border only.
- **Decision**: DEFERRED — owner asked to go on without approvals; queued in follow-ups/review-fixes.md

### F5 — Smoke does not check rel on video links

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: scripts/smoke.mjs:88-93
- **Detail**: `VIDEO_LINK` matches `target="_blank"` without `rel="noopener noreferrer"`. VideoCard sets `rel` today, but losing it would pass unnoticed. This was the same before S-08.
- **Fix**: Require `rel="noopener` in the matched tag.
- **Decision**: DEFERRED — owner asked to go on without approvals; queued in follow-ups/review-fixes.md

### F6 — No h1 in the approved mockup either

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/dashboard-redesign/plan.md, mockups/dashboard.html
- **Detail**: The plan removed the "Dashboard" heading but never decided what the page's top heading would be. F2 is the result.
- **Fix**: S-10 and later redesign plans name the page's h1 when they remove or replace a heading.
- **Decision**: DEFERRED — owner asked to go on without approvals; queued in follow-ups/review-fixes.md
