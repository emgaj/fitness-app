# Coaching Rules for Three- and Four-Day Weeks Implementation Plan

## Overview

Extend the coaching specification with a four-day and a three-day weight-loss week (roadmap F-06, FR-012), each with checked examples. The five-day rules and the app do not change. `S-11` and `S-12` later build the app against these examples.

## Current State Analysis

- `context/foundation/coaching-week-spec.md` (version 4) defines one week: five training days, two intense days, 210 choices.
- `scripts/week-check.mjs` checks 43 examples against it, all with five training days, and replays all 210 weeks. It runs in `release-build`, so a red checker stops every release.
- `src/lib/services/coaching-week.test.ts` runs every example through the app's code. That code accepts five days only (`src/lib/services/coaching-week.ts:109` throws unless there are two intense days), so a shorter example would fail `npm test`.
- Copying today's placement fails for 21 of 210 four-day choices (research, "Placement").

## Desired End State

The specification (version 5) says what a person with four or three training days gets on every day, for each of the 210 four-day and 105 three-day choices. `npm run week-check` proves it for all 525 choices of days. Every five-day example has the same answer as today, and no file that the app runs has changed.

### Key Discoveries:

- With the rules below, every choice has a week, and a followed week returns itself: 151,200 replays (all choices × 80 activity and experience answers × progression weeks 1–6) with no difference. This was a scratch simulation; the checker must reproduce it.
- `S-L` is needed in 21 of 210 four-day and 7 of 105 three-day weeks. M7 already gives `S-L` on the day after `C-I`, so the map needs no change.
- Counting only the finished sessions still let the app add one for 1 of 210 four-day and 12 of 105 three-day followers. Counting the sessions still planned as well gave none, also when any set of days in the week was missed (40,320 weeks, one regularly active profile).
- The checker finds rule IDs with `[TGHPMU]\d+` in spec tables (`scripts/week-check.mjs:948`). Every new ID needs a covering example in the same phase, or the check fails.

## What We're NOT Doing

- No change to the app, the survey, the database or any wording. `src/` changes only in one test file.
- No change to a five-day rule or to an existing example's answer. The five-day limit of six sessions stays.
- No PRD update. It comes with `S-11`, when people can choose four days.
- No answer to what happens when a person changes the number of days in the middle of a week. That belongs to `S-11`.
- No change to M1. In 1 of 210 four-day choices (Mon, Tue, Thu, Sun with Thu and Sun intense), a person who takes every recommended path does one strength session instead of two, because M1 gives rest on Thursday. The specification lists it as an accepted risk.
- No limit on early moves. An eager person can still finish a shorter week early, as in the five-day week.
- No two-day or six-day week.

## Implementation Approach

New rule IDs carry the new behaviour, so an example can point at them and the coverage check demands one:

| ID  | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T8  | **Four days.** `S-I`, `C-I`, `S-M`, `C-M`, with `I` on the two intense days. T2 and T3 choose the days. If T3 has no candidate, repeat T3 without the exclusion of the day after `C-I`. The remaining day gets `C-M`                                                                                                                                                                                                                          |
| T9  | **Three days.** Two strength and one cardio, with `I` on the one intense day `x`; the other two days are `a` and `b`. (1) If `a` and `b` are not adjacent and neither is the day after `x`: `C-I` on `x`, `S-M` on both. (2) Otherwise, if one of them is at `cdist ≥ 2` from `x`: `S-I` on `x`, `S-M` on the one furthest from `x` (the earlier in Mon–Sun order on a tie), `C-M` on the other. (3) Otherwise `C-I` on `x` and `S-M` on both |
| T10 | **Light strength after intense cardio.** Shorter weeks only, after the gates: an `S-M` on the cyclic successor of a day that still holds `C-I` becomes `S-L`. If the gates reduced that `C-I` to `C-M`, `S-M` stays                                                                                                                                                                                                                           |
| U8  | **Room in a shorter week.** With N = 3 or 4 training days, U5 highlights the one-off only if the sessions recorded this week before today, plus the later planned days whose answer is a session, are fewer than N. Otherwise U6 rests with `weekly_cap`. With five days the limit stays at 6 recorded sessions                                                                                                                               |

T1–T7 become explicitly five-day rules where they depend on the number of days. "Adjacent" and "the day after" stay cyclic, as in T3.

## Critical Implementation Details

- **State sequencing** — T10 runs after the gates and T3 before them. Applying T10 first would leave a needless `S-L` in every week whose `C-I` is reduced.
- **State sequencing** — in the exhaustive check, G5's expected `I` types must be limited to the types the placement put on an intense day; a three-day week has only one. The budget `B` itself does not change.

## Phase 1: Four-day week and the rest rule

### Overview

The specification, the checker and the examples cover four days. The app's tests run only the examples for weeks the app supports.

### Changes Required:

#### 1. Specification

**File**: `context/foundation/coaching-week-spec.md`

**Intent**: Describe the four-day week and the rest rule for shorter weeks, without touching what a five-day person gets.

**Contract**:

- Frontmatter: version 5, `updated`, and `S-11`, `S-12` in `roadmap_refs`. The title line no longer says only "five-day".
- Inputs: `training_days` may hold 4 or 5 days, with 2 intense days. State that the survey and the database accept only five until `S-11`.
- Template: T8 and T10 as above. T1, T4, T5, T6 and T7 name five days. State the counts for four days (210 choices, 21 with `S-L`) and that the checker proves totality by enumeration.
- P6 and P9: "the week stays at five sessions" and "210 templates" cover the shorter week too.
- U5, U6 and U8, the tunable conventions table and the Consumers table. `weekly_cap` keeps its code; note that its approved wording names six sessions, so `S-11` must propose new wording.
- "Version 5" under Changes from research: reasons, evidence E12–E14 with links, the statement that no study compares three, four and five days directly, and the volume limit (three 45-minute sessions are 135 minutes).
- Accepted risks: the M1 case above, and the lower weekly volume.
- Correct the three paths that point at `context/changes/coaching-week-spec/`; that folder is in `context/archive/2026-10-04-coaching-week-spec/`.
- A worked example WE-5 (below).

#### 2. Checker

**File**: `scripts/week-check.mjs`

**Intent**: Check weeks of different lengths with the same independent invariants, so a wrong four-day rule fails here before anyone builds on it.

**Contract**:

- `SPEC_VERSION` 5. Answers may have 4 or 5 training days with 2 intense days; other lengths are still refused.
- `placeTemplate` follows T8 for four days; `buildProfile` applies T10 after the gates. The five-day path gives the same output as before.
- `checkTemplateInvariants` expects the composition for the week's length. `S-L` is allowed only in a shorter week, only on the successor of a `C-I`, and is required there. `S-M` on that successor stays an error.
- `unplannedDecision` and `checkUnplannedDayCase` use U8 for shorter weeks. The coverage check requires that U8 decides an answer in a passing example.
- `checkAllTemplates` covers four days too: 210 choices × 11 gate states, and exactly 21 choices with `S-L` at the full budget. A wrong count fails.
- A new exhaustive check follows the highlighted path for a whole week in every shorter choice and gate state, and fails if the week ends with more sessions than training days.
- Negative self-tests for the new invariants: an `S-M` after `C-I`, an `S-L` anywhere else, and a one-off without room must each be rejected.

#### 3. Examples

**File**: `context/foundation/coaching-week-fixtures.json`

**Intent**: Give `S-11` exact answers to build against, for each part of the four-day behaviour.

**Contract**: `spec_version` 5, and T8, T10 and U8 in `rules`. Existing cases stay byte-for-byte the same. New cases start with `4D-`, except WE-5, and cover:

- WE-5 (template): Mon, Tue, Thu, Sat with Tue and Sat intense gives `C-M`, `S-I`, `S-M`, `C-I`.
- Template with `S-L`: Mon–Thu with Mon and Wed intense gives `S-I`, `C-M`, `C-I`, `S-L`.
- The same week in a gate week, where the strength session stays `S-M`.
- Recompute after a changed session, and after a move that releases its day.
- A planned day answered by the map after an own workout.
- Unplanned day: a move, rest by U8 while a planned session is still ahead, rest by U8 when four are done, and a one-off after a missed day.

#### 4. Test guard

**File**: `src/lib/services/coaching-week.test.ts`

**Intent**: Run only the examples whose number of training days the app supports, so the new ones do not fail before `S-11`.

**Contract**: One named list of supported lengths (`[5]`), applied where the cases are loaded, so `templateCases`, `recomputeCases`, `plannedDayCases` and `unplannedDayCases` all use it. A test asserts that exactly 43 supported cases remain, so the filter cannot drop a five-day example. `S-11` adds 4 to the list.

#### 5. Agent rules

**File**: `AGENTS.md`

**Intent**: Say that the examples also cover shorter weeks, and that the app's tests skip those until the app supports them.

**Contract**: One sentence in Testing, next to the description of `coaching-week.test.ts`.

### Success Criteria:

#### Automated Verification:

- Week check passes with the four-day examples: `npm run week-check`
- The 43 existing examples are unchanged compared with `c6902af`
- All tests pass, and the 43 five-day examples still run: `npm test`
- All release checks and the build pass: `npm run release-build`
- Only `src/lib/services/coaching-week.test.ts` changed under `src/`

#### Manual Verification:

- Breaking T10 or U8 in the checker's rules makes `npm run week-check` fail
- The four-day rules read clearly and match the owner's decisions

**Implementation Note**: The agent runs the checks, including the deliberate break, itself. The owner approves the rules and the commit.

---

## Phase 2: Three-day week

### Overview

The specification, the checker and the examples cover three days with one intense day.

### Changes Required:

#### 1. Specification

**File**: `context/foundation/coaching-week-spec.md`

**Intent**: Describe the three-day week.

**Contract**: T9 as above; Inputs allow 3 training days with 1 intense day; G5 states that a single `I` slot stays unless its type is capped or the budget is 0; the counts for three days (105 choices: 42 by step 1, 56 by step 2, 7 by step 3); worked example WE-6. "Version 5" records the choice of two strength sessions over two cardio sessions and its cost for cardio volume.

#### 2. Checker

**File**: `scripts/week-check.mjs`

**Intent**: Extend the checks to three days.

**Contract**: The number of intense days follows from the number of training days (3 → 1, 4 and 5 → 2). `placeTemplate` follows T9. The exhaustive replay covers 210 + 210 + 105 = 525 choices × 11 gate states and asserts the 42, 56 and 7 split. The followed-week check includes three days. The list of worked examples becomes WE-1 to WE-6.

#### 3. Examples

**File**: `context/foundation/coaching-week-fixtures.json`

**Intent**: Give `S-12` exact answers to build against.

**Contract**: T9 in `rules`. New cases start with `3D-`, except WE-6, and cover:

- WE-6 (template): Mon, Wed, Fri with Wed intense gives `S-M`, `C-I`, `S-M`.
- Step 2: Mon, Tue, Sat with Sat intense gives `C-M`, `S-M`, `S-I`.
- Step 3: Mon, Tue, Wed with Tue intense gives `S-M`, `C-I`, `S-L`.
- Gate weeks: no `I` in week 1, and a capped type that loses its only `I`.
- Recompute after an own workout, and after a move.
- Unplanned day: a move; rest by U8 on Wed after `C-M` on Mon and `S-M` on Tue, with `S-I` still planned on Sat; and a one-off after a missed day.

### Success Criteria:

#### Automated Verification:

- Week check passes over all 525 choices of days: `npm run week-check`
- The week check still finishes within 10 seconds
- The 43 five-day examples are still unchanged compared with `c6902af`
- All tests pass: `npm test`
- All release checks and the build pass: `npm run release-build`

#### Manual Verification:

- Breaking T9 in the checker's rules makes `npm run week-check` fail
- The three-day rules read clearly and match the owner's decisions

**Implementation Note**: As in phase 1.

---

## Testing Strategy

### Unit Tests:

- The guard in `coaching-week.test.ts` keeps exactly the 43 five-day examples.
- The checker's negative self-tests prove that each new invariant rejects a violation.

### Integration Tests:

- `npm run week-check` replays every choice of days in every gate state and follows the recommendations for a whole shorter week.
- No browser or smoke test: nothing a person can see changes.

### Manual Testing Steps:

1. Disable T10, U8 and later T9 one at a time in the checker, confirm that it fails, and restore the file.
2. Compare the 43 existing examples with `c6902af`.
3. Read the new rules beside the decisions in the brief.

## Performance Considerations

`npm run week-check` takes about 3 seconds through npm today and runs in every release. The followed-week check adds 315 weeks per gate state. Missed days are covered by examples, not by enumeration.

## Migration Notes

None. No stored data changes. `S-11` needs a database change before the survey accepts four days.

## References

- Related research: `context/changes/shorter-week-coaching-rules/research.md`
- Earlier evidence E1–E11: `context/archive/2026-10-04-coaching-week-spec/research.md`
- Placement and exhaustive check today: `scripts/week-check.mjs:103`, `scripts/week-check.mjs:888`
- Roadmap item F-06: `context/foundation/roadmap.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Four-day week and the rest rule

#### Automated

- [x] 1.1 Week check passes with the four-day examples: `npm run week-check` — 4c549a0
- [x] 1.2 The 43 existing examples are unchanged compared with `c6902af` — 4c549a0
- [x] 1.3 All tests pass, and the 43 five-day examples still run: `npm test` — 4c549a0
- [x] 1.4 All release checks and the build pass: `npm run release-build` — 4c549a0
- [x] 1.5 Only `src/lib/services/coaching-week.test.ts` changed under `src/` — 4c549a0

#### Manual

- [x] 1.6 Breaking T10 or U8 in the checker's rules makes `npm run week-check` fail — 4c549a0
- [x] 1.7 The four-day rules read clearly and match the owner's decisions — 4c549a0

### Phase 2: Three-day week

#### Automated

- [x] 2.1 Week check passes over all 525 choices of days: `npm run week-check` — 8c8c0c4
- [x] 2.2 The week check still finishes within 10 seconds — 8c8c0c4
- [x] 2.3 The 43 five-day examples are still unchanged compared with `c6902af` — 8c8c0c4
- [x] 2.4 All tests pass: `npm test` — 8c8c0c4
- [x] 2.5 All release checks and the build pass: `npm run release-build` — 8c8c0c4

#### Manual

- [x] 2.6 Breaking T9 in the checker's rules makes `npm run week-check` fail — 8c8c0c4
- [x] 2.7 The three-day rules read clearly and match the owner's decisions — 8c8c0c4
