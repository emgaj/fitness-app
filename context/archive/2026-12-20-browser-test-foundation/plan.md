# Browser Test Foundation Implementation Plan

## Overview

Add Playwright and two browser walks: the main path (sign-in, survey, today's answer) and the password reset from the emailed link. Both run locally and in the `smoke` job that every release must pass. This is roadmap item F-04, and it protects the pages that the redesign (S-08 to S-10) is about to change.

## Current State Analysis

- No test uses a browser. `context/foundation/test-plan.md` §4 says "No current risk needs a browser test", and the roadmap asks for that to be settled here.
- `scripts/smoke.mjs` covers the same flows over HTTP, but it builds each form body itself. Everything that happens in the browser before a submit is unproven.
- The survey form (`src/components/survey/SurveyForm.tsx`) is a 735-line React form. It decides which days can be ticked, removes an intense day when its training day is unticked, and fills in a hidden time zone after hydration. `smoke` sends no time zone, so nothing proves that a person's own zone decides what "today" is.
- The script in `src/pages/auth/reset-link.astro:29` reads the session from behind the `#`, puts it in the form and removes it from the address bar. `test-plan.md` §6.6 lists it as checked by hand only.
- CI's `smoke` job already starts Supabase with its test mailbox and builds the app. The ruleset on `main` requires that job by name.

## Desired End State

`npm run e2e` builds the app, starts it and passes both walks in Chromium, twice in a row. A commit with a failing walk cannot reach `main`. `test-plan.md` names the risks that justify a browser and explains how to add a walk, with the main walk as the example to copy.

### Key Discoveries:

- Local Supabase sends reset links to `http://localhost:4321` (its Site URL), so the tests must use exactly that origin. `127.0.0.1` or another port would break the reset walk.
- Local Supabase allows 360,000 emails an hour, so reset emails are not a limit. Sign-up and sign-in allow 30 per 5 minutes (`supabase/config.toml:190`).
- The profile and its survey are one row per account, so walks that share an account would share state.
- `tsconfig.json` includes `**/*`, and ESLint and `astro check` run in `release-build`. Test files are therefore linted and type-checked, also in Cloudflare's build.
- `reactConfig` in `eslint.config.js` applies the React hooks rules to every `.ts` file. They mistake Playwright's fixture callback `use(...)` for React's `use` hook.
- Vitest collects only `src/**` and `scripts/**`, so it does not pick up files in `tests/e2e/`.

## What We're NOT Doing

- No application, database or user-facing copy changes. If a walk finds a defect, stop and report it.
- No third walk. Own workouts, unplanned days and session answers stay with `smoke`; S-08 to S-10 add a walk for what they change.
- No Firefox, WebKit or phone-size project. S-08 decides about phones.
- No screenshots compared with a stored image: `test-plan.md` §7 excludes layout snapshots, and the redesign would break them.
- No mocks. The app calls no paid or random outside service, and video links are not opened.
- No new required CI job and no change to the ruleset.
- No Playwright MCP server.
- No replacement of `smoke`, which stays the cheaper check for everything that needs no browser.

## Implementation Approach

The lesson's skills do the work inside limits set here: `/10x-e2e-setup` creates the configuration and the first walk, and `/10x-e2e` adds the second. They were not installed when this plan was written. **Where a skill's default differs from this plan or `AGENTS.md`, this plan and `AGENTS.md` win.** Known likely differences:

| Topic        | Likely skill default                      | This project                                                                                                               |
| ------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Test account | One shared account and a saved session    | A new account per test, because the survey is one row per account                                                          |
| Credentials  | `E2E_USERNAME` / `E2E_PASSWORD` in `.env` | Generated in each run; nothing is stored                                                                                   |
| Seed test    | Sign-in gate                              | The main walk, which includes signing in. `smoke` already covers the redirect of signed-out people                         |
| Cleanup      | Delete created data after each test       | None: accounts cannot be deleted with the publishable key. Same as `smoke` and `rls-check`; `npm run db:reset` clears them |

The risks that justify a browser:

| Risk                                                                                                                  | Why no cheaper test is enough                                   |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| #3 A survey save loses or alters answers                                                                              | Only a browser runs the form that turns ticks into a submission |
| #4 Today's picks are wrong, here because "today" is taken from the wrong zone                                         | The zone comes from the browser; `smoke` sends none             |
| #7 (new) A person who forgot their password cannot get back in, or the session from the link stays in the address bar | Only a browser runs the script that reads the link              |

## Critical Implementation Details

- **Timing & lifecycle**: React takes over the forms only after hydration. Until then a typed value can be missing from React's state, and the form may then report the field as empty. Wait until no `astro-island[ssr]` remains before filling in a form. Never use a fixed delay.
- **Debug & observability**: traces and videos of the reset walk contain a working session. Keep them local and out of git, and do not upload them from CI.

## Phase 1: Lesson tooling

### Overview

Install the two skills and find out where they disagree with this repo, before they change anything.

### Changes Required:

#### 1. Lesson pack

**File**: `.claude/skills/10x-e2e-setup/`, `.claude/skills/10x-e2e/`, `.claude/.10x-cli-manifest.json`, `CLAUDE.md`

**Intent**: Sync lesson m3l4 with the 10x CLI, as commit `e9bbe54` did for m2l4. If the CLI asks for a login, the owner does that.

**Contract**: `npx @przeprogramowani/10x-cli@latest get m3l4 --tool claude-code`. Inspect the diff first: only `.claude/` and the lesson section of `CLAUDE.md` may change. Do not hand-edit the skills. Commit separately as `chore(tooling): sync 10x CLI lesson m3l4`.

#### 2. Differences

**File**: `context/changes/browser-test-foundation/change.md`

**Intent**: Read both skills and their references, then record under Notes each default that this plan overrides. The table above lists the expected ones.

**Contract**: One line per difference. If a skill cannot work without something this plan excludes, stop and ask.

### Success Criteria:

#### Automated Verification:

- Both skills exist: `ls .claude/skills/10x-e2e-setup/SKILL.md .claude/skills/10x-e2e/SKILL.md`
- The sync commit changes only `.claude/` and `CLAUDE.md`: `git show --stat`
- Lint passes: `npm run lint`

#### Manual Verification:

- The differences between the skills and this plan are recorded in `change.md`

**Implementation Note**: The agent does the manual checks itself with its tools. Pause only for an approval or if a check fails.

---

## Phase 2: Setup and main walk

### Overview

Configure Playwright and write the main walk, which is also the example that later walks copy.

### Changes Required:

#### 1. Dependency, script and ignored files

**File**: `package.json`, `package-lock.json`, `.gitignore`

**Intent**: Add `@playwright/test` as a development dependency and an `e2e` script. Ignore everything the tools write.

**Contract**: `"e2e": "playwright test"`. Ignore `test-results/`, `playwright-report/`, `playwright/.auth/` and `.playwright-cli/`. Do not add `e2e` to `release-build`: Cloudflare's build has no browser and no Supabase.

#### 2. Configuration

**File**: `playwright.config.ts`

**Intent**: Build the app and test that build, in Chromium only.

**Contract**:

- `testDir: "tests/e2e"`, `baseURL: "http://localhost:4321"`, one Chromium project
- `webServer` runs the build and then `npm run preview -- --port 4321`, with `reuseExistingServer: false`, so a forgotten server from another checkout is never tested by mistake
- `forbidOnly: true`, `retries: 0`, so an unstable walk is noticed
- `trace: "retain-on-failure"`

#### 3. Local-database guard

**File**: `tests/e2e/support/local-supabase.ts`

**Intent**: The walks create accounts, so they must never reach a hosted project. Refuse to start otherwise.

**Contract**: Runs while the configuration loads, before the build. `SUPABASE_URL` must be present in both `.env` and `.dev.vars`, and the host of each must be `localhost` or `127.0.0.1`. The error names the file but never prints a key.

#### 4. Shared helpers

**File**: `tests/e2e/support/test.ts`

**Intent**: Give each test its own account and one way to open a page that is ready for input.

**Contract**: Extends Playwright's `test` with an `account` fixture (unique email and password, created through `/api/auth/signup`) that leaves the browser signed out. Exports a function that opens a path and waits for hydration. Name the fixture callback `provide` instead of `use`, so the React hooks rules do not report it. Astro refuses form posts from another origin, so a direct request needs the `Origin` header, as in `smoke`.

#### 5. Main walk

**File**: `tests/e2e/main-path.spec.ts`

**Intent**: Prove that what a person ticks is what is saved, and that their own time zone decides today's answer.

**Contract**: One test, with a header naming risks #3 and #4. Find elements by role and by the label a person reads, never by class or test id.

1. Sign in through the form and arrive on the dashboard, which asks for the survey.
2. Fill in the survey. Choose five training days and see that a sixth cannot be ticked. Choose two intense days, then untick one of those training days: its intense choice must disappear. Choose a replacement for each.
3. Save. The dashboard shows today's session with three videos.
4. Reload. The same three videos are shown.
5. Open the survey again. Every answer is as it was chosen.

**Time zone**: run the browser in `Pacific/Kiritimati` or `Pacific/Pago_Pago`, whichever has a different date from `Europe/Warsaw` (the app's fallback) at that moment; one of them always does. The final training days include the browser's today and exclude Warsaw's. If the zone is lost, the dashboard shows a rest day and the test fails.

### Success Criteria:

#### Automated Verification:

- The main walk passes twice in a row: `npm run e2e` and again `npm run e2e`
- The guard refuses a hosted address: a run with a non-local `SUPABASE_URL` in a temporary copy of the env files stops before the build
- Lint and types pass: `npm run lint` and `npx astro check`
- Unit tests pass and do not collect the walks: `npm test`

#### Manual Verification:

- The walk fails when the hidden time zone field is left empty, and the code is restored
- The walk fails when one chosen answer is left out of the save, and the code is restored
- The walk contains none of the five anti-patterns from the lesson: naive assertion, brittle selector, shared state, hardcoded wait, no isolation
- Typing before hydration was tried once with the scripts slowed down; if the form loses the text, it is reported to the owner as a separate defect

---

## Phase 3: Password reset walk

### Overview

Prove that a person can go from "Forgot password?" to a new password in a real browser.

### Changes Required:

#### 1. Mailbox helper

**File**: `tests/e2e/support/mailbox.ts`

**Intent**: Read the reset link for one address from local Supabase's test mailbox, as `readResetLink` in `scripts/smoke.mjs:568` does.

**Contract**: Takes an address and returns the link. Uses `MAILBOX_URL`, by default `http://localhost:54324`. Polls for up to 10 seconds and then fails with a clear message. `smoke` keeps its own copy, because it has no dependencies on purpose.

#### 2. Reset walk

**File**: `tests/e2e/password-reset.spec.ts`

**Intent**: Run the script in `reset-link.astro` against a real link, including a used one. Built with `/10x-e2e`.

**Contract**: One test, with a header naming risk #7.

1. Request a link from the "Forgot password?" page.
2. Open the emailed link in a new browser context, as on another device. The page is `/auth/reset-link` and the address contains no `access_token`, `refresh_token` or `#`.
3. Press Continue, choose a new password and see "Password changed".
4. In another new context, sign in with the new password.
5. Open the same link again. The person lands on the "Forgot password?" page with the approved message that the link was already used (`RESET_LINK_REJECTED` in `src/lib/copy.ts`), written out in the test.

### Success Criteria:

#### Automated Verification:

- Both walks pass twice in a row: `npm run e2e` and again `npm run e2e`
- Lint and types pass: `npm run lint` and `npx astro check`

#### Manual Verification:

- The walk fails when the script no longer removes the session from the address bar, and the code is restored
- The walk fails when the script no longer adds the session to the form, and the code is restored
- `git diff` shows no change in `src/` after the fault checks

---

## Phase 4: Release gate and docs

### Overview

Make the walks block a release and describe how to add the next one.

### Changes Required:

#### 1. CI

**File**: `.github/workflows/ci.yml`

**Intent**: Run the walks in the `smoke` job, which the ruleset already requires. `test-plan.md` §6.7 names this as the place for checks that need Supabase.

**Contract**: After `npm run build` and **before** the smoke step, install Chromium with its system packages (`npx playwright install --with-deps chromium`) and run `npm run e2e`. The order matters: the smoke step leaves its server running on port 4321, and Playwright refuses an occupied port. Keep the job name, and upload no artifacts.

#### 2. Test plan

**File**: `context/foundation/test-plan.md`

**Intent**: Record which risks justify a browser, and how to add a walk.

**Contract**: §2 gains risk #7 with its response guidance. §4's e2e row names Playwright, its version and the date checked. §5 gains a required gate, "browser walks". New §6.8 "Adding a browser walk" covers when one is justified, the reference test, the fresh account, waiting for hydration, the time zone choice, the fault check and the run command. §6.6 gains a note with the known gaps and closes the one about the reset script. §8 gets a new date.

#### 3. Agent rules and README

**File**: `AGENTS.md`, `README.md`

**Intent**: Make the command and its rules discoverable.

**Contract**: `AGENTS.md`: the command, one sentence under Testing that points to §6.8, and the `smoke` job's new step. `README.md`: the script, the one-time `npx playwright install chromium`, and the CI section. The note that port 4321 must be free belongs in both.

### Success Criteria:

#### Automated Verification:

- The release build passes: `npm run release-build`
- CI's `ci` and `smoke` jobs pass on the pushed branch, with the walks in `smoke`
- Formatting passes for the changed documents: `npx prettier --check AGENTS.md README.md context/foundation/test-plan.md .github/workflows/ci.yml`

#### Manual Verification:

- A throwaway branch with a deliberately failing walk turns `smoke` red, and the branch is deleted
- The added time in the `smoke` job is measured and recorded in §6.6
- The owner approves the push to `main`, and "Workers Builds: home-fit" succeeds

---

## Addendum (2026-12-20)

Before Phase 4 the owner merged a fix for text typed too early (64259b0, `src/components/auth/FormField.tsx`), and a third test, `tests/e2e/early-typing.spec.ts`, protects it. This goes beyond "What We're NOT Doing"; see `change.md`.

## Testing Strategy

### Unit Tests:

- None. No application code changes.

### Integration Tests:

- `smoke`, `rls-check` and the unit tests stay as they are and must still pass.

### Manual Testing Steps:

1. Put in each fault listed in Phases 2 and 3, one at a time. Rebuild, see the walk fail for the expected reason, then restore the code.
2. Run the walks twice without resetting the database.
3. Occupy port 4321 and see `npm run e2e` stop with a clear error.

## Performance Considerations

The `smoke` job gets longer: one Chromium download, a second build and two walks. Recent CI runs on `main` took two to three and a half minutes in total. If the walks add more than about two minutes, reuse the build or cache the browser before adding more walks.

## Migration Notes

None. To undo the gate, remove the two CI steps; the ruleset needs no change.

## References

- Roadmap item: `context/foundation/roadmap.md`, F-04
- Lesson: 10xDevs module 3, lesson 4, "Testy E2E: Playwright, MCP i multimodalne scenariusze"
- Existing HTTP walk: `scripts/smoke.mjs:637`
- Reset script: `src/pages/auth/reset-link.astro:29`
- Time zone field: `src/components/survey/SurveyForm.tsx:98`
- Earlier lesson sync: commit `e9bbe54`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Lesson tooling

#### Automated

- [x] 1.1 Both skills exist — feee7ff
- [x] 1.2 The sync commit changes only `.claude/` and `CLAUDE.md` — feee7ff
- [x] 1.3 Lint passes — feee7ff

#### Manual

- [x] 1.4 The differences between the skills and this plan are recorded in `change.md` — 9d75db7

### Phase 2: Setup and main walk

#### Automated

- [x] 2.1 The main walk passes twice in a row — 12cdc14
- [x] 2.2 The guard refuses a hosted address — 12cdc14
- [x] 2.3 Lint and types pass — 12cdc14
- [x] 2.4 Unit tests pass and do not collect the walks — 12cdc14

#### Manual

- [x] 2.5 The walk fails when the hidden time zone field is left empty, and the code is restored — 12cdc14
- [x] 2.6 The walk fails when one chosen answer is left out of the save, and the code is restored — 12cdc14
- [x] 2.7 The walk contains none of the five anti-patterns from the lesson — 12cdc14
- [x] 2.8 Typing before hydration was tried once, and any lost text is reported to the owner — 12cdc14

### Phase 3: Password reset walk

#### Automated

- [x] 3.1 Both walks pass twice in a row — 7fd21b1
- [x] 3.2 Lint and types pass — 7fd21b1

#### Manual

- [x] 3.3 The walk fails when the script no longer removes the session from the address bar, and the code is restored — 7fd21b1
- [x] 3.4 The walk fails when the script no longer adds the session to the form, and the code is restored — 7fd21b1
- [x] 3.5 `git diff` shows no change in `src/` after the fault checks — 7fd21b1

### Phase 4: Release gate and docs

#### Automated

- [x] 4.1 The release build passes — be40757
- [x] 4.2 CI's `ci` and `smoke` jobs pass on the pushed branch, with the walks in `smoke` — be40757
- [x] 4.3 Formatting passes for the changed documents — be40757

#### Manual

- [x] 4.4 A throwaway branch with a deliberately failing walk turns `smoke` red, and the branch is deleted — be40757
- [x] 4.5 The added time in the `smoke` job is measured and recorded in §6.6 — be40757
- [x] 4.6 The owner approves the push to `main`, and "Workers Builds: home-fit" succeeds — a3ff861
