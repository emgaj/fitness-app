# Three-Day Week — Plan Brief

> Full plan: `context/changes/three-day-week/plan.md`

## What & Why

A person can tick three training days in the survey and follow a week built for them (roadmap S-12, FR-012). Today someone who trains three times a week has to promise a fourth day they will not keep, and the week is then built on a wrong picture.

## Starting Point

The app plans four or five days, always with two intense days. The coaching rules for three days are written and checked, with 13 worked examples that the app's tests still skip. The survey, the database and the coaching code all refuse three days.

## Desired End State

Someone ticks three days and one intense day, saves, and gets two strength sessions and one cardio session. On a free day, the app advises rest once three sessions are done or still ahead. People with four or five days see the same plans as before.

## Key Decisions Made

| Decision                                   | Choice                                                          | Why                                                                           | Source             |
| ------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------ |
| Content of the week                        | Two strength, one cardio, one intense day                       | Two strength sessions a week is the evidence-based minimum                    | Coaching spec (T9) |
| Two intense days left after going to three | Keep both ticked, ask to uncheck one, refuse to save until then | Swapping a training day loses nothing, and the app never picks for the person | Plan               |
| Intense-days question                      | One fixed question; the note gives the number                   | The question does not change while the person ticks days                      | Plan               |
| Wording                                    | "Three to five days" in the survey and on the home page         | Short, and the same in both places                                            | Plan               |
| Wrong number of training days              | Only the training-days error shows                              | The right number of intense days is not known yet                             | Plan               |
| Change in the middle of a week             | New days apply at once; sessions done still count               | Already decided for four days                                                 | S-11               |
| Check in production                        | Live home page only                                             | The CI smoke test proves saving and planning on the same commit               | Plan               |

All new lines were approved on 2026-12-28 and are listed in the full plan.

## Scope

**In scope:**

- Two database rules in one migration
- Coaching code for three days, with all waiting examples and all 105 choices
- Survey form, server check and home page wording
- Smoke test, browser walks, documents and release

**Out of scope:**

- Any change to coaching rules, or to four- and five-day weeks
- A separate question about the number of days
- A warning that fewer days give less exercise
- A test survey saved in production

## Architecture / Approach

From the inside out: the database allows three days, the coaching code learns to plan them, and only then does the survey offer them. One shared list gives the allowed numbers of days, and one shared function the number of intense days, so the form and the server cannot disagree. Everything is released together.

## Phases at a Glance

| Phase                             | What it delivers                                  | Key risk                                                    |
| --------------------------------- | ------------------------------------------------- | ----------------------------------------------------------- |
| 1. Database accepts three days    | Three to five days, with one or two intense days  | The rule for intense days now depends on the number of days |
| 2. Coaching code plans three days | The week, daily answers and advice for three days | An accidental change to four- or five-day weeks             |
| 3. Survey and wording             | People can choose three days                      | The form when the limit on intense days changes             |
| 4. Documents and release          | Live in production                                | The migration must reach production before the code         |

**Prerequisites:** local Supabase for phases 1 and 3; the owner's approval for the production migration and for the push to `main`.
**Estimated effort:** four phases, about the size of the four-day change.

## Open Risks & Assumptions

- After someone saves three days, rolling the code back breaks their dashboard. Fix forward instead; the README will say so.
- Someone who changes to three days late in a week can finish that week with more than three sessions.
- A three-day week holds about 45 minutes of cardio, against 90 for four days. The app must not promise the same result.

## Success Criteria (Summary)

- A person saves three days with one intense day and sees sessions on exactly those days
- On a free day, the app never recommends growing the week beyond three sessions
- Every four- and five-day week is identical before and after

## References

- Full plan: `context/changes/three-day-week/plan.md`
- Coaching rules: `context/foundation/coaching-week-spec.md` (T9, T10, U8)
- Same change for four days: `context/archive/2026-12-23-four-day-week/`
