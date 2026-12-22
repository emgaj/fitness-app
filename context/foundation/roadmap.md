---
project: HomeFit
version: 2
status: draft
created: 2026-12-20
updated: 2026-12-22
prd_version: —
main_goal: quality
top_blocker: decisions
milestone_id: homefits-own-look
milestone_seq: 2
milestone_status: done
---

# Roadmap: HomeFit

> Derived from the owner's description of 2026-12-20 (quoted below) and an auto-researched codebase baseline.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Items below are listed in dependency order, tests first. The "At a glance" table is the index.
> Numbering continues from M-1 (`F-01` to `F-03`, `S-01` to `S-06`), because other documents refer to those items. M-1's full roadmap is in git, commit `bdf3bd4`.

## Milestone

**M-2: HomeFit looks and feels like its own product** — Status: done

- **Intent:** A person meets HomeFit, not the starter it was built from, and keeps their week up to date by clicking the day. Tests protect what already works while its look changes.
- **Source materials:** user description (anchors below)
- **Done when:** every `F-NN` and `S-NN` below is `done`.
- **The owner's words:** "i want to improve a bit what we have […] I want to add mutation tests, e2e tests, I dont like UI, the fact tjat home page is astro starter not ours and I'd like to have calendar clickable to change the training not from this dropdown only"
- **Scope anchors:**
  - MS-01: Add mutation tests: faults put into the code on purpose, to see whether the tests notice.
  - MS-02: Add end-to-end tests: a real browser uses the app the way a person does.
  - MS-03: Replace the whole visual style, on every page. The owner chooses from a few mockups before anything is built.
  - MS-04: Replace the starter's home page with HomeFit's own.
  - MS-05: Make the week calendar clickable: log, change or remove a workout on today or a recent day. Future days show details only. This replaces choosing the day from the dropdown.

## Vision recap

HomeFit tells a person who trains at home what to do today, so that no session starts with searching for a video. The first milestone made that work from the survey to a week that responds to what was done. The app still looks like the template it was built from, and logging a workout means finding the day in a list. This milestone changes how the app looks and how the week is updated, not what it recommends.

## North star

**S-07: A person opens the home page and sees HomeFit** — the first page in the new look settles the style that every other page then follows.

> "North star" here means the smallest end-to-end slice whose delivery would prove that the milestone works. The owner chose to do the tests (`F-05`, then `F-04`) before it, so that they protect the redesign.

## At a glance

| ID   | Change ID                           | Outcome (user can …)                                                                           | Prerequisites | PRD refs     | Status |
| ---- | ----------------------------------- | ---------------------------------------------------------------------------------------------- | ------------- | ------------ | ------ |
| F-04 | `browser-test-foundation`           | (foundation) a real browser checks sign-in, the survey and today's answer before every release | —             | MS-02        | done   |
| F-05 | `mutation-testing-baseline`         | (foundation) deliberate faults in the coaching rules show which ones the tests miss            | —             | MS-01        | done   |
| S-07 | `home-page-and-visual-style`        | open the home page and see what HomeFit does, in its own look                                  | —             | MS-03, MS-04 | done   |
| S-08 | `dashboard-redesign`                | see today's answer first, on a dashboard in the new look                                       | S-07, F-04    | MS-02, MS-03 | done   |
| S-09 | `clickable-week-calendar`           | click a day in the week to log, change or remove their workout                                 | S-08, F-05    | MS-02, MS-05 | done   |
| S-10 | `survey-and-account-pages-redesign` | sign up, reset a password and fill in the survey in the new look                               | S-07, F-04    | MS-02, MS-03 | done   |

## Streams

Navigation aid — groups items that share a Prerequisites chain. Canonical ordering still lives in the dependency graph below; this table is the proposed reading order across parallel tracks.

| Stream | Theme             | Chain                    | Note                                                                       |
| ------ | ----------------- | ------------------------ | -------------------------------------------------------------------------- |
| A      | Browser tests     | `F-04` → `S-10`          | Second. Joins Stream C at `S-08`. `S-10` also needs the style from `S-07`. |
| B      | Mutation tests    | `F-05`                   | Start here. Independent until it joins Stream C at `S-09`.                 |
| C      | Look and calendar | `S-07` → `S-08` → `S-09` | Third. The style is settled first, and the calendar is built in it.        |

## Baseline

What's already in place in the codebase as of `2026-12-20` (auto-researched).
Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** partial — every page works, but the look is the starter's: the home page is its demo (`src/components/Welcome.astro`), colours are typed into each component, and the theme settings in `src/styles/global.css` are mostly unused.
- **Backend / API:** present — endpoints for the survey, answers about past sessions, own workouts and unplanned days (`src/pages/api/`). Logging, changing and removing a workout already work; the calendar needs a new way to reach them.
- **Data:** present — personal tables with row-level access, checked by `scripts/rls-check.mjs`.
- **Auth:** present — sign-up, sign-in, sign-out and password reset.
- **Deploy / infra:** present — a push to `main` deploys, and only commits that passed CI can get there (`.github/workflows/ci.yml`).
- **Observability:** partial — request logs from the platform only (`wrangler.jsonc`). Enough for this milestone.
- **Tests:** partial — 1118 unit and integration tests, `smoke` over HTTP and the data isolation check. No test uses a browser, and nothing measures what the tests miss.

## Foundations

### F-04: A real browser can walk through the app

- **Outcome:** (foundation) one browser walk through sign-in, the survey and today's answer runs locally and before every release, and a new walk can be added by following it.
- **Change ID:** `browser-test-foundation`
- **PRD refs:** MS-02
- **Unlocks:** `S-08`, `S-09` and `S-10` — each changes pages that people already rely on, and this shows whether they still work.
- **Prerequisites:** —
- **Parallel with:** S-07, F-05
- **Blockers:** —
- **Unknowns:**
  - The test plan says that no current risk needs a browser test. Which risks justify one now? — Owner: user. Block: no; settle it while planning this item, and update the test plan with it.
- **Risk:** After `F-05` and before the redesign, so that the whole redesign is protected. Kept to one walk; every slice after it adds a walk for what it changes. Tests tied to colours or layout would break during the redesign, so they must follow what a person reads and presses. They also make each release slower.
- **Status:** done

### F-05: The tests of the coaching rules are themselves tested

- **Outcome:** (foundation) deliberate faults are put into the rules that decide and record a session, the ones no test notices are listed, and the important gaps are closed.
- **Change ID:** `mutation-testing-baseline`
- **PRD refs:** MS-01
- **Unlocks:** the verification path for `S-09`: proof that the tests would notice a fault in how a logged workout is stored, replaced, removed and counted.
- **Prerequisites:** —
- **Parallel with:** F-04, S-07, S-08, S-10
- **Blockers:** —
- **Unknowns:**
  - Should a low result block a release, or only inform? — Owner: user. Block: no.
- **Risk:** First of all, by the owner's choice: it is the next step in the owner's course. Limited to the rules that decide a session, because running it on everything is slow and reports many harmless changes. A score is not the goal; a missed fault that would give a person the wrong session is.
- **Status:** done

## Slices

### S-07: The home page is HomeFit's own

- **Outcome:** user can open the home page, understand what HomeFit does for them, and sign up or sign in, in a look that belongs to HomeFit.
- **Change ID:** `home-page-and-visual-style`
- **PRD refs:** MS-03, MS-04
- **Prerequisites:** —
- **Parallel with:** F-04, F-05
- **Blockers:** —
- **Unknowns:**
  - Which look? Chosen from a few mockups before anything is built. — Owner: user. Block: no.
  - What does the home page say? Every line needs approval. — Owner: user. Block: no.
  - What does a signed-in person see when they open the home page? — Owner: user. Block: no.
- **Risk:** The first visible change, after the tests. Every later slice reuses the colours, type and components settled here; a style changed after `S-08` would be paid for twice. It sets up only what the home page needs. Also removes the starter's name from tab titles and the Polish configuration message from an English app.
- **Status:** done

### S-08: Today's answer is clear at a glance

- **Outcome:** user can open the dashboard, on a phone or a computer, and see today's answer first, with the week and everything else clearly secondary.
- **Change ID:** `dashboard-redesign`
- **PRD refs:** MS-02, MS-03
- **Prerequisites:** S-07, F-04
- **Parallel with:** F-05, S-10
- **Blockers:** —
- **Unknowns:** —
- **Risk:** The dashboard has the most states: training day, unplanned day, rest, logged, moved, no data. A redesign that looks right in one can break another, so each is checked. What the app proposes must not change.
- **Status:** done

### S-09: A person logs a workout by clicking the day

- **Outcome:** user can click today or a recent day in the calendar to log, change or remove their own workout there, and click a future day to see what is planned.
- **Change ID:** `clickable-week-calendar`
- **PRD refs:** MS-02, MS-05
- **Prerequisites:** S-08, F-05
- **Parallel with:** S-10
- **Blockers:** —
- **Unknowns:**
  - Logging reaches six days back, but the calendar shows Monday to Sunday, so on a Monday yesterday is not in it. How does a person reach last week's days? — Owner: user. Block: no. **Answered (owner, 2026-12-21):** the calendar shows Monday to Sunday plus the two days before today when they fall in last week (9 days on a Monday, 8 on a Tuesday, 7 otherwise), labelled "Last week". There is no "Earlier" row: only the days the calendar shows can be logged from the dashboard, though `/api/own-workout` still accepts six days back. Last week's days are a read-only extension of what the dashboard loads; what the app proposes is unchanged. A day is chosen with a plain link (`?day=`), rendered on the server with no client script, and the "Log your own workout" form opens for any day other than today; for today it stays folded until the Today link is clicked.
  - Does the answer about whether a proposed session happened also move into the calendar? — Owner: user. Block: no. **Answered (plan decision 4):** no, it stays where it is.
- **Risk:** After `S-08`, so that the calendar is not styled twice. It replaces the day list, so it must also work with a keyboard, a screen reader and on a narrow phone. The coaching rules stay as they are: future days are read-only.
- **Owner notes (from S-08):** today is selected in the calendar by default; it must be plain that another day, such as yesterday, is changed by clicking that day; the calendar replaces the day dropdown in the folded "Log your own workout" form.
- **Status:** done

### S-10: The survey and account pages match

- **Outcome:** user can sign up, sign in, reset their password and fill in the survey in the same look as the rest of the app.
- **Change ID:** `survey-and-account-pages-redesign`
- **PRD refs:** MS-02, MS-03
- **Prerequisites:** S-07, F-04
- **Parallel with:** F-05, S-08, S-09
- **Blockers:** —
- **Unknowns:** —
- **Risk:** Last, because these pages are visited least often; until then the app has two looks. The questions, the wording and what the survey saves must not change.
- **Status:** done

## Backlog Handoff

| Roadmap ID | Change ID                           | Suggested issue title                                  | Ready for `/10x-plan` | Notes                                                 |
| ---------- | ----------------------------------- | ------------------------------------------------------ | --------------------- | ----------------------------------------------------- |
| F-04       | `browser-test-foundation`           | Check the main path in a real browser before release   | yes                   | Second, after F-05; does not depend on it             |
| F-05       | `mutation-testing-baseline`         | Find faults in the coaching rules that the tests miss  | yes                   | Start here: `/10x-new-plan mutation-testing-baseline` |
| S-07       | `home-page-and-visual-style`        | Replace the starter home page and settle the look      | yes                   | Third, after F-05 and F-04, by the owner's choice     |
| S-08       | `dashboard-redesign`                | Redesign the dashboard around today's answer           | no                    | Waiting on S-07 and F-04                              |
| S-09       | `clickable-week-calendar`           | Log, change and remove workouts from the week calendar | no                    | Waiting on S-08 and F-05                              |
| S-10       | `survey-and-account-pages-redesign` | Bring the survey and account pages into the new look   | no                    | Waiting on S-07 and F-04                              |

## Open Roadmap Questions

1. **When will people other than the owner use the app?** — they need sign-up and reset emails that arrive, which takes an email service of our own. Owner: user. Block: none of the items here.
2. **What is the expected request rate?** — carried over from the PRD. Owner: user. Block: no (the small-user-base assumption holds until contradicted).
3. **What is the expected data volume?** — carried over from the PRD. Owner: user. Block: no.

## Parked

- **Moving a planned session to another day from the calendar** — Why parked: the owner chose the smaller calendar on 2026-12-20; it needs new coaching rules.
- **Choosing the type and intensity of a future day** — Why parked: same decision; it would let a person override the coach.
- **Three-day and four-day training weeks (FR-012)** — Why parked: `nice-to-have` in the PRD; each template needs its own methodology work, and the MVP deliberately ships one five-day shape to keep `F-02` bounded.
- **Rating a video to bias future proposals** — Why parked: PRD §Success Criteria lists it as Secondary and explicitly out of MVP scope.
- **History beyond the current week** — Why parked: FR-002 was narrowed during shaping because the rule only looks at the current week, so longer history has no consumer; deferred to v2.
- **Machine-learned recommendation of any kind** — Why parked: PRD §Non-Goals. The rule is explicit and grounded in coaching methodology.
- **Automated ingestion or tagging of catalogue videos** — Why parked: PRD §Non-Goals; the catalogue is curated and tagged by hand.
- **Playback tracking** — Why parked: PRD §Non-Goals. Whether a workout happened is the person's declaration, never an observation.
- **Social features** — Why parked: PRD §Non-Goals. No shared plans, no friends, no trainers as users.
- **Goals other than weight loss** — Why parked: PRD §Non-Goals. Healthy-lifestyle and strength goals wait for v2.
- **Mobility or stretching sessions** — Why parked: PRD §Non-Goals. Two types only, which keeps the counterbalancing map small.
- **Plan reaction to a planned day that passed without a session** — Why parked: PRD §Non-Goals. The day is recorded (FR-011) but does not rebuild the week.
- **App-initiated sixth session** — Why parked: PRD §Non-Goals. A six-session week exists only because the person chose the one-off path.
- **Offline operation and a native mobile app** — Why parked: PRD §Non-Goals. The browser is the only surface and a connection is required.
- **Application-level error tracking, metrics and structured logging** — Why parked: the baseline already has platform request observability and the user base is small. Revisit if an incident makes it necessary.
- **An admin surface for the catalogue** — Why parked: PRD §Access Control states the catalogue is curated outside the application, so no in-app admin is needed in the MVP.

## Milestone History

(Append-only. Empty on the first milestone.)

- **M-1: First adaptive training week** (`first-adaptive-week`) — closed 2026-12-20. A signed-in person completes the survey once, gets an answer on any day, and what they log changes what the remaining days propose; live in production.
- **M-2: HomeFit looks and feels like its own product** (`homefits-own-look`) — closed 2026-12-22. Every page has HomeFit's own look, a person logs, changes or removes a workout by clicking the day, and mutation tests and browser walks protect it; live in production.

## Done

(Empty on first generation. `/10x-archive` appends an entry here when a change whose `Change ID` matches an item is archived.)

- **F-05: (foundation) deliberate faults are put into the rules that decide and record a session, the ones no test notices are listed, and the important gaps are closed** — Archived 2026-12-20 → `context/archive/2026-12-20-mutation-testing-baseline/`. Lesson: —.
- **F-04: (foundation) one browser walk through sign-in, the survey and today's answer runs locally and before every release, and a new walk can be added by following it** — Archived 2026-12-20 → `context/archive/2026-12-20-browser-test-foundation/`. Lesson: —.
- **S-07: user can open the home page, understand what HomeFit does for them, and sign up or sign in, in a look that belongs to HomeFit.** — Archived 2026-12-20 → `context/archive/2026-12-20-home-page-and-visual-style/`. Lesson: —.
- **S-08: user can open the dashboard, on a phone or a computer, and see today's answer first, with the week and everything else clearly secondary.** — Archived 2026-12-21 → `context/archive/2026-12-20-dashboard-redesign/`. Lesson: —.
- **S-09: user can click today or a recent day in the calendar to log, change or remove their own workout there, and click a future day to see what is planned.** — Archived 2026-12-21 → `context/archive/2026-12-21-clickable-week-calendar/`. Lesson: —.
- **S-10: user can sign up, sign in, reset their password and fill in the survey in the same look as the rest of the app.** — Archived 2026-12-22 → `context/archive/2026-12-21-survey-and-account-pages-redesign/`. Lesson: —.
