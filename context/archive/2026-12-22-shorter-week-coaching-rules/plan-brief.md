# Coaching Rules for Three- and Four-Day Weeks — Plan Brief

> Full plan: `context/changes/shorter-week-coaching-rules/plan.md`
> Research: `context/changes/shorter-week-coaching-rules/research.md`

## What & Why

HomeFit plans only five training days a week. This change writes down what a good three-day and four-day week looks like, with examples that a script checks. The app is built from these rules later, so they have to be right first.

## Starting Point

The coaching rules describe one five-day week, with 43 checked examples. Copying them to four days leaves 21 of 210 choices of days without a plan.

## Desired End State

Every choice of three, four or five training days has a clear week and a clear answer for each day. A script proves it for all 525 choices on every release. People with five days see no difference.

## Key Decisions Made

| Decision                              | Choice                                                                           | Why                                                                     | Source   |
| ------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------- |
| Four-day week                         | 2 strength + 2 cardio, 2 intense                                                 | Keeps strength twice a week and works for every choice of days          | Plan     |
| Three-day week                        | 2 strength + 1 cardio                                                            | The guidelines ask for strength at least twice a week                   | Research |
| Intense days in a three-day week      | 1                                                                                | Two of three hard days is too much, and some choices would have no plan | Research |
| Strength the day after intense cardio | Light, only where the days allow nothing else                                    | Gives the 28 otherwise impossible choices a week                        | Research |
| When a shorter week recommends rest   | When sessions done plus sessions still planned reach the number of training days | The app then never makes the week longer on its own                     | Plan     |
| PRD wording                           | Changes with `S-11`                                                              | The PRD keeps matching the live app                                     | Plan     |

## Scope

**In scope:**

- The coaching specification, version 5
- The week checker and new examples for four and three days
- A guard so that the app's tests run only the weeks the app supports

**Out of scope:**

- The app, the survey, the database and all wording
- Any five-day rule or existing example
- Changing the number of days in the middle of a week (`S-11`)

## Architecture / Approach

Four new rules (T8 four days, T9 three days, T10 light strength, U8 rest) sit beside the five-day rules. The checker applies them to every choice of days. The examples become the target that `S-11` and `S-12` build against.

## Phases at a Glance

| Phase                              | What it delivers                                         | Key risk                                                                          |
| ---------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1. Four-day week and the rest rule | Four-day rules, checker, examples and test guard         | A five-day answer changes by accident; the unchanged 43 examples guard against it |
| 2. Three-day week                  | Three-day rules, examples and the check over 525 choices | The single intense day meets the beginner limits in an untested way               |

**Prerequisites:** none.
**Estimated effort:** two phases, one commit each plus a closing commit.

## Open Risks & Assumptions

- No study compares three, four and five days directly. The number of intense days is a convention.
- Shorter weeks give less exercise, so weight loss will be slower. The app must not promise the same result.
- In 1 of 210 four-day choices, following every recommendation gives one strength session instead of two. The rules record this.

## Success Criteria (Summary)

- Every choice of three or four days has a week that follows the recovery rules.
- Following the app's advice never leads to more sessions than the person planned in a shorter week.
- Nothing changes for people with five days.
