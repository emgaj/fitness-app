<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Coaching rules for three- and four-day weeks

- **Plan**: context/changes/shorter-week-coaching-rules/plan.md
- **Scope**: Full plan (`c6902af..395f15d`)
- **Reviewed phases**: 1, 2
- **Date**: 2026-12-22
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 4 warnings, 3 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

An independent implementation written from the specification text gave the same templates and followed
weeks as the checker, for every choice of days in all 11 gate states, and the same 65 example answers.
`npm run release-build` passed on the reviewed commit (1,180 tests, 65 examples). The lint fix
`a8b45a2` was not in the plan; the owner approved it separately.

## Findings

### F1 — The lost strength session affects more people than the specification says

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: context/foundation/coaching-week-spec.md:471
- **Detail**: The accepted risk names one choice, Mon/Tue/Thu/Sun with Thu and Sun intense. With an empty
  previous week, Mon/Tue/Thu/Sat with Tue and Sat intense (the days of WE-5) also ends with one strength
  session when only one intense session is allowed (`B = 1`) or strength is capped. Confirmed by replay.
  The reviewer also found Tue/Wed/Fri/Sun with Wed and Sun intense after a followed template week; the
  checker's replay confirmed it during the fix. Three- and five-day weeks are not affected. The owner accepted
  the risk on the smaller count.
- **Fix A ⭐ Recommended**: Correct the accepted risk and make the checker assert the exact choices
  - Strength: The rules stay as approved, and any later change to the affected choices is noticed.
  - Tradeoff: These people still get one strength session in such a week.
  - Confidence: HIGH — the affected choices are computed by the checker's own replay.
  - Blind spot: Only an empty and a template previous week were tried.
- **Fix B**: Change the unplanned-day rule so that a move never costs a strength session
  - Strength: Keeps two strength sessions for everyone who follows the advice.
  - Tradeoff: Changes a rule shared with five-day weeks or adds a special case; needs its own plan.
  - Confidence: MEDIUM — no such rule has been designed or tested.
  - Blind spot: Effect on the other choices is unknown.
- **Decision**: FIXED via Fix A

### F2 — No example covers a tie in the three-day placement

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/week-check.mjs:119
- **Detail**: T9 step 2 takes the earlier day on a tie. Reversing that in the checker leaves all 65 cases
  green, so the app could later be built the wrong way unnoticed. 7 of the 105 choices have such a tie.
- **Fix**: Add a template example for Mon/Thu/Fri with Mon intense: `S-I`, `S-M`, `C-M`.
- **Decision**: FIXED

### F3 — The followed-week check passes when nothing is followed

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/week-check.mjs:1034
- **Detail**: The check only rejects more than N sessions, so a `followWeek` that returns no sessions
  passes. Every followed shorter week holds exactly N sessions.
- **Fix**: Require exactly N sessions and reword the check's name. Tried on a copy: the real rules pass and
  the empty week fails.
- **Decision**: FIXED

### F4 — Template rules T2–T5 do not say which weeks they cover

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/coaching-week-spec.md:24, 177-180
- **Detail**: The plan asked for T4 and T5 to name five days. Only the introduction does, while line 24 says
  that a rule without a number of days holds for every week. Read literally, T5 (no light session)
  contradicts T10, and T2 (two intense days) contradicts T9.
- **Fix**: Start T4 and T5 with "Five days." and T2 and T3 with "Five and four days."
- **Decision**: FIXED

### F5 — Some sentences are inaccurate or out of date

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/foundation/coaching-week-spec.md:68, 227, 241, 265, 413, 423; context/foundation/test-plan.md:568
- **Detail**: "Always ended the week with 5 or 6 sessions", "1 of 210" and "12 of 105" hold only for a
  regularly active person. G6 says "both `I` sessions", though a three-day week has one. H1, P9 and the
  inputs table name T3 but not T9. The E13 row leaves out a caveat recorded in `research.md`. The test
  plan says the app's tests run every fixture.
- **Fix**: Correct these sentences; no rule changes.
- **Decision**: FIXED

### F6 — The checker's description promises more than it does

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: scripts/week-check.mjs:10, 502, 873; context/foundation/coaching-week-spec.md:584
- **Detail**: The header says the reference implementation never decides an invariant, but the U8 and G5
  checks call its functions. The specification says every invariant has a self-test; G5, "`I` only on an
  intense day" and the P9 replay have none.
- **Fix**: Count the room separately in `checkRoom`, name the G5 exception in the header, and add the three
  self-tests.
- **Decision**: FIXED

### F7 — Two consequences of the rules are not written down

- **Severity**: 👁 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: context/foundation/coaching-week-spec.md:185, 314
- **Detail**: T10 keeps strength light even when the intense cardio before it was moved or skipped. U8's
  promise of at most N sessions does not cover a person's own workouts.
- **Fix**: Add one line for each.
- **Decision**: FIXED
