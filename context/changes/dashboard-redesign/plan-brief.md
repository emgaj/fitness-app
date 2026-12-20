# Dashboard redesign — Plan Brief

> Full plan: `context/changes/dashboard-redesign/plan.md`
> Research: `context/changes/dashboard-redesign/research.md`

## What & Why

Roadmap S-08: a person opens the dashboard on a phone or a computer and sees today's answer first, with the week and everything else clearly secondary, in HomeFit's new look. The PRD's own note is that only "what do I do today" matters, and a week shown up front misleads.

## Starting Point

The dashboard is still in the old dark look. Today's answer comes third, after "Dashboard", "Welcome, {email}" and the previous-session question. All its data comes from one service call, `getToday()`, whose unit tests cover every state. The page itself is checked by smoke regexes and one browser walk, and never at phone width.

## Desired End State

`/dashboard` uses the homefit theme. A header like the home page's comes first, then today's answer, then the previous-session question, the week with drawings, and "Log your own workout", folded closed. Every proposal, form and approved string behaves as before. A phone-width walk guards "today first" before every release.

## Key Decisions Made

| Decision                  | Choice                                                                                 | Why (1 sentence)                                                          | Source   |
| ------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------- |
| What changes              | Markup and order only, no service/API/schema change                                    | `getToday()` decides every proposal, and its tests stay unedited as proof | Research |
| Previous-session question | Below today's answer (replaces D6)                                                     | Today's answer must be the first thing on every screen                    | Plan     |
| Own workout form          | Below the week, folded closed (`<details>`)                                            | Clearly secondary and short on a phone                                    | Plan     |
| Calendar logging          | Stays in S-09; owner's wishes noted there                                              | Smaller releases; S-09 has its own open questions                         | Plan     |
| Header                    | Home-page header; "Dashboard" and "Welcome, {email}" dropped                           | Today's answer starts right below; those lines were never approved copy   | Plan     |
| Design step               | One HTML mockup + wording list, approved before code                                   | Same step as S-07; changes are cheap before code                          | Plan     |
| Drawings                  | Beside today and in each day of the week                                               | Matches the home page's example week                                      | Plan     |
| Phones                    | New 360 px browser walk + manual checks at 360/768/1280                                | Guards the roadmap outcome before every release                           | Plan     |
| Smoke checks              | Keep the markup they read; change a parser only together with the markup, never looser | They are the only markup checks for most states                           | Research |

## Scope

**In scope:**

- `src/pages/dashboard.astro` and the 7 components in `src/components/today/`
- the drawings
- the smoke parsers, only where needed
- the new walk `tests/e2e/dashboard-phone.spec.ts`
- test-plan risk #8
- one sentence in `AGENTS.md`
- the S-09 note in the roadmap
- the release

**Out of scope:**

- services, types, API routes, the database
- the clickable calendar (S-09)
- the survey, account and auth pages, and `bg-cosmic` (S-10)
- new copy beyond the approved list
- dark mode, screenshot tests

## Architecture / Approach

Server-rendered Astro, as now: the same `TodayResult` branches, re-ordered and restyled with theme names, `buttonVariants` + `focusRing`, and the existing illustrations. The folded form is plain HTML `<details>`, with no script.

## Phases at a Glance

| Phase                            | What it delivers                                                                      | Key risk                                    |
| -------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1. Mockup and wording            | `mockups/dashboard.html` (3 states × phone/wide) and `copy.md`, approved by the owner | Look or wording changes later cost code     |
| 2. The dashboard in the new look | Page + 7 components restyled and re-ordered; smoke still green                        | A restyle silently weakens a smoke check    |
| 3. Phone walk, docs and release  | 360 px walk, risk #8, S-09 note, CI, release with approval                            | A position check that is too loose or flaky |

**Prerequisites:** S-07 and F-04 done (they are); local Supabase for e2e and smoke.
**Estimated effort:** ~2–3 sessions across 3 phases.

## Open Risks & Assumptions

- Smoke's `week` text now includes the folded form after the strip. The before/after-undo comparison should still hold, and the smoke run in Phase 2 confirms it.
- The open `password-reset` change also edits `src/lib/copy.ts` and `scripts/smoke.mjs`, so merging both could conflict.
- Until S-10, the survey and account pages the dashboard links to keep the old look.

## Success Criteria (Summary)

- On a phone, today's answer is the first thing below the header, and nothing scrolls sideways.
- Every state shows the same proposal, forms and wording as before, in the new look.
- All unit tests, walks and smoke pass, and the service and API tests are unchanged.
