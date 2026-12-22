---
date: 2026-12-22T17:24:14+0100
researcher: emgaj
git_commit: c6902afd6dd5ea1cdb74ad2a282662567313c543
branch: main
repository: fitness-app
topic: "Coaching rules for three-day and four-day weight-loss weeks"
tags: [research, coaching-week, survey, training-days, FR-012]
status: complete
last_updated: 2026-12-22
last_updated_by: emgaj
---

# Research: Coaching rules for three-day and four-day weight-loss weeks

## Research Question

What should a three-day and a four-day week contain (cardio and strength, intense days, recovery), how do moves, one-off sessions, rest advice and rebalancing work with more free days, and what in the project assumes five training days? The five-day rules must not change.

## Summary

1. **Four days: two strength and two cardio, with two intense days** (`S-I`, `C-I`, `S-M`, `C-M`). It is the five-day week without one moderate cardio session.
2. **Three days: two strength and one cardio, with one intense day.** The strength floor of two a week is evidence-tagged (E3), so the shorter week gives up cardio sessions first.
3. **Today's placement rule fails for 21 of the 210 possible four-day choices.** Copying the five-day rule would make the app fail for those people. Allowing light strength (`S-L`) on the day after intense cardio fixes all 21, and the 7 equivalent three-day cases.
4. **The unplanned-day advice must change for shorter weeks.** With today's limit of six sessions, a person who trains three days and follows the app's advice every day ends the week with five or six sessions. That breaks the PRD rule that the app never grows the week on its own.
5. **The counterbalancing map (M1–M12), the gates' durations and the hard constraints can stay as they are.** With the weeks above, every template replayed as history returns itself.
6. **A shorter week gives less volume.** E12 counts cardio minutes only: with 45-minute sessions, five days hold 135 minutes of cardio, four days 90 and three days 45, while more than 150 may be needed for clinically important loss. The app should not promise the same result.

The owner accepted points 2 and 4 on 2026-12-22 (see Open Questions). Point 1 was accepted during planning the same day.

## Detailed Findings

### Evidence

E1–E11 are in `context/archive/2026-10-04-coaching-week-spec/research.md` ("Evidence summary"). New sources are E12–E14. They were read as abstracts, press releases or search summaries, not as full papers.

| #   | Finding                                                                                                                                                                                                                                                                           | Source                                                                                                                                    |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| E12 | Each 30 minutes a week of aerobic exercise goes with 0.52 kg less body weight, in 109 trials of adults with overweight or obesity. More than 150 minutes a week at moderate or higher intensity may be needed for clinically important loss                                       | [Jayedi 2024](https://pubmed.ncbi.nlm.nih.gov/39724371/)                                                                                  |
| E13 | When the workload is matched, aerobic, resistance and combined training change fat mass, body mass and fat-free mass similarly (36 studies, 1,564 participants). In trials of 10 weeks or more, aerobic training beat resistance training on fat mass and kept less fat-free mass | [Meta-analysis, PMC12107660](https://pmc.ncbi.nlm.nih.gov/articles/PMC12107660/)                                                          |
| E14 | 75 minutes of interval training a week, done once or in three sessions, reduced fat mass against a control group after 16 weeks: 0.8 kg and 1.0 kg (105 people per group, central obesity)                                                                                        | [HKU trial, NCT04887454](https://clinicaltrials.gov/study/NCT04887454), [press release](https://www.eurekalert.org/news-releases/1128229) |

The 2026 ACSM stand again asks for all major muscle groups at least twice a week ([ACSM](https://acsm.org/resistance-training-guidelines-update-2026/)), which supports E3.

**Gap:** no trial was found that compares three, four and five training days at equal volume for weight loss. The number of intense days and the exact order of sessions are therefore conventions, not findings.

### What each week contains

| Week                  | Sessions                                                       | Intense days | Basis                                                                                                           |
| --------------------- | -------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------- |
| Five days (unchanged) | `S-I`, `C-I`, `S-M`, `C-M`, `C-M`                              | 2            | E1–E3, E5                                                                                                       |
| Four days             | `S-I`, `C-I`, `S-M`, `C-M`                                     | 2            | E3 keeps two strength; E5 allows 2–3 hard sessions; E1 and E12 argue for as much cardio as fits                 |
| Three days            | `C-I`, `S-M`, `S-M`; if that does not fit, `S-I`, `S-M`, `C-M` | 1            | E3 keeps two strength; D5 gives a single intense session to cardio; one hard day in three is a convention (E11) |

Alternatives for three days:

- **One strength and two cardio.** Closer to E1 and E12 for fat loss, but it breaks the strength floor. The map works against it too: M6 protects two strength sessions, and in all 105 choices the replayed week came back different for at least one of the five profiles tried.
- **Two intense days.** Allowed by E5, but two of three sessions are then hard, and 14 of the 105 choices have no valid week even with light strength allowed.

### Placement

All possible choices were enumerated with a copy of the current rules (`src/lib/services/coaching-week.ts:59-87`). "Valid" means: no strength on consecutive days across the Sunday–Monday boundary (H1), no intense sessions of the same type on consecutive days (H2), and no strength the day after `C-I` (T3).

| Week                                      | Choices | No valid week today | After allowing `S-L` after `C-I` |
| ----------------------------------------- | ------- | ------------------- | -------------------------------- |
| Five days, 2 intense                      | 210     | 0                   | —                                |
| Four days, 2 intense                      | 210     | 21                  | 0                                |
| Three days, 1 intense, type chosen by fit | 105     | 7                   | 0                                |

- **Four days.** The 21 choices are spread over 14 of the 35 possible training weeks; for example Mon–Thu with Mon and Wed intense. Each of these weeks also has intense pairs that do work. `placeTemplate` throws for these choices (`coaching-week.ts:81`).
- **Three days.** The 7 choices are three days in a row with the middle one intense. Of the other 98 choices, 42 can hold intense cardio and 56 need intense strength.
- **Why `S-L`.** It is what M7 already answers for strength on the day after `C-I`, and the PRD asks for "light strength after intense cardio". It does break T5 (no `L` in the template), so T5 needs an exception for shorter weeks only. When the gates reduce that `C-I` to `C-M`, the strength session stays `S-M`.
- **Replay (P9).** With this exception, 100,800 four-day and 50,400 three-day replays (all choices × all 80 answers about activity and experience × progression weeks 1–6) returned the same week each time.

### Rules that stay

- **Gates G1, G2, G4, G5.** They depend on activity, experience and the progression week, not on the number of days. For three days, G5 must keep the one intense slot that exists, whichever type it is, unless that type is capped.
- **Map M1–M12.** The strength target of 2 in M4, M5 and M6 fits both new weeks.
- **Moves (U3, U4, P6).** They work unchanged: a move keeps the number of sessions and releases the later day.

### Unplanned days

A person with three training days has four unplanned days a week, so this advice becomes the usual answer instead of the exception. The simulation: a regularly active person opens the app every day, follows the highlighted path, and starts after an empty week.

| Week                                    | One-off recommended while the week has fewer than | Sessions at the end of the week | Weeks in which the app adds a session |
| --------------------------------------- | ------------------------------------------------- | ------------------------------- | ------------------------------------- |
| Five days                               | 6 (today)                                         | 5 or 6                          | 73 of 210                             |
| Four days (189 choices valid today)     | 6                                                 | 5 or 6                          | 189 of 189                            |
| Four days                               | 5                                                 | 5                               | 189 of 189                            |
| Four days                               | 4                                                 | 4                               | 4 of 189                              |
| Three days, intense cardio (42 choices) | 6                                                 | 5 or 6                          | 42 of 42                              |
| Three days, intense cardio              | 4                                                 | 4                               | 42 of 42                              |
| Three days, intense cardio              | 3                                                 | 3 or 4                          | 6 of 42                               |

Example, Mon/Wed/Fri with Wednesday intense and today's limit: `S-M`, moved `C-I`, rest, moved `S-M`, one-off `C-L`, one-off `C-L`, rest. The planned week is finished on Thursday and the app then asks for more.

**Recommendation:** in a shorter week, stop highlighting the one-off once the week holds as many sessions as the person planned, and highlight rest instead. The one-off stays open to anyone who wants it (U7). The five-day limit of 6 stays. This needs new wording, because the current text says "at least six sessions" (`src/lib/copy.ts:110`).

A second effect remains: moves are highlighted whenever a later session is legal, so an eager person finishes the week early and rests at the end. The five-day week behaves the same way. It is acceptable, because the volume stays as planned (E9).

## Code References

What assumes five training days, two intense days or six sessions:

- **Specification and examples:** `context/foundation/coaching-week-spec.md` (Inputs, T1, T3, T5–T7, P6, P9, U5, U6, totality argument); `context/foundation/coaching-week-fixtures.json` (43 cases, all for five days); `context/foundation/survey-spec.md:21,62,74,110`; `context/foundation/prd.md` (FR-003, FR-014, FR-015, US-03, Business Logic).
- **Checker:** `scripts/week-check.mjs:38` (six sessions), `:433` (three cardio and two strength), `:896` (five days only), `:981` (exactly 210 templates).
- **Coaching code:** `src/lib/services/coaching-week.ts:59-87` (placement), `:109` (two intense days), `:379` (six sessions).
- **Survey:** `src/lib/services/survey.ts:56-64`; `src/components/survey/SurveyForm.tsx:55,59,157-159,188-194,383,410,705`.
- **Database:** `supabase/migrations/20260930100000_add_survey_answers_to_profiles.sql:92-107` — `profiles_training_days_five_distinct` and `profiles_intense_days_two_of_training_days`. A new migration must replace both.
- **Wording:** `src/pages/index.astro:75,108` ("five days"), `src/lib/copy.ts:110` ("six sessions"), and the survey files above. Every new line needs approval (`context/foundation/lessons.md`).
- **Tests:** `src/lib/services/coaching-week.test.ts:129-140,195`, `src/lib/services/survey.test.ts:118-149`, `scripts/rls-check.mjs:528-607` (refuses four days and one intense day today), `scripts/smoke.mjs:223-226` (expects four days to be refused), `tests/e2e/main-path.spec.ts:25-26,69-73`, `tests/e2e/account-phone.spec.ts:16-17`.

## Architecture Insights

- `F-06` can ship as documents, examples and the checker alone. `S-11` and `S-12` then change the code against those examples, as the five-day week did.
- The number of days does not need its own column: it is the length of `training_days`. The number of intense days then follows from it.
- The database, survey and coaching rules must agree on which lengths are allowed. Four days should be accepted in `S-11` and three in `S-12`, so that nobody can save a week that the app cannot plan yet.
- Existing five-day profiles stay valid under a constraint that allows more lengths.

## Historical Context (from prior changes)

- `context/archive/2026-10-04-coaching-week-spec/plan.md:86-87` left three- and four-day weeks out on purpose.
- `context/foundation/shape-notes.md:23` records the same decision: one fixed five-day template in the first version.
- `context/archive/2026-10-04-coaching-week-spec/research.md` found that a rule can contradict its own template; the replay check (P9) exists because of that, and it was used here.

## Open Questions

Decided by the owner on 2026-12-22:

1. **Three days hold two strength sessions and one cardio session.**
2. **Three days have one intense day.** The survey asks for one day instead of two.
3. **In a three- or four-day week, the app recommends rest once the sessions done plus the sessions still planned reach the number of training days.** An extra session stays available. This was made stricter during planning: counting only finished sessions still let the app add one in 12 of 105 three-day and 1 of 210 four-day choices.
4. **Four days hold two strength and two cardio sessions, with two intense days.**
5. **The PRD changes with `S-11`,** when people can choose four days.

For `S-11`, not for this change:

6. What happens to the current week when a person changes the number of days in the middle of it?

Method note: the numbers come from throwaway scripts that ran a copy of `coaching-week.ts` outside the repository. The plan should put the same enumerations into `scripts/week-check.mjs`, so that they are checked on every release.
