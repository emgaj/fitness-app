---
date: 2026-12-20T22:48:09+01:00
researcher: Claude (Opus 5.5), for emgaj
git_commit: eb3b3fa37186bebb4b2696a08554891f088592c0
branch: claude/silly-fermi-b96bdd
repository: fitness-app
topic: "S-08 dashboard redesign: what the dashboard shows, what protects it, and what constrains a redesign"
tags: [research, dashboard, today, week-strip, visual-style, smoke, e2e]
status: complete
last_updated: 2026-12-20
last_updated_by: Claude (Opus 5.5)
---

# Research: S-08 dashboard redesign

**Date**: 2026-12-20T22:48:09+01:00
**Researcher**: Claude (Opus 5.5), for emgaj
**Git Commit**: eb3b3fa37186bebb4b2696a08554891f088592c0
**Branch**: claude/silly-fermi-b96bdd
**Repository**: fitness-app

## Research Question

Roadmap S-08 (`context/foundation/roadmap.md:128-138`): a person opens the dashboard, on a phone or a computer, and sees today's answer first, with the week and everything else clearly secondary, in HomeFit's new look. Risk: the dashboard has many states, and what the app proposes must not change. What does the dashboard render today, in which states, what checks protect it, and what earlier decisions constrain the redesign?

## Summary

- **The redesign is a markup and order change, not a logic change.** The dashboard is server-rendered Astro. It has no React island, no client script and no shadcn component (`src/pages/dashboard.astro`, `src/components/today/*`). All data comes from one call, `getToday()` (`src/pages/dashboard.astro:10`, `src/lib/services/todays-pick.ts:436`). Every proposal is decided there, so the restyle can leave `src/lib/services/**` untouched.
- **The current order puts today's answer third.** Order: "Dashboard" heading and welcome line, then alerts, then the previous-session question (`TodayPlan.astro:20`), then the "Today" section, then own workouts and the week strip (both inside the "Today" `<section>`, `TodayPlan.astro:95-96`), then the survey link and "Sign out". The page is one centred card, `max-w-2xl`, in `bg-cosmic` (`dashboard.astro:25-26`).
- **Part of that order was approved before.** The previous-session question sits above today's answer by decision D6 (`context/archive/2026-12-19-session-confirmation/plan.md:59`). The own-workout form sits below today and above the week (`context/archive/2026-12-19-week-reshaping/plan.md:368`). Moving either needs the owner's approval in the plan.
- **No test renders the dashboard markup in isolation.** Unit tests check `getToday`'s result object (`src/lib/services/get-today.test.ts`), not HTML. The markup is checked only by `scripts/smoke.mjs` (regexes on HTML) and one browser walk (`tests/e2e/main-path.spec.ts:50-55`). Several smoke regexes depend on markup a restyle is likely to change (list below), so the plan must change those checks in the same commit, without weakening what they prove.
- **Copy is fixed unless approved** (`context/foundation/lessons.md:12-17`). Strings live in `src/lib/copy.ts` and inline in seven components and the page. A few inline strings ("Dashboard", "Welcome, {email}") were never in an approved copy list, so removing or changing them is the owner's call.
- **The new look's rules apply** (`AGENTS.md` "Visual style"): opt in with `<Layout homefit>`, theme names only, drawings with words beside them, form fields only on white, `buttonVariants` plus `focusRing`, short motion. `bg-cosmic` stays in `global.css`, because S-10 deletes it (`AGENTS.md`, "S-10 moves the theme to `:root`").
- **Phones have never been tested.** The browser walks run desktop Chromium only, and the test plan says S-08 decides about phones (`context/foundation/test-plan.md:597`).

## Detailed Findings

### Component tree (all Astro, server-rendered)

```
dashboard.astro  <Layout title="Dashboard">  (no homefit)          :24
└─ TodayPlan.astro  (only when "date" in today)                     :48
   ├─ PreviousSession.astro                                         TodayPlan:20
   └─ <section> h2 "Today"                                          TodayPlan:21-97
      ├─ VideoCard.astro ×1–3 (pick highlighted, then alternatives)
      ├─ DayPaths.astro → PathCard.astro (unplanned day)
      ├─ OwnWorkout.astro                                           TodayPlan:95
      └─ WeekStrip.astro (when today.week)                          TodayPlan:96
```

- `VideoCard.astro:13` is the only `<article>` on the page. The walk counts three of them.
- Forms are plain HTML posts that redirect to `/dashboard` or `/dashboard?error=`:
  - `/api/session-confirmation` (PreviousSession)
  - `/api/own-workout`, save and remove (OwnWorkout)
  - `/api/day-path`, move and one-off (PathCard) and undo (TodayPlan:44)
  - `/api/auth/signout` (dashboard)
- No markup depends on a class name.

### States and what selects them

The type is `TodayResult` (`src/types.ts:127-155`). The conditions come from `loadToday` in `src/lib/services/todays-pick.ts`.

| State                                             | Condition                                                                                               | Rendered by                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Load error                                        | no client or user; profile, catalogue or session read failed (`todays-pick.ts:446, 489, 494, 513, 619`) | `dashboard.astro:40-44`; no TodayPlan                                                 |
| Survey unfinished (soft gate)                     | `!completeProfile` (`todays-pick.ts:449`)                                                               | `dashboard.astro:35-39`; the survey link becomes the main button (`:50-52`)           |
| Form error (`?error=`)                            | redirect from one of the three API routes                                                               | `dashboard.astro:30-34` (`role="alert"`)                                              |
| Training day                                      | `showDay` (`todays-pick.ts:622`)                                                                        | TodayPlan:23-59: slot line, pick and up to two alternatives                           |
| Adjusted training day                             | `today.adjusted`                                                                                        | TodayPlan:27, "Adjusted to your recent sessions."                                     |
| Chosen path (move or extra session)               | `today.choice`                                                                                          | TodayPlan:26 `choiceLine`, the undo form :43-57                                       |
| Advised rest on a training day                    | `restReason` (`todays-pick.ts:620`)                                                                     | TodayPlan:60-75: "Rest day", `REST_REASONS`, light videos                             |
| Logged today                                      | own workout for today (`todays-pick.ts:473-476`; wins over the others)                                  | TodayPlan:76-82, "Done for today", `nextUp`                                           |
| Unplanned day with paths                          | `derived.day.kind === "open"` (`todays-pick.ts:479-482`)                                                | TodayPlan:83-93, then DayPaths: one `Recommended` card and `Other options`            |
| Rest day, session moved away                      | `movedTo` set                                                                                           | TodayPlan:88 `movedAway()`                                                            |
| Rest day without paths (past unreadable)          | `todays-pick.ts:483-486`                                                                                | TodayPlan:83-91                                                                       |
| Previous session question, unanswered or answered | `past.previous.happened`                                                                                | PreviousSession:29-55                                                                 |
| Past sessions unreadable                          | `past.kind === "unavailable"`                                                                           | PreviousSession:24-28 alert; no week strip (TodayPlan:96); OwnWorkout without entries |
| Own workouts listed                               | `past.entries.length > 0`                                                                               | OwnWorkout:87-112                                                                     |
| Week strip marks                                  | `past.marks[day]` done or no session; today has `aria-current="date"`                                   | WeekStrip:17-25, :34                                                                  |

There is no separate "no data" state: it is the load error or the unfinished survey. The inside of `deriveDay` (which rule picks advised rest vs open day) was not read; the conditions above stop at `loadToday`. The unit tests cover it (`get-today.test.ts:672-786, 823-1194`).

### Copy and where it lives

- **`src/lib/copy.ts`:**
  - `RECOMMENDED`, `OTHER_OPTIONS`, the button and title constants (`:96-103`)
  - `REST_REASONS` (`:90`), `UNPLANNED_REST_REASONS` (`:106`), `MOVE_UNAVAILABLE_REASONS` (`:114`)
  - `TYPE_LABELS` and `INTENSITY_LABELS` (`:119-124`), the weekday labels (`:13-31`)
  - `nextUp`, `movedAway`, `moveTitle`, `moveDetails`, `oneOffDetails`, `choiceLine`, `slotLine` (`:127-160`)
  - The `?error=` messages (`:62-87`)
- **Inline:**
  - `dashboard.astro`: "Dashboard", "Welcome, {email}", the survey prompt, the load error, the three survey link labels, "Sign out"
  - `TodayPlan`: "Today", "Or try one of these", "Rest day", "Done for today", "You logged: …", "Today isn't one of your training days."
  - `VideoCard`: "Today's pick", "{trainer} · {n} min", "Start workout"
  - `PreviousSession`: the question, answers and status
  - `OwnWorkout`: labels, hint, buttons, "Your logged workouts", "Remove"
  - `WeekStrip`: "This week", "Rest", "Done", "No session"
- **Approved wording:** todays-pick `plan.md:67-85`, session-confirmation `plan.md:79-96`, week-reshaping `plan.md:77-98`, unplanned-day-paths `plan.md:79-100` (all under `context/archive/2026-12-1*/`). "Dashboard" and "Welcome, {email}" are in none of them.

### What protects the dashboard, and what a restyle could break

The unit tests check the result object, not markup:

- `get-today.test.ts` (every state in the table above)
- `todays-pick.test.ts`, `coaching-week.test.ts`, `session-confirmation.test.ts`, `recorded-sessions.test.ts`
- the API tests `src/pages/api/_day-path.test.ts`, `_own-workout.test.ts`, `_session-confirmation.test.ts`

These stay green through a restyle and guard "what the app proposes".

These markup checks (verified by reading) need care:

| Check                               | Depends on                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/smoke.mjs:77` `LOAD_ERROR` | the load-error wording; if it changes, smoke passes but stops seeing real errors                                                                                                        |
| `smoke.mjs:90` video links          | `<a … href … target="_blank">` with `href` before `target`; these must be the page's only `_blank` links                                                                                |
| `smoke.mjs:91`                      | the literal `Today's pick` and `This week` in the HTML                                                                                                                                  |
| `smoke.mjs:370`                     | `Today</h2>` directly followed by a `<p>` holding only the slot line (`TodayPlan.astro:22-25`)                                                                                          |
| `smoke.mjs:349-350`, `:383`         | the save form has exactly 7 `<option>`; type and intensity are native `<input>`                                                                                                         |
| `smoke.mjs:466`                     | `>Recommended<`: the badge text alone in its element                                                                                                                                    |
| `smoke.mjs:497`                     | after a choice, the undo form is the only `/api/day-path` form                                                                                                                          |
| `smoke.mjs:516-518`, `:465`         | the week is the tag-stripped text after the first `This week`; it must contain e.g. `Fri Rest`, and is compared before and after undo. Content placed after the strip changes that text |
| `smoke.mjs:248, 339, 457, 297`      | form `action`s, hidden-input names and values, exact button text                                                                                                                        |
| `tests/e2e/main-path.spec.ts:51-54` | `Today's pick` visible; exactly 3 `article` roles with a heading in each                                                                                                                |
| `main-path.spec.ts:62`              | the link "Fill in your training survey"                                                                                                                                                 |

These are not checked anywhere:

- the rest-day text and "Next up"
- advised rest
- the week marks in HTML
- the trainer and duration line
- "Start workout", "Or try one of these", "Other options", "Change my choice"
- the past-sessions error
- the survey prompt text

Moves are checked only on non-Sundays (`smoke.mjs:514`).

Test-plan rules:

- No layout snapshots (`context/foundation/test-plan.md:653`).
- A walk only for what a cheaper test cannot show, found by role and visible text (`:619-645`).
- Every later slice adds a walk for what it changes (`context/archive/2026-12-20-browser-test-foundation/plan.md:31`).

### Typed-in colours to replace

- `bg-cosmic`, used only at `dashboard.astro:25`
- `bg-white/10`, `border-white/10`
- the gradient heading at `:27`
- `text-blue-100/80` and `/70`, `text-red-200`
- `bg-purple-500/20`, `/30`, `/40`, `border-purple-300/40`, `/60`
- `bg-slate-900` on the select (`OwnWorkout`), `accent-purple-400`
- `text-green-200` for "Done" (`WeekStrip:55`)
- `focus-visible:outline-white`

They appear in all eight files (page plus seven components). Every button is hand-styled; none uses `buttonVariants`.

### Pieces to reuse

- `src/components/illustrations/`: `Dumbbell` (strength), `SkippingRope` (cardio), `Moon` (rest), `Kettlebell` (character).
- `src/pages/index.astro:11-19`: `focusRing`, `mainButton`, `container`.
- `src/components/home/ExampleWeek.astro` against `WeekStrip.astro`:
  - Shared: `WEEKDAY_LABELS`, an `<ol>` of seven days, one row each on a phone and seven columns wide.
  - Different: ExampleWeek switches at `md:`, WeekStrip at `sm:`. ExampleWeek has a drawing per day, theme names, and no `aria-current` (on purpose). WeekStrip reads real data, including "No session".
  - ExampleWeek splits the slot line into type and intensity, so its tag-stripped text differs from WeekStrip's. That matters for `smoke.mjs:516`.
  - The review's F5 rule applies to the real strip: on today's pink, "Done" uses `text-accent-foreground` (`context/archive/2026-12-20-home-page-and-visual-style/reviews/impl-review.md`).

## Code References

- `src/pages/dashboard.astro:10, 24-70`: data call, layout, order, alerts, survey link, sign out
- `src/components/today/TodayPlan.astro:17-97`: state branches; OwnWorkout and WeekStrip inside the "Today" section
- `src/components/today/VideoCard.astro:13-41`: `<article>`, "Today's pick", "Start workout"
- `src/components/today/DayPaths.astro`, `PathCard.astro`: unplanned-day paths
- `src/components/today/PreviousSession.astro:24-55`, `OwnWorkout.astro:22-112`, `WeekStrip.astro:14-60`
- `src/lib/services/todays-pick.ts:436-623`: `getToday` / `loadToday`
- `src/types.ts:127-155`: `TodayResult`
- `src/lib/copy.ts:13-160`: dashboard copy
- `scripts/smoke.mjs:77-93, 247-305, 338-383, 453-522`: dashboard parsers
- `tests/e2e/main-path.spec.ts:50-89`
- `src/styles/global.css:119-121`: `bg-cosmic`
- `src/pages/index.astro:11-19`, `src/components/home/ExampleWeek.astro`

## Architecture Insights

- One service call produces a discriminated union, and the components only branch on it. A visual change keeps the union and the services as they are. The plan's guard for "what the app proposes did not change" is the green service and API tests plus the smoke run.
- Approved order and approved copy were set change by change. The redesign is the first change to touch all of them at once, so it needs one owner decision on order and copy, as S-07 did with its mockup.
- S-07 kept the old look for unconverted pages through the opt-in class. S-08 opts the dashboard in. Until S-10, the survey and account pages it links to keep the old look.

## Historical Context (from prior changes)

- `context/foundation/roadmap.md:128-138`: S-08 entry. `:140-152`: S-09 (clickable week) comes after S-08 "so that the calendar is not styled twice". Its open unknowns are how to reach last week's days and whether the previous-session question moves into the calendar. No document says S-09 expects a particular week component from S-08.
- `context/foundation/roadmap.md:125`: S-07's look is reused, so a style changed after S-08 is paid for twice.
- `context/foundation/prd.md:34, 49-59, 107-108, 113`:
  - On a planned day the answer is the pick; on an unplanned day it is one recommended path.
  - The pick is highlighted among three.
  - A week shown up front misleads (FR-005 note): the PRD's basis for the week being secondary.
- `context/archive/2026-12-19-session-confirmation/plan.md:59` (D6): the question sits above today's answer, which stays visible.
- `context/archive/2026-12-19-week-reshaping/plan.md:368, 379`: the form sits below today and above the week; marks stay text, never colour alone.
- `context/archive/2026-12-20-unplanned-day-paths/plan.md:63-77, 338, 357`: the state table, card order (rest card, recommended, other options), plain forms; checked at phone width by hand.
- `context/archive/2026-12-20-home-page-and-visual-style/plan.md:32-37, 43, 111, 192, 303-308`:
  - Out of scope there: the dashboard restyle and deleting `bg-cosmic`.
  - The drawings are separate so S-08 can reuse them.
  - `--accent` is for "today, the pick".
  - The example week copies WeekStrip's layout.
  - The kettlebell addendum.
- `context/foundation/lessons.md:12-17`: no user-facing copy without approval.

## Related Research

- `context/archive/2026-12-20-home-page-and-visual-style/` (plan, brief, mockup `mockups/d-pastel-friends.html`, review). The mockup HTML was not read in detail.
- Open change `context/changes/password-reset/` (implementing, one manual row open) also edits `src/lib/copy.ts` and `scripts/smoke.mjs`: a possible merge conflict, no design overlap.

## Open Questions

For the owner, to settle in the plan:

1. **Order:** what comes first on a phone? Today's answer at the top means moving the previous-session question (D6) below it, or making it a slim line above. Do own workouts and the week move below everything? Does "Log your own workout" become secondary (folded or lower)?
2. **Header copy:** keep, change or drop "Dashboard" and "Welcome, {email}"? These were never approved copy. Sign out and the survey link probably move to a header like the home page's.
3. **Drawings:** show strength/cardio/rest drawings beside the slot line and in the week? The word stays beside each one.
4. **Mockup first:** S-07 had the owner choose from mockups. S-08 likely needs one dashboard mockup covering at least training day, unplanned day and logged.
5. **Phones:** add a browser walk at phone width, or a check by hand? A walk must find elements by role and text (test-plan §6.8).
6. **Smoke:** which markup checks change with the new markup (table above)? Each must keep proving the same thing.
