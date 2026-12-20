# First Stryker run: what the existing tests miss

- **Date**: 2026-12-20, on commit `9a5335f`, with Stryker 10.2.0 and its Vitest runner
- **Result**: 1,845 faults, 1,693 caught, 152 missed: 91.8%. No test or app code was changed.

| Module                  | Score | Missed |
| ----------------------- | ----- | ------ |
| own-workout.ts          | 95.7% | 4      |
| day-path.ts             | 94.4% | 12     |
| session-confirmation.ts | 94.3% | 13     |
| recorded-sessions.ts    | 92.3% | 6      |
| coaching-week.ts        | 91.6% | 55     |
| todays-pick.ts          | 90.1% | 50     |
| local-date.ts           | 84.0% | 12     |

## How the missed faults were judged

- `coaching-week.ts`: each missed fault was compared with the original over 5,250 simulated days of surveys, sessions, moves and extra sessions. A difference proves that the fault matters. No difference is not proof, so those were also read against the spec.
- The other modules: by reading the code. A test for each gap will confirm or refute it.

## Gaps worth a test: 14 behaviours, 34 faults

None of these is a bug in the app today. Each is a rule that could break without a test failing.

| #   | Behaviour no test protects                                                                                           | Source         | Where                     | Faults | Evidence                           |
| --- | -------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------- | ------ | ---------------------------------- |
| 1   | On an unplanned day, a beginner is told to rest after a session in weeks 1 and 2, not later and not after a day off  | G1, U2         | coaching-week.ts:50, 418  | 4      | simulated                          |
| 2   | Without experience of a type, its intense sessions stay out through week 4                                           | G2             | coaching-week.ts:52, 53   | 2      | simulated                          |
| 3   | Which day gets the second strength session when two days fit equally well                                            | T3             | coaching-week.ts:77       | 2      | simulated                          |
| 4   | A moved session counts as off-plan, so the next days get lighter                                                     | D9, M1, M2, M9 | coaching-week.ts:192      | 2      | simulated                          |
| 5   | Cardio turns into strength only if yesterday was not strength, the week has fewer than two, and the streak is cardio | M5, M6         | coaching-week.ts:273, 274 | 5      | simulated, except the limit of two |
| 6   | One intense off-plan day alone does not make the next day light                                                      | M9             | coaching-week.ts:286      | 1      | simulated                          |
| 7   | Only strength gives up the week's last intense session, never cardio                                                 | M11            | coaching-week.ts:295      | 1      | simulated                          |
| 8   | An intense session can be moved to today after a day off, or after a lighter or different session                    | U3, H2, H3     | coaching-week.ts:401, 402 | 5      | simulated                          |
| 9   | Preferred trainers from the survey reach today's videos                                                              | FR-004         | todays-pick.ts:246        | 1      | read                               |
| 10  | Videos rotate correctly whatever order the rows and videos arrive in                                                 | Q6             | todays-pick.ts:88, 147    | 2      | read                               |
| 11  | "You moved today's session" appears only on the day it was moved from                                                | D1 of S-06     | todays-pick.ts:330        | 2      | read                               |
| 12  | An unexpected exception becomes the dashboard's error message                                                        | risk #1        | todays-pick.ts:439, 440   | 3      | not run by any test                |
| 13  | A row stored for an extra session is rebuilt when the day becomes a planned one with the same session                | F1             | todays-pick.ts:159        | 1      | read                               |
| 14  | An advised rest after an intense run is still shown when the past cannot be read                                     | D8             | coaching-week.ts:132      | 3      | read                               |

## The other 118 faults

Left alone on purpose. They fall into these groups:

- **No visible difference.** The result is the same by another route: a missing read that would raise an exception still ends as the same error, an early check that a later one repeats, a comparison of two values that are never equal, a limit that other rules already guarantee (H3 in U3, the corrective type in U4).
- **Prevented by the database.** For example a completed survey with an answer missing.
- **Invisible to these tests.** Lists of database columns and sort orders, because the fake `fetch` ignores them. `npm run smoke` uses a real database.
- **Too rare or too minor to pin.** The wording of internal errors, or an extra session on a weekday that became a training day since, with exactly the same session.

## Result after the new tests

All 14 behaviours now have a test, and Stryker confirms that all 34 faults are caught. The app code did not change: each test passed against it the first time, with the expected value taken from the spec.

| Module           | Before | After |
| ---------------- | ------ | ----- |
| coaching-week.ts | 91.6%  | 95.4% |
| todays-pick.ts   | 90.1%  | 91.9% |
| All seven        | 91.8%  | 93.6% |

The 118 faults that are still missed are the ones left alone above. The tests are in `coaching-week.test.ts`, `todays-pick.test.ts` and `get-today.test.ts`.
