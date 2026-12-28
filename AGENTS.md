# Repository Guidelines

Astro 7 SSR app (React 19 islands, Tailwind 4, shadcn/ui, Supabase auth) deployed to Cloudflare Workers. This file is the single source of truth for agent rules in this repo. Setup, Supabase configuration and deployment steps live in `@README.md` — read it rather than duplicating it here.

## Tripwires

- `createClient()` in `@src/lib/supabase.ts` returns `null` when `SUPABASE_URL`/`SUPABASE_KEY` are unset (the type forces you to handle it). Degrade the way `@src/pages/api/auth/signin.ts` and `@src/middleware.ts` do — a user-facing error or an anonymous session — never a silent success and never a 500.
- API route handlers are uppercase named exports (`GET`, `POST`). Do **not** add `export const prerender = false`: `output: "server"` in `@astro.config.mjs` already makes everything SSR, and no route in `src/` declares it.
- Read env vars only via `astro:env/server`, never `process.env` or `import.meta.env`. Secrets are declared in the `env.schema` block of `@astro.config.mjs`.
- Do not add Next.js directives (`"use client"`) to React components.
- Build class names with `cn()` from `@src/lib/utils.ts`; never concatenate Tailwind strings.
- `npm run dev` and `npm run preview` **already run on Cloudflare's workerd**. Never `wrangler dev` (redundant) and never `wrangler pages dev` (wrong product — this is Workers Static Assets; Pages is in maintenance mode).
- `Astro.locals.runtime` was removed in Astro v6 and every access now **throws** — see [Cloudflare Workers](#cloudflare-workers). Most tutorials and pretrained answers still use it.

## Commands

- `npx astro check` — type-check; CI runs `npx astro sync` first. Neither is a `package.json` script.
- `npm test` — Vitest tests (`src/**/*.test.ts` and `scripts/**/*.test.mjs`); `npx vitest run <file>` runs one file
- `npm run mutation` — Stryker mutation tests for the coaching and session-recording modules; see [Mutation testing](#mutation-testing)
- `BASE_URL=http://localhost:4321 npm run smoke` — auth-flow smoke test against a running server
- `npm run e2e` — browser walks in `tests/e2e/` against local Supabase; builds and starts the app itself, so port 4321 must be free
- `npm run rls-check` — local RLS isolation check for every table in `@src/db/database.types.ts`; fails for a table that is not classified
- `npm run migration-check` — checks that production has every migration in `supabase/migrations/`; reads production, never changes it. Runs by itself before a push to `main` and before `npm run deploy`
- `npm run migration-record` — reads production and writes its migrations to `supabase/production-migrations.json`; run it after `npm run db:push` and commit the file, never edit it by hand
- `npm run migration-record-check` — compares the migrations on disk with that file; no network or login
- `npm run release-build` — every check that needs no Supabase, then the build and the record check; CI, the Cloudflare build and `npm run deploy` all run it
- `npm run week-check` — dependency-free coaching-week fixture invariant check
- `npm run catalogue-check` — dependency-free local check that the video catalogue meets the coverage bar in `@context/foundation/video-catalogue-rubric.md`
- `npm run db:reset` — reset the local Supabase database and apply migrations
- `npm run db:types` — regenerate `@src/db/database.types.ts`; never edit it by hand
- `npm run db:push` — apply migrations to the linked hosted Supabase project as a human-approved step
- Everything else (`dev`, `build`, `preview`, `lint`, `lint:fix`, `format`) — see `scripts` in `@package.json`. `dev` and `preview` serve on the Cloudflare workerd runtime, port 4321.

## Testing

`npm test` runs Vitest over `src/**/*.test.ts` and `scripts/**/*.test.mjs`. `@vitest.config.ts` builds on Astro's `getViteConfig`, so the `@/*` alias resolves, and drops the Cloudflare adapter's Vite plugins, so tests run in Node, not workerd. Test pure modules directly; test code that talks to Supabase by running it through the real client with the fake `fetch` from `@src/lib/services/testing/fake-supabase.ts`, never by mocking the client (patterns: `@context/foundation/test-plan.md` §6). After Claude Code edits a `.ts`, `.tsx` or `.mjs` file in `src/` or `scripts/`, a hook (`@scripts/test-related-hook.mjs`) runs the related tests and reports failures. It is quick feedback and not a gate: it misses files changed by shell commands and tests that read a file from disk, so still run `npm test` before you commit. `createClient()` turns database retries off and waits at most 5 seconds for a database response to start, so a failure reaches the page promptly. The middleware gives the whole sign-in check 5 seconds, including the refresh of an expired session; sign-in, sign-out, reset-link and new-password requests have the same limit; sign-up and the request for a reset email have none, because they send an email. `@src/lib/services/coaching-week.test.ts` locks the port of the template, the counterbalancing map and the recompute to the fixtures in `@context/foundation/coaching-week-fixtures.json`, including those with a `moved` or `one_off` session. The app plans weeks of four and five training days. The fixtures also hold weeks of three; that test skips them through `SUPPORTED_WEEK_LENGTHS` until the app can plan them, while `npm run week-check` checks them all. `@scripts/smoke.mjs` is a dependency-free HTTP walkthrough of the home page, the auth flow, the survey, today's plan, the question about the previous session, own workouts and the paths on an unplanned day: it reads the stored survey answers back after every save and after a refused submission, picks training days that include today, expects exactly three videos that stay the same on reload, and fails on the dashboard's load-error message. It then answers that question, changes the answer, and expects an answer for an older day to be refused. Then it logs strength for yesterday and expects today to change from strength to cardio and stay so after a reload, removes the entry, logs and removes a workout for today, and expects a workout for 30 days ago to be refused. Last, it saves a survey without today as a training day, expects one recommended path and no videos, sees a path for tomorrow refused, and chooses and undoes the extra session, and the move if the weekday offers one. It then saves four training days, with and without today, and expects sessions on exactly those days; three training days are refused. After the sign-out it resets the password: a known and an unknown address must get the same answer, the link is read from local Supabase's test mailbox (`MAILBOX_URL`, by default `http://localhost:54324`), it must lead to the app and work once, and afterwards only the new password may sign in. A signed-out visit to `/` must show the heading "Know what to train today" and links to `/auth/signup` and `/auth/signin`; a signed-in one must be redirected to exactly `/dashboard` with `no-store`. It needs a reachable Supabase with email confirmation disabled. `@scripts/rls-check.mjs` is the second check; it uses the publishable key against local Supabase to prove profile creation, read-only catalogue access, that no other person or `anon` can read or change a person's rows in any personal table, that only the owner can remove an `own_workouts` row or a recent `day_proposals` row with a chosen path (never a planned one), that the database refuses invalid survey days without changing the stored row, and that a `day_proposals` row cannot be inserted for, or moved to, a date outside UTC yesterday to tomorrow. Its `tables` object must list every table in the generated types. `@scripts/week-check.mjs` is the third dependency-free check; it validates `@context/foundation/coaching-week-fixtures.json` against the invariants in `@context/foundation/coaching-week-spec.md` and needs no server or Supabase. `@scripts/catalogue-check.mjs` is the fourth dependency-free check; it signs up a throwaway user with the publishable key against local Supabase and asserts that every type × intensity slot has at least three non-high-impact active videos, every trainer has a video, and every URL is unique `https://`. To run one smoke scenario, comment out entries in its `steps` array — there is no per-test selector.

**Browser walks** (`tests/e2e/`, Playwright) are for what only a browser runs: form behaviour before a submit, client scripts, the browser's time zone. Try a cheaper test first; when a walk is justified and how to add one: `@context/foundation/test-plan.md` §6.8. Project rules override the lesson notes in `CLAUDE.md` here: every test gets a new account from the `account` fixture, so there is no saved session (`storageState`), no shared test user and no cleanup. Find elements by role and visible label, and after opening a page with a form, wait with `waitUntilInteractive`.

## Mutation testing

Stryker puts small faults into risk-critical modules and reports those that no test notices. It is a selective review tool: not coverage, and not part of CI or `release-build`.

- Run it only for code covered by the current change or a risk in `@context/foundation/test-plan.md`, and narrow it: `npm run mutation -- --mutate "src/lib/services/coaching-week.ts:260-310"`. The default modules are in `@stryker.config.json`. Reports land in `reports/mutation/`, which git ignores.
- Do not chase a 100% score. Review each surviving mutant on its own, and add an assertion only when a real fault of that shape would reach a person. Take the expected value from the spec or plan, never from the code's current output.
- The fake `fetch` ignores `select` columns, so a mutated column list always survives. `npm run smoke` runs those reads against a real database.

## Auth conventions

Auth POST endpoints read `formData()`, then redirect: failures to `/auth/<page>?error=<encoded message>`, success to the endpoint's own destination — `/dashboard` for signin, `/auth/confirm-email` for signup, `/` for signout, `/auth/reset-sent` for a reset request. Follow that redirect-with-query-param shape rather than returning JSON. Gate new routes by adding paths to `PROTECTED_ROUTES` in `@src/middleware.ts`; `context.locals.user` is populated there on every request.

**A reset request must not reveal whether an address has an account.** `@src/pages/api/auth/forgot-password.ts` gives every address the same message, cookies and response time, and logs failures that happen only for existing accounts. It uses `createResetRequestClient()`, because the request's own client would set different cookies. The hosted project sends Supabase's default link, which puts a finished session behind the `#` of `/auth/reset-link`; the page's script moves it into the form and out of the address bar. Never put that session in a query string, because Workers Logs record it. The page also accepts a `token_hash` from a custom template, and must not use it before the button is pressed, since email scanners open links. Only a session from a reset link may set a new password (`isRecoverySession`). Hosted settings the reset depends on: `@README.md`, "Password reset email".

## Where code goes

- `src/pages/` — routes; `src/pages/api/` — endpoints. `src/layouts/`, `src/components/{auth,ui}/`.
- `src/lib/` — services and helpers (`src/lib/services/` once business logic is extracted). Shared entities and DTOs go in `src/types.ts`; React hooks in `src/components/hooks/`.
- `src/db/database.types.ts` — generated Supabase TypeScript types. Regenerate with `npm run db:types`; never hand-edit it.
- Import via the `@/*` alias (maps to `./src/*` in `@tsconfig.json`), not deep relative paths.
- Astro components for static content and layout; add a React island only when the UI needs interactivity.
- The dashboard's selected day is `?day=<ISO>`, checked by `selectedDate` in `@src/lib/services/session-confirmation.ts` and rendered on the server with no island or script; the calendar's day links (`@src/components/today/DayLink.astro`) go to `/dashboard?day=<ISO>#log-day`.
- shadcn/ui components live in `src/components/ui/` and use the "new-york" variant (`@components.json`); generate them rather than hand-writing.
- Supabase migrations go in `supabase/migrations/` named `YYYYMMDDHHmmss_short_description.sql`. Enable RLS on every new table with granular per-operation, per-role policies, including explicit `anon`-denial policies. Spell out table grants with `revoke all ... from <role>;` _before_ `grant ...;` — a bare grant is additive on top of Supabase's default privileges, which already grant ALL (including `TRUNCATE`, which RLS cannot filter) to `anon` and `authenticated`. Every function must pin `search_path = ''`; `SECURITY DEFINER` functions must also `revoke execute` from API roles unless they are intentionally callable. Every new table must be classified as personal or shared in `@scripts/rls-check.mjs`, which fails until it is; steps: `@context/foundation/test-plan.md` §6.3.

## Visual style

Every page has HomeFit's look. Its values live in `:root` in `@src/styles/global.css`, including `--highlight`. There is no dark mode: the `@custom-variant dark` line there keeps the shadcn parts' `dark:` classes from following the device's dark setting, so never delete it. Pages share `@src/components/SiteHeader.astro` (the light-blue band with the brand link; a page slots its own links or a Sign out form into it), and the account pages render through `@src/components/auth/AuthCard.astro` (a white card with the kettlebell). The reset-link page's script uses the page's first `<form>`, so the account pages' header never holds one.

- Use the theme's names (`bg-primary`, `text-muted-foreground`, `bg-highlight`, `font-display` for headings, `font-body` for text). Never type in a colour; hex values are allowed only inside the drawings.
- Drawings live in `src/components/illustrations/`: `Dumbbell.astro` is strength, `SkippingRope.astro` cardio, `Moon.astro` rest, and `Kettlebell.astro` is HomeFit's character (`@public/favicon.svg` is the same drawing, so change both together). They are `aria-hidden` and sized by `class`, so always put the word beside a strength, cardio or rest drawing.
- Two colour limits: never primary (raspberry) text on accent (pink), and form fields only on white, because their border fails contrast on light blue.
- Buttons are links or buttons styled with `buttonVariants` from `@src/components/ui/button.tsx`. Its own focus ring is faint on the pastel backgrounds, and its `outline-none` blocks an outline, so add `focusRing` from `@src/lib/styles.ts` (with `mainButton` and `otherButton`), including `focus-visible:outline-solid`, for the navy outline. A link inside text on white uses `textLink`.
- Motion is short: it plays on opening or on pointing and tapping, never constantly, ends within five seconds, animates only `transform`, and stops under `prefers-reduced-motion: reduce`.

## Cloudflare Workers

Deployment, secrets and rollback: `@README.md`. The rules below are the ones stale tutorials get wrong.

**`Astro.locals.runtime` was removed in Astro v6.** The adapter keeps a `runtime` object whose every getter **throws** a descriptive `Error` naming the replacement (`@astrojs/cloudflare/dist/utils/cf-helpers.js`). It is also defined `enumerable: false`, so it does **not** appear in a `console.log(Astro.locals)` dump — absence there is not evidence it is gone.

| Removed                       | Use instead                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `Astro.locals.runtime.env`    | `import { env } from "cloudflare:workers"` — but in this app, read secrets via `astro:env/server` |
| `Astro.locals.runtime.cf`     | `Astro.request.cf`                                                                                |
| `Astro.locals.runtime.ctx`    | `Astro.locals.cfContext`                                                                          |
| `Astro.locals.runtime.caches` | the global `caches` object                                                                        |

**Build variables ≠ runtime secrets.** Cloudflare keeps two disjoint stores. Workers Builds build variables are deliberately **empty** here and are invisible at runtime; the Worker reads `SUPABASE_URL`/`SUPABASE_KEY` from `wrangler secret put`. Never add a credential to `wrangler.jsonc`, `astro.config.mjs` or anything else tracked in git.

**Changing the deployed URL means changing Supabase.** Confirmation links are built from the hosted Supabase **Auth → Site URL / Redirect URLs**, not from the app: `signUp()` in `@src/pages/api/auth/signup.ts` passes no `emailRedirectTo`, and `supabase/config.toml` pins a localhost `site_url` that only applies locally. Update the dashboard whenever the deployed hostname changes, or signup silently links users to the wrong origin.

**The `no-store` carve-out.** `@src/middleware.ts` sets `Cache-Control: private, no-cache, no-store, must-revalidate, max-age=0` on **every** SSR response so a `Set-Cookie` can never be replayed to another user. Static assets are unaffected — they are served by the `ASSETS` binding and never reach the Worker. **Before adding any cacheable public page, carve it out explicitly** rather than loosening the blanket rule.

**`.tool-versions` must stay gitignored.** Workers Builds parses it and fails in under a second with no mention of the file. `.nvmrc` (`22.17.1`) is the Node pin.

**`wrangler deploy` rewrites `wrangler.jsonc`** (retabs, expands `compatibility_flags`, strips the trailing newline). Repair with `npx prettier --write wrangler.jsonc`. `--dry-run` does not do this.

## Environment and CI

Environment setup, local Supabase and deployment: `@README.md`. The one trap it buries — `SUPABASE_URL` and `SUPABASE_KEY` must be present in **both** `.env` (Node) and `.dev.vars` (workerd); setting only one leaves `createClient()` returning `null` in the runtime you're actually testing.

**Pushing to `main` deploys to production.** Cloudflare Workers Builds clones, runs `npm run release-build`, then `npx wrangler deploy`. A lint error, type error, failing test or migration missing from the record fails the build and nothing ships. Add release checks to that script; the dashboard only calls it. `astro sync` **must** run first — `.astro/` is gitignored, so without it the type-aware lint rules produce 26 errors in a fresh clone. GitHub Actions does **not** deploy; keep it that way so the two pipelines never race.

**`main` accepts only tested commits.** A GitHub ruleset requires the CI jobs `ci` and `smoke` to have passed for the commit, also for the owner. Push it to a branch, wait for both jobs, then push the same commit to `main`: `@README.md`, "Releasing a commit". Ask the user before every push to `main`. Never disable or change the ruleset unless the user asks for that, and never rename the two jobs: the ruleset refers to them by name.

**Production must have a migration before the code that needs it is pushed to `main`.** `.husky/pre-push` and `predeploy` run `@scripts/assert-migrations.mjs`, which blocks the release otherwise. When it blocks, stop and ask: only a human approves `npm run db:push`. Never bypass it with `--no-verify`, `HUSKY=0` or `ALLOW_UNREADABLE_MIGRATIONS=1` unless the user asks for that. A merge on GitHub does not run this live check; there, CI and the deploy build compare the release with the record instead. Release order, including migrations that remove something: `@context/foundation/test-plan.md` §6.4.

`@.github/workflows/ci.yml` runs on every branch and gates `main` with two jobs: `ci` (`npm run release-build`) and `smoke` (local Supabase, the isolation and catalogue checks, the browser walks, and the smoke test against the production preview). Neither needs repository secrets — both env vars are `optional: true` in `@astro.config.mjs`, so the build succeeds without them. `npm install` activates the git hooks (Husky), in each git worktree separately; until then a push from that worktree is not checked. On commit, lint-staged auto-fixes `*.{ts,tsx,astro}` with ESLint and `*.{json,css,md}` with Prettier.
