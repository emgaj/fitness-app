# Browser Test Foundation — Plan Brief

> Full plan: `context/changes/browser-test-foundation/plan.md`

## What & Why

Add two tests that use HomeFit in a real browser, and run them before every release. The redesign (S-08 to S-10) is about to change pages that people rely on, and today nothing checks what happens in the browser itself.

## Starting Point

`smoke` walks through the same flows over HTTP, but it writes the form submissions itself. The survey form's behaviour, the time zone it sends and the script behind the password reset link are therefore untested. The test plan still says that no risk needs a browser test.

## Desired End State

`npm run e2e` builds the app and passes both walks, twice in a row. A commit with a failing walk cannot reach `main`. The next walk can be added by following the first one and a short recipe in the test plan.

## Key Decisions Made

| Decision             | Choice                                            | Why                                                                    | Source  |
| -------------------- | ------------------------------------------------- | ---------------------------------------------------------------------- | ------- |
| Walks                | Main path and password reset                      | Both rely on code that only runs in a browser                          | Owner   |
| Tooling              | The lesson's `/10x-e2e-setup` and `/10x-e2e`      | Follows the course and leaves a repeatable way to add walks            | Owner   |
| If a skill disagrees | This plan and `AGENTS.md` win                     | The skills were not installed while planning                           | Plan    |
| Before every release | A step in the existing `smoke` job                | The ruleset on `main` already requires that job                        | Roadmap |
| Test accounts        | A new one for each test, no saved session         | The survey is one row per account                                      | Plan    |
| Cleanup              | None; `npm run db:reset` clears local accounts    | The publishable key cannot delete accounts; `smoke` works the same way | Plan    |
| Finding elements     | By role and visible label                         | Colours and layout are about to change                                 | Roadmap |
| Time zone            | A zone whose date differs from the app's fallback | A lost time zone then shows a rest day and fails the test              | Plan    |
| Browser              | Chromium on a desktop screen                      | Smallest useful start; S-08 decides about phones                       | Plan    |

## Scope

**In scope:** Playwright setup, a guard against hosted databases, two walks, the CI step, and updates to the test plan, `AGENTS.md` and `README.md`.

**Out of scope:** app or database changes, other browsers and phone sizes, image comparison, further walks, a new CI job, and a Playwright MCP server.

## Architecture / Approach

Playwright builds the app and serves it on `http://localhost:4321`, the address local Supabase uses in reset links. Each test creates its own account, drives the pages as a person would, and reads the reset email from Supabase's test mailbox. The app, its sign-in and the database are all real. Nothing is mocked.

## Phases at a Glance

| Phase                  | What it delivers                                      | Key risk                                                |
| ---------------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| 1. Lesson tooling      | Both skills, in a commit of their own                 | The skills assume things this repo does differently     |
| 2. Setup and main walk | Sign-in, survey and today's answer in a browser       | Typing before the page is ready makes the test unstable |
| 3. Password reset walk | A new password from a real email link                 | A recorded trace contains a working local session       |
| 4. Release gate, docs  | Releases blocked by a failing walk; a recipe for more | Each release takes longer                               |

**Prerequisites:** local Supabase running, port 4321 free, and perhaps a login to the course CLI.
**Estimated effort:** about 2 sessions across 4 phases.

## Open Risks & Assumptions

- The skills may need something this plan excludes. Phase 1 stops and asks if so.
- A form may lose text typed before the page is ready. This is suspected, not confirmed. Phase 2 checks it once and reports it rather than hiding it.
- A run that crosses midnight in the test's time zone can fail. Repeat it.
- S-10 will change the labels these walks read, so it must update them.

## Success Criteria (Summary)

- What a person ticks in the survey is what is saved, and their own time zone decides today's answer.
- A person can get from a reset email to a new password, and the session does not stay in the address bar.
- Each walk was seen to fail when its behaviour was broken on purpose.
