# Dashboard redesign Implementation Plan

## Overview

Roadmap S-08: the dashboard moves into HomeFit's look. A person opening it on a phone or a computer sees today's answer first, right below a header like the home page's. The previous-session question, the week and "Log your own workout" follow as clearly secondary parts. What the app proposes does not change, and neither does any approved wording.

## Current State Analysis

From `context/changes/dashboard-redesign/research.md`:

- **One data call.** Everything comes from `getToday()` (`src/pages/dashboard.astro:10`, `src/lib/services/todays-pick.ts:436`) as a `TodayResult` union (`src/types.ts:127-155`). The page and seven Astro components in `src/components/today/` only branch on it. There is no island, client script or shadcn component.
- **Today's answer is third.** The page shows "Dashboard" and "Welcome, {email}", then alerts, then `PreviousSession` (`TodayPlan.astro:20`), then the "Today" section. `OwnWorkout` and `WeekStrip` sit inside that section (`TodayPlan.astro:95-96`), followed by the survey link and "Sign out" (`dashboard.astro:46-67`). It is one centred `max-w-2xl` card on `bg-cosmic`.
- **Typed-in colours in all eight files** (research, "Typed-in colours to replace"). No button uses `buttonVariants`.
- **What protects behaviour.** `get-today.test.ts` and the service and API tests check the result and the endpoints, not markup. The markup is checked by `scripts/smoke.mjs` regexes and `tests/e2e/main-path.spec.ts:50-55` (research table, "What protects the dashboard").
- **No phone checks.** Walks run on desktop Chromium only (`context/foundation/test-plan.md:597`).

## Desired End State

Signed in, `/dashboard` uses `<Layout homefit>`. Its DOM order, at every width:

1. **A header like the home page's:** the "HomeFit" logo linking to `/`, the survey link and "Sign out".
2. **`main`**, containing:
   1. the `?error=` alert and the load-error alert, when present;
   2. the survey prompt and survey button, when the survey is unfinished;
   3. the "Today" section: the state block for training day, advised rest, logged, rest day, or paths;
   4. the previous-session question;
   5. "This week", with a drawing per day;
   6. "Log your own workout", folded closed, with the form and the list of logged workouts inside.

Visible and asserted:

- A strength, cardio or rest drawing sits beside today's slot line and in each day of the week, always next to its word.
- Every string on the page is either unchanged or on the approved list from Phase 1. "Dashboard" and "Welcome, {email}" are gone.
- `npm test`, `npm run e2e` (with a new phone-width walk) and `npm run smoke` pass. The service and API tests are not edited.

### Key Discoveries:

- `src/pages/index.astro:11-19` has `focusRing`, `mainButton` and `container` to reuse; the header markup is in the same file.
- `src/components/home/ExampleWeek.astro` already draws a day row in the theme. It uses `md:` and splits the slot line into type and intensity, and that changes the week's tag-stripped text that `smoke.mjs:516` reads.
- The F5 rule from the S-07 review: on today's pink cell, "Done" uses `text-accent-foreground`.
- `WeekStrip` keeps `aria-current="date"` on today. `ExampleWeek` leaves it out on purpose (S-07 review F2).
- With the survey unfinished, today's survey link must not appear twice. `main-path.spec.ts:62` clicks the link named "Fill in your training survey", and Playwright fails on two matches.

## What We're NOT Doing

- No change to `src/lib/services/**`, `src/types.ts`, the API routes, the database or what any state proposes.
- No clickable calendar, no change to the day dropdown's options: that is S-09 (`clickable-week-calendar`). Phase 3 records the owner's wishes for it in the roadmap.
- No change to the survey, account or auth pages, to `:root`/`.dark`, or to `bg-cosmic` in `global.css` (S-10 removes it).
- No new copy beyond what Phase 1's list approves. No dark mode, no constant animation, no screenshot or layout-snapshot tests (`test-plan.md:653`).
- No shadcn components generated for this: `buttonVariants` and plain HTML are enough.

## Implementation Approach

Mockup first, as in S-07: the owner approves the layout and every string before code changes. Then one phase restyles the page and components in place, keeping each markup feature a smoke regex reads. Where a feature has to change, the same commit changes the parser to one that proves the same thing. A phone-width walk then guards "today first" before every release.

## Critical Implementation Details

**Smoke and walk invariants.** Keep these, or change the parser in the same commit, as strictly as before:

- An `<h2>` reading `Today`, followed directly by a `<p>` holding only the slot line (`smoke.mjs:370`). Put the drawing outside that pair.
- Video links as `<a href=… target="_blank">`, the only `_blank` links (`:90`).
- The literals `Today's pick` and `This week`.
- `>Recommended<` alone in its element (`:466`).
- Native `<option>` and `<input>` in the save form (`:349-383`).
- The tag-stripped week text containing `<Mon> Rest` (`:516`).
- `VideoCard` as the page's only `<article>`, each with a heading (`main-path.spec.ts:52-54`).

Content now placed after the week (the folded form) becomes part of smoke's `week` text. That stays correct as long as the comparison before and after an undo still holds, so check it in the run.

## Phase 1: Mockup and wording

### Overview

One static HTML mockup in the approved look and the complete wording list, approved by the owner before any app code changes.

### Changes Required:

#### 1. The mockup

**File**: `context/changes/dashboard-redesign/mockups/dashboard.html`

**Intent**: Show the owner the dashboard as it will be, in three states (training day with pick and two alternatives, unplanned day with paths, done for today), each at 360 px and 1280 px, with the drawings in place.

**Contract**:

- Self-contained HTML, using the same colours, fonts, radius and drawings as `src/styles/global.css` `.theme-homefit` and `src/components/illustrations/`. It uses only real copy from the components and `src/lib/copy.ts`.
- One column at every width.
- The DOM order from "Desired End State".
- "Log your own workout" shown folded, plus one copy open.
- Not linked from the app.

#### 2. The wording list

**File**: `context/changes/dashboard-redesign/copy.md`

**Intent**: List every string the new dashboard shows, so the owner approves wording separately from looks (`context/foundation/lessons.md`, "Never ship user-facing copy without confirmation").

**Contract**: Three groups:

- **Unchanged:** with source file.
- **Removed:** "Dashboard", "Welcome, {email}".
- **New:** each with where it appears. Expected empty; the folded section's label is the existing heading "Log your own workout".

The owner's approval is recorded in the file.

### Success Criteria:

#### Automated Verification:

- The mockup uses no colour outside the theme's values and the drawings' own hex: a grep of its `style` block against `.theme-homefit`

#### Manual Verification:

- The owner approves the mockup, or the changes made to it, at 360 px and 1280 px
- The owner approves the wording list

**Implementation Note**: Stop after this phase until both approvals are given. Phase 2 follows the approved mockup; where it and this plan differ, record the difference as an addendum to this plan.

---

## Phase 2: The dashboard in the new look

### Overview

The page and its seven components move to the theme, with the new order, header, drawings and folded workout form. The smoke parsers change only where markup has to.

### Changes Required:

#### 1. The page

**File**: `src/pages/dashboard.astro`

**Intent**: Opt in with `<Layout homefit title="Dashboard">`. The tab title is kept unless the wording list changes it. Replace the card with the home page's header and a `main` in the new order.

**Contract**:

- The header uses `focusRing` and `buttonVariants`, the same as `src/pages/index.astro`.
- The survey link keeps its three labels (`dashboard.astro:15-21`). With the survey unfinished, it appears once, as the main button under the prompt in `main`, and not in the header.
- "Sign out" stays the same POST form.
- Alerts keep `role="alert"` and their wording, in theme colours (`text-destructive` on white).

#### 2. Today's answer

**File**: `src/components/today/TodayPlan.astro`

**Intent**: Render the "Today" section first, then `PreviousSession`, `WeekStrip` and `OwnWorkout` as siblings after it, no longer inside it. Add the type drawing beside the slot line: `Dumbbell` for strength, `SkippingRope` for cardio, `Moon` for both rest-day kinds; a logged day shows the logged type's drawing.

**Contract**:

- Same props and branches.
- The `Today</h2>` + slot `<p>` pair is unbroken.
- Cards on `bg-card`, the pick on `bg-accent` (theme's "today, the pick").
- Text in theme names only; no primary text on accent.

#### 3. Videos and paths

**File**: `src/components/today/VideoCard.astro`, `src/components/today/DayPaths.astro`, `src/components/today/PathCard.astro`

**Intent**: Restyle in the theme; "Start workout" and the path buttons use `buttonVariants` plus `focusRing`.

**Contract**:

- `<article>` with a heading in `VideoCard`.
- The `target="_blank"` link shape and the "Today's pick" badge text are unchanged.
- The "Recommended" badge text is alone in its element.
- The forms' fields and actions are unchanged.

#### 4. Previous session

**File**: `src/components/today/PreviousSession.astro`

**Intent**: A small secondary card in the theme.

**Contract**:

- Same question, buttons, status and form fields.
- The past-sessions alert keeps its wording.

#### 5. The week

**File**: `src/components/today/WeekStrip.astro`

**Intent**: Restyle after `ExampleWeek.astro`: one row per day on a phone, seven columns from `md:`, a small drawing per day with the word beside it, and today on `bg-accent` with a primary outline.

**Contract**:

- Same data and marks.
- `aria-current="date"` stays.
- "Done" on today uses `text-accent-foreground`, elsewhere `text-primary`.
- "No session" and "Rest" stay text.
- The tag-stripped text still reads `<Mon> <slot line or Rest> <mark>` per day. If the slot line is split visually, as in `ExampleWeek`, update `smoke.mjs:516` in the same commit so it checks the same thing.

#### 6. Own workouts

**File**: `src/components/today/OwnWorkout.astro`

**Intent**: Fold the section closed by default with a native `<details>`, whose `<summary>` is the existing heading "Log your own workout". The form and the list of logged workouts go inside.

**Contract**:

- No script.
- The select, the radios and the form fields are unchanged, on a white card (form fields only on white).
- The summary is keyboard-reachable and keeps a visible `focusRing`.

#### 7. Smoke parsers, only if needed

**File**: `scripts/smoke.mjs`

**Intent**: Adapt only the parsers whose markup had to change, each proving exactly what it proved before.

**Contract**:

- Each changed parser is listed in the commit body with the reason.
- No expected value is loosened.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Types check: `npx astro sync && npx astro check`
- Unit tests pass with no file in `src/lib/services/` or `src/pages/api/` changed: `npm test` and `git diff --stat main -- src/lib/services src/pages/api src/types.ts` is empty
- Browser walks pass: `npm run e2e`
- Smoke passes against the production preview: `BASE_URL=http://localhost:4321 npm run smoke`
- No typed-in palette colour is left on the dashboard: a grep of `src/pages/dashboard.astro src/components/today/` for `bg-cosmic|(text|bg|border|from|to|outline|accent)-(white|slate|blue|purple|green|red)` finds nothing
- Release build passes: `npm run release-build`

#### Manual Verification:

- At 360, 768 and 1280 px the page matches the approved mockup in training day, unplanned day with paths, and done for today. I also check advised rest, rest day, moved, extra session with "Change my choice", previous question unanswered and answered, logged workouts listed, survey unfinished, and load error
- Keyboard: Tab reaches every link, button, the folded section and the form fields in DOM order, each with a visible navy outline
- Every visible string matches the approved wording list

**Implementation Note**: Pause for the owner's look at the running page before Phase 3.

---

## Phase 3: Phone walk, docs and release

### Overview

Guard "today first on a phone" before every release, record what changed, and release with the owner's approval.

### Changes Required:

#### 1. The phone walk

**File**: `tests/e2e/dashboard-phone.spec.ts`

**Intent**: At a 360 × 800 viewport, a new person with a saved survey that makes today a training day opens `/dashboard`. Today's answer must be the first content after the header, within the first screen, and the page must not scroll sideways.

**Contract**:

- Follows `test-plan.md` §6.8: `account`, `signIn`, the time zone set as in `main-path.spec.ts`, a header naming risk #8.
- The survey is saved through the page's own request context, posting the form fields the way `smoke.mjs` `surveyForm` does.
- Assertions:
  - The first heading inside `main` is "Today".
  - The top of that heading is within the viewport.
  - The heading's box is above "This week".
  - `document.documentElement.scrollWidth <= innerWidth`.
- Position is the risk itself, so the header says why this walk reads positions.

#### 2. Test plan

**File**: `context/foundation/test-plan.md`

**Intent**: Add risk #8, "On a phone, today's answer is pushed below other content or the page scrolls sideways", with its row in Risk Response Guidance (cheapest layer: e2e at phone width). Remove the "Roadmap S-08 decides about phones" gap and name the new walk.

**Contract**: §2 table and guidance, and the walks summary near `:590-600`.

#### 3. Rules and roadmap

**File**: `AGENTS.md`, `context/foundation/roadmap.md`

**Intent**:

- `AGENTS.md` "Visual style" names the dashboard as opted in.
- The S-09 entry gets the owner's wishes:
  - Today is selected by default.
  - It is visibly clear that another day, such as yesterday, is changed by clicking it.
  - The folded form's day dropdown is what S-09 replaces.

**Contract**:

- One sentence in the opt-in paragraph of `AGENTS.md`.
- One bullet under S-09 in `roadmap.md`, `- **Owner notes (from S-08):**`. Its status stays the same.

#### 4. Release

**Intent**: Push the branch, wait for CI `ci` and `smoke`, then push the same commit to `main` only after the owner approves (`AGENTS.md`, "main accepts only tested commits").

**Contract**: No migration in this change, so `assert-migrations` passes as-is.

### Success Criteria:

#### Automated Verification:

- The walk passes twice in a row: `npm run e2e -- dashboard-phone`
- The walk fails when the previous-session question is moved back above "Today", then passes again after restoring
- All walks and the release build pass: `npm run e2e` and `npm run release-build`
- CI jobs `ci` and `smoke` pass for the pushed commit

#### Manual Verification:

- The owner approves the push to `main`, and the live dashboard then shows today's answer first on a phone and a computer

---

## Testing Strategy

### Unit Tests:

- None added: the services do not change. `get-today.test.ts` and the API tests must stay green unedited, which is the proof that what the app proposes did not change.

### Integration Tests:

- `npm run smoke` walks every dashboard flow against a real database: answers, logged workouts, paths, moves, undo.
- The new walk covers phone layout, and `main-path.spec.ts` still covers three videos staying stable.

### Manual Testing Steps:

1. Run the production preview and open each state listed in Phase 2 "Manual Verification" at 360, 768 and 1280 px, against the mockup.
2. Tab through the page and check every focus outline.
3. Open and close "Log your own workout", save and remove a workout, and see the page come back with the section closed and the result shown in today's answer.

## Performance Considerations

None new. The fonts are already preloaded by `Layout homefit`. Drawings are small inline SVGs: seven in the week plus one beside today.

## Migration Notes

None: no schema or data change. Rollback is `wrangler rollback`.

## References

- Research: `context/changes/dashboard-redesign/research.md`
- Look and rules: `AGENTS.md` "Visual style"; `context/archive/2026-12-20-home-page-and-visual-style/plan.md`
- Patterns: `src/pages/index.astro:11-19`, `src/components/home/ExampleWeek.astro`
- Approved copy sources: `context/archive/2026-12-17-todays-pick/plan.md:67-85`, `2026-12-19-session-confirmation/plan.md:79-96`, `2026-12-19-week-reshaping/plan.md:77-98`, `2026-12-20-unplanned-day-paths/plan.md:79-100`
- Owner decisions (this plan):
  - today first; the previous-session question below it (replaces D6)
  - own workout folded below the week
  - home-page header without "Dashboard" and the welcome line
  - one mockup first
  - drawings beside today and in the week
  - a phone walk
  - calendar logging stays in S-09

## Addendum (implementation)

- Phase 1: the owner approved `mockups/dashboard.html` and `copy.md` on 2026-12-20. Where the mockup and this plan differ, the mockup wins.
- The survey link is not in the header. On a phone, "Edit your training survey" crowded into the logo, so the header holds only the logo and "Sign out". The survey link sits at the end of `main`, after "Log your own workout", or as the main button under the prompt when the survey is unfinished. It still appears once on the page.
- Phase 3 break check (3.2): the walk's new account has no previous session, so moving that question above "Today" would show nothing and prove nothing. The break moved "This week" above "Today" instead, which shows on every account. The walk failed with first heading "This week", not "Today", and the file was restored.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Mockup and wording

#### Automated

- [x] 1.1 The mockup uses no colour outside the theme's values and the drawings' own hex — 36c8488

#### Manual

- [x] 1.2 The owner approves the mockup, or the changes made to it, at 360 px and 1280 px — 36c8488
- [x] 1.3 The owner approves the wording list — 36c8488

### Phase 2: The dashboard in the new look

#### Automated

- [x] 2.1 Lint passes — 2a20a3d
- [x] 2.2 Types check — 2a20a3d
- [x] 2.3 Unit tests pass with no file in src/lib/services/ or src/pages/api/ changed — 2a20a3d
- [x] 2.4 Browser walks pass — 2a20a3d
- [x] 2.5 Smoke passes against the production preview — 2a20a3d
- [x] 2.6 No typed-in palette colour is left on the dashboard — 2a20a3d
- [x] 2.7 Release build passes — 2a20a3d

#### Manual

- [x] 2.8 At 360, 768 and 1280 px the page matches the approved mockup in every listed state — 2a20a3d
- [x] 2.9 Keyboard: Tab reaches every control in DOM order with a visible navy outline — 2a20a3d
- [x] 2.10 Every visible string matches the approved wording list — 2a20a3d

### Phase 3: Phone walk, docs and release

#### Automated

- [x] 3.1 The walk passes twice in a row — 29b1d43
- [x] 3.2 The walk fails when the previous-session question is moved back above "Today", then passes again after restoring — 29b1d43
- [x] 3.3 All walks and the release build pass — 29b1d43
- [x] 3.4 CI jobs ci and smoke pass for the pushed commit — 29b1d43

#### Manual

- [x] 3.5 The owner approves the push to main, and the live dashboard then shows today's answer first on a phone and a computer — 29b1d43
