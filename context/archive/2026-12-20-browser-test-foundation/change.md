---
change_id: browser-test-foundation
title: Check the main path in a real browser before every release
status: archived
created: 2026-12-20
updated: 2026-12-20
archived_at: 2026-12-20T18:59:00Z
---

## Notes

Opened with `/10x-new-plan` and the 10xDevs lesson "Testy E2E: Playwright, MCP i multimodalne scenariusze" (module 3, lesson 4), attached as `/Users/EGajek/Documents/Obsidian Vault/Untitled 2.md`. No further intent was given. This is roadmap item F-04.

### Where the lesson's skills and this plan differ

Recorded in Phase 1, after reading `/10x-e2e-setup` and `/10x-e2e`. The plan wins in every row. Tell the skill so before it runs, because it will not find out by itself.

| Skill default                                                         | Here                                                                                                                                     |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| One shared test user in `.env`, a `setup` project and a saved session | A new account per test. Record `auth setup project: none` and `storageState: none`. Do not create `auth.setup.ts` or edit `.env.example` |
| A test never signs in through the form                                | Both walks do, because signing in is part of what they prove                                                                             |
| Every test deletes its data and checks that nothing is left           | No cleanup. Local accounts cannot be deleted with the publishable key; `npm run db:reset` clears them                                    |
| The first test is `tests/e2e/seed.spec.ts`, usually the sign-in gate  | It is `tests/e2e/main-path.spec.ts`. Record that path as `seed`, so the setup does not add another one                                   |
| `E2E_PORT` can change the port                                        | Always 4321: local Supabase sends reset links there. If the port is taken, stop                                                          |
| A running server is reused outside CI                                 | Never reused                                                                                                                             |
| Two retries in CI, trace on the first retry                           | No retries, trace kept on failure                                                                                                        |
| `forbidOnly` in CI only                                               | Always                                                                                                                                   |
| `npm i -g @playwright/cli` and a command skill in `.claude/skills/`   | Nothing global: use `npx -y @playwright/cli -s=homefit` and its `--help`                                                                 |

Things the skills add that the plan did not know:

- **Astro 7 moves `astro preview` to the background when it detects an AI agent.** Playwright then reports that the server exited early, and the server left behind keeps port 4321. Set `ASTRO_PREVIEW_BACKGROUND: "1"` in the `env` of `webServer`. To stop a server left behind: `npx astro preview stop`.
- `/10x-e2e-setup` writes `context/foundation/test-stack.md`, and `/10x-e2e` reads it. Phase 2 therefore adds that file. `/10x-e2e` needs no other file that this plan leaves out.
- The lesson states as a fact that a form loses text typed before it is ready. The check in Phase 2 (2.8) stays, to see what a person would notice here.
- `CLAUDE.md` now contains two of the overridden rules (cleanup and the saved session). It is synced and must not be edited, so Phase 4 states the project's rules in `AGENTS.md`.

### Found in Phase 2: text typed before a form is ready is lost

Confirmed in Chromium on 2026-12-20, on the sign-in page with its scripts delayed by 1.5 seconds. The typed email stays visible, but "Sign in" answers "Email is required", and the person has to type it again. Without the delay, text typed at the moment the page opened was lost too, and there the field was empty afterwards. The session that made the fix later saw the fault in all four account forms. Not fixed here, because this change leaves the app as it is. The walks wait until a form is ready, so they do not show this defect.

### Change of scope before Phase 4

The owner merged the fix for text typed too early (64259b0) into this branch on 2026-12-20. `tests/e2e/early-typing.spec.ts` protects it and failed when the fix was taken out. It is a third browser test, although the plan listed two walks and no application changes.
