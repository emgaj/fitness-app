# Changed Weeks, Rollback and the Calendar by Keyboard — Plan Brief

> Full plan: `context/changes/testing-changed-weeks-and-rollback/plan.md`
> Research: `context/changes/testing-changed-weeks-and-rollback/research.md`

## What & Why

Phase 5 of the test plan. A wrong day's plan is what the owner fears most, and nothing tests it for a person who changes the
number of training days with a week already started. The calendar by keyboard and a safe rollback are the other two gaps.

## Starting Point

The app behaves as the spec says in every case inspected, but three small faults pass all service tests. No walk edits a saved survey or
uses the keyboard, and the README warns about rollbacks only after the command.

## Desired End State

Each named fault makes a test fail. A person who rolls back checks first, and knows which commit they go back to.

## Key Decisions Made

| Decision                | Choice                          | Why (1 sentence)                                                       | Source   |
| ----------------------- | ------------------------------- | ---------------------------------------------------------------------- | -------- |
| Layer for changed weeks | `getToday` with the fake client | It joins survey, stored days and marks without a browser               | Research |
| Rollback                | A better instruction, no script | Rollbacks are rare, the fault is visible and rolling forward undoes it | Owner    |
| Dropped, unanswered day | Leave the behaviour, note it    | It follows rule P8 as written                                          | Owner    |
| Saved survey, keyboard  | One browser walk each           | Only a browser runs the form's state and the tab order                 | Research |

## Scope

**In scope:** three groups of unit-level tests, two walks, the README's rollback section, the test plan.

**Out of scope:** app behaviour, a rollback script, password-reset gaps, other browsers.

## Architecture / Approach

Cheapest layer first. Expected values come from the coaching spec, and each test is seen to fail with a named fault.

## Phases at a Glance

| Phase                   | What it delivers                               | Key risk                           |
| ----------------------- | ---------------------------------------------- | ---------------------------------- |
| 1. Changed weeks        | Tests for dropped, moved and never-opened days | Expected values copied from output |
| 2. Browser walks        | Saved survey reduced; calendar by keyboard     | A walk that depends on the weekday |
| 3. Rollback instruction | Check first, find the commit, a plain rule     | The rule goes out of date          |
| 4. Test plan and checks | Notes, the Phase 5 row, a green branch         | None known                         |

**Prerequisites:** local Supabase running, port 4321 free.
**Estimated effort:** one session.

## Open Risks & Assumptions

- The rollback check can still be skipped.
- Chromium only.

## Success Criteria (Summary)

- A fault in how a changed week uses stored history no longer goes unnoticed.
- Every calendar day can be reached, opened and logged by keyboard, and a test proves it.
- The rollback check comes before the rollback command.
