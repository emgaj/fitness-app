---
project: HomeFit
version: 3
status: draft
created: 2026-12-22
updated: 2026-12-28
prd_version: 1
main_goal: quality
top_blocker: decisions
milestone_id: shorter-training-weeks
milestone_seq: 3
milestone_status: done
---

# Roadmap: HomeFit

> Derived from `context/foundation/prd.md` (FR-012), the owner's answers of 2026-12-22 and the codebase as released that day.
> Edit-in-place; the next milestone continues this file. Archive only when an independent roadmap replaces it.
> Items below are listed in dependency order. The "At a glance" table is the index.
> Numbering continues from M-2 (`F-04`, `F-05`, `S-07` to `S-10`), because other documents refer to those items. M-2's full roadmap is in git, commit `97def06`; M-1's is in commit `bdf3bd4`.

## Milestone

**M-3: HomeFit works for people who train three or four days a week** — Status: done

- **Intent:** A person who can train only three or four days gets a week as sound as the five-day one, instead of being asked for days they do not have.
- **Source materials:** `context/foundation/prd.md` (v1), FR-012
- **Done when:** every `F-NN` and `S-NN` below is `done`.
- **Scope anchors:** FR-012, and the parts of FR-003, FR-005, FR-010, FR-013, FR-014 and FR-015 that assume five training days. Every other must-have requirement was delivered in M-1.

## Vision recap

HomeFit tells a person who trains at home what to do today, so that no session starts with searching for a video. The survey accepts only five training days, so a person who trains less often has to promise days they will not keep, and the week is then built on a wrong picture. This milestone lets them state the week they really have.

## North star

**S-11: A person follows a four-day week** — the first week of a different length shows whether the coaching rules hold when the number of days changes.

> "North star" here means the smallest end-to-end slice whose delivery would prove that the milestone works. The owner chose four days first, because it is the closest to today's week.

## At a glance

| ID   | Change ID                     | Outcome (user can …)                                                               | Prerequisites | PRD refs                                               | Status |
| ---- | ----------------------------- | ---------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------ | ------ |
| F-06 | `shorter-week-coaching-rules` | (foundation) the coaching rules say what a three-day and a four-day week look like | —             | FR-012                                                 | done   |
| S-11 | `four-day-week`               | choose four training days and follow a week built for them                         | F-06          | FR-012, FR-003, FR-005, FR-010, FR-013, FR-014, FR-015 | done   |
| S-12 | `three-day-week`              | choose three training days and follow a week built for them                        | S-11          | FR-012, FR-003, FR-005, FR-010, FR-013, FR-014, FR-015 | done   |

## Baseline

What's already in place in the codebase as of `2026-12-22`.
Foundations below assume these are present and do NOT re-scaffold them.

- **Frontend:** present — every page is in HomeFit's own look; the survey asks for exactly five days and exactly two intense days.
- **Backend / API:** present — the survey, today's answer, own workouts, unplanned days and answers about past sessions all work for five days.
- **Data:** present — personal tables with row-level access. The database itself refuses any number of training days other than five.
- **Auth:** present — sign-up, sign-in, sign-out and password reset.
- **Deploy / infra:** present — a push to `main` deploys, and only commits that passed CI can get there.
- **Observability:** partial — request logs from the platform only. Enough for this milestone.
- **Coaching rules:** partial — `context/foundation/coaching-week-spec.md` describes one five-day week. Nothing there covers a shorter one.

## Foundations

### F-06: The coaching rules cover shorter weeks

- **Outcome:** (foundation) the coaching specification says, with sources, what a three-day and a four-day week contain and how they respond to what was done, with worked examples that can be checked automatically.
- **Change ID:** `shorter-week-coaching-rules`
- **PRD refs:** FR-012
- **Unlocks:** `S-11` and `S-12` — neither can be planned until the week it should produce is known.
- **Prerequisites:** —
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - How many cardio and strength days, and how many intense days, does each week hold? — Owner: user, through AI-assisted research. Block: no; this item answers it.
  - Do moving a session, adding an extra one and advising rest work the same way with more free days? — Owner: user, same research. Block: no.
  - The PRD says "five training days" in several requirements. Is it updated here or with `S-11`? — Owner: user. Block: no.
- **Risk:** First, because good advice matters most in this milestone, and shortening the five-day week without research would be a guess. It changes documents and examples only, not the app. The five-day rules must stay as they are.
- **Status:** done

## Slices

### S-11: A person follows a four-day week

- **Outcome:** user can choose four training days in the survey and get a week, a daily answer and a response to what they log that are built for four days.
- **Change ID:** `four-day-week`
- **PRD refs:** FR-012, FR-003, FR-005, FR-010, FR-013, FR-014, FR-015
- **Prerequisites:** F-06
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - What happens to the current week when a person changes from five days to four in the middle of it? — Owner: user. Block: no.
  - How does the survey ask for the number of days? Every line needs approval. — Owner: user. Block: no.
- **Risk:** Before three days, because it is the smaller step away from what works. People with a five-day week must see no change. It needs a database change, which goes to production before the code that uses it.
- **Status:** done

### S-12: A person follows a three-day week

- **Outcome:** user can choose three training days in the survey and get a week, a daily answer and a response to what they log that are built for three days.
- **Change ID:** `three-day-week`
- **PRD refs:** FR-012, FR-003, FR-005, FR-010, FR-013, FR-014, FR-015
- **Prerequisites:** S-11
- **Parallel with:** —
- **Blockers:** —
- **Unknowns:**
  - What do the survey's note on the number of chosen days and the reason for rest in a full week say for three days? `trainingDaysNote` in `SurveyForm.tsx` and `unplannedRestReason` in `copy.ts` have 4 and 5 typed in, so adding 3 to `TRAINING_DAY_COUNTS` does not update them. New lines need approval. — Owner: user. Block: no.
- **Risk:** Last, because it differs most from the five-day week: with four free days, most visits can fall on a day without a planned session. It reuses what `S-11` changes in the survey and the plan.
- **Status:** done

## Backlog Handoff

| Roadmap ID | Change ID                     | Suggested issue title                                   | Ready for `/10x-plan` | Notes                                                                            |
| ---------- | ----------------------------- | ------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------- |
| F-06       | `shorter-week-coaching-rules` | Settle the coaching rules for three- and four-day weeks | yes                   | Start here, with research first: `/10x-new-research shorter-week-coaching-rules` |
| S-11       | `four-day-week`               | Let a person plan and follow a four-day week            | no                    | Waiting on F-06                                                                  |
| S-12       | `three-day-week`              | Let a person plan and follow a three-day week           | no                    | Waiting on S-11                                                                  |

## Open Roadmap Questions

1. **When will people other than the owner use the app?** — they need sign-up and reset emails that arrive, which takes an email service of our own. Owner: user. Block: none of the items here.
2. **What is the expected request rate?** — carried over from the PRD. Owner: user. Block: no (the small-user-base assumption holds until contradicted).
3. **What is the expected data volume?** — carried over from the PRD. Owner: user. Block: no.

## Parked

- **Moving a planned session to another day from the calendar** — Why parked: the owner chose the smaller calendar on 2026-12-20; it needs new coaching rules.
- **Choosing the type and intensity of a future day** — Why parked: same decision; it would let a person override the coach.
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
- **M-3: HomeFit works for people who train three or four days a week** (`shorter-training-weeks`) — closed 2026-12-28. A person can choose three, four or five training days and gets a week, a daily answer and advice on free days built for that number; live in production.

## Done

(Empty on first generation. `/10x-archive` appends an entry here when a change whose `Change ID` matches an item is archived.)

- **F-06: (foundation) the coaching specification says, with sources, what a three-day and a four-day week contain and how they respond to what was done, with worked examples that can be checked automatically** — Archived 2026-12-23 → `context/archive/2026-12-22-shorter-week-coaching-rules/`. Lesson: —.
- **S-11: user can choose four training days in the survey and get a week, a daily answer and a response to what they log that are built for four days** — Archived 2026-12-28 → `context/archive/2026-12-23-four-day-week/`. Lesson: —.
- **S-12: user can choose three training days in the survey and get a week, a daily answer and a response to what they log that are built for three days** — Archived 2026-12-28 → `context/archive/2026-12-28-three-day-week/`. Lesson: —.
