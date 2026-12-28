# 10x Astro Starter

![](./public/template.png)

A modern, opinionated starter template for building fast, accessible web applications.

## Tech Stack

- [Astro](https://astro.build/) v7 - Modern web framework with server-first rendering
- [React](https://react.dev/) v19 - UI library for interactive components
- [TypeScript](https://www.typescriptlang.org/) v6 - Type-safe JavaScript
- [Tailwind CSS](https://tailwindcss.com/) v4 - Utility-first CSS framework
- [Supabase](https://supabase.com/) - Authentication and backend-as-a-service
- [Cloudflare Workers](https://workers.cloudflare.com/) - Edge deployment runtime

## Prerequisites

- Node.js v22.17.1 (as specified in `.nvmrc` — this is also the version Cloudflare Workers Builds installs)
- npm (comes with Node.js)

## Getting Started

1. Clone the repository:

```bash
git clone https://github.com/przeprogramowani/10x-astro-starter.git
cd 10x-astro-starter
```

2. Install dependencies:

```bash
npm install
```

3. Set up Supabase and configure environment variables — see [Supabase Configuration](#supabase-configuration) below.

4. Create a `.dev.vars` file for local Cloudflare dev secrets:

```bash
cp .env.example .dev.vars
```

5. Run the development server:

```bash
npm run dev
```

## Available Scripts

- `npm run dev` - Start development server (Cloudflare workerd runtime)
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint with type-checked rules
- `npm run lint:fix` - Auto-fix ESLint issues
- `npm run format` - Run Prettier
- `npm run smoke` - Smoke test the auth flow against a running server (`BASE_URL`, defaults to `http://localhost:4321`)
- `npm run e2e` - Use the app in a real browser against local Supabase (see [Browser tests](#browser-tests))
- `npm run rls-check` - Verify against local Supabase that no person can read or change another person's rows
- `npm run migration-check` - Check that production has every migration in `supabase/migrations/` (reads production, changes nothing)
- `npm run week-check` - Check the coaching-week fixtures against the spec's invariants (no server or Supabase needed)
- `npm run db:reset` - Reset the local Supabase database and apply migrations
- `npm run db:types` - Regenerate Supabase TypeScript types into `src/db/database.types.ts`
- `npm run db:push` - Apply migrations to the linked hosted Supabase project

## Project Structure

```md
.
├── src/
│ ├── layouts/ # Astro layouts
│ ├── pages/ # Astro pages
│ │ └── api/ # API endpoints
│ ├── components/ # UI components (Astro & React)
│ └── assets/ # Static assets
├── public/ # Public assets
├── wrangler.jsonc # Cloudflare Workers config
```

## Supabase Configuration

This project uses [Supabase](https://supabase.com/) for authentication. Environment variables are declared via Astro's `astro:env` schema and are treated as **server-only secrets** — they are never exposed to the client.

### First-time setup (local, no cloud project needed)

Requires [Docker](https://www.docker.com/) and ~7 GB RAM.

1. Create your `.env` file:

```bash
cp .env.example .env
```

2. Initialize the local Supabase project (creates a `supabase/` config folder):

```bash
npx supabase init
```

3. Start the local stack (downloads Docker images on first run):

```bash
npx supabase start
```

4. Copy the credentials printed by the CLI into your `.env` and `.dev.vars`:

```
SUPABASE_URL=http://127.0.0.1:54321
SUPABASE_KEY=<anon key from CLI output>
```

5. To stop the stack when done:

```bash
npx supabase stop
```

The local Studio UI is available at `http://localhost:54323`.

Apply the local migrations, regenerate generated database types, and verify RLS isolation before building features on the database:

```bash
npm run db:reset
npm run db:types
npm run rls-check
```

### Using a cloud Supabase project instead

If you prefer to use a hosted Supabase project, add these variables to your `.env` and `.dev.vars` files:

| Variable       | Description                                                |
| -------------- | ---------------------------------------------------------- |
| `SUPABASE_URL` | Project URL from Supabase dashboard → Settings → API       |
| `SUPABASE_KEY` | `anon` public key from Supabase dashboard → Settings → API |

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_KEY=<anon-key>
```

### Email confirmation in local development

By default Supabase requires email confirmation before a user can sign in. To skip this during local development:

1. Open the Supabase dashboard for your project
2. Go to **Authentication → Email → Confirm email**
3. Toggle it **off**

Users can then sign in immediately after sign-up without clicking a confirmation link.

### Auth routes

| Route                    | Description                                                                  |
| ------------------------ | ---------------------------------------------------------------------------- |
| `/auth/signin`           | Email/password sign-in form                                                  |
| `/auth/signup`           | Email/password sign-up form                                                  |
| `/auth/confirm-email`    | Post-signup "check your inbox" page                                          |
| `/auth/forgot-password`  | Form that requests a password reset email                                    |
| `/auth/reset-sent`       | The answer to every reset request, whether or not the address has an account |
| `/auth/reset-link`       | Opened from the email; its Continue button uses the link                     |
| `/auth/new-password`     | New-password form, only for a session from a reset link, for one hour        |
| `/auth/password-changed` | Confirmation after the reset                                                 |
| `/dashboard`             | Example protected page (redirects to `/auth/signin` if unauthenticated)      |

Route protection is handled in `src/middleware.ts`. Add paths to the `PROTECTED_ROUTES` array there to require authentication.

## Deployment

This project deploys to [Cloudflare Workers](https://workers.cloudflare.com/) as Worker `home-fit`, serving static assets through the Workers Static Assets binding. It is **not** a Pages project — never use `wrangler pages dev` or `wrangler pages deploy`.

### How a deploy happens

**Pushing to `main` deploys to production.** Cloudflare Workers Builds is connected to this repository and fires on every push to `main`. It clones, installs, then runs:

```bash
npm run release-build   # build command
npx wrangler deploy     # deploy command
```

`release-build` (in `package.json`) runs `astro sync`, lint, `astro check`, `week-check`, the tests, the build and the [migration record](#the-migration-record) check, and stops at the first failure. Any failure fails the build and **nothing is deployed** — that is the quality gate. CI and `npm run deploy` use the same script, so add a check there and not in the Cloudflare dashboard. `astro sync` must run first, because it generates the gitignored `.astro/` types that the type-aware lint rules depend on; without it a fresh clone fails lint.

Node is pinned by `.nvmrc`. `.tool-versions` is gitignored on purpose: Workers Builds parses it and fails instantly on a local asdf plugin name.

The build command itself is stored in the Cloudflare dashboard (Worker `home-fit` → Settings → Build). After editing it, reload the page and check the saved value.

#### Releasing a commit

A GitHub ruleset lets a commit into `main` only after the CI jobs `ci` and `smoke` have passed for it. This also applies to the repository owner, to pull requests and to `--no-verify`. So a release takes two pushes of the same commit:

```bash
git push --force origin HEAD:refs/heads/candidate   # 1. runs CI on a throwaway branch
gh run list --branch candidate --limit 1            # 2. wait until it says "success", about 3 minutes
git push origin main                                # 3. releases the tested commit
# 4. on GitHub, check that "Workers Builds: home-fit" succeeded for the commit
```

If `main` moved in the meantime, bring your commit up to date and start again. A pull request works too: merge it once both checks are green.

| Problem                                                           | What to do                                                                                                                                    |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `smoke` failed while installing or starting Supabase              | GitHub → **Actions** → the run → **Re-run failed jobs**                                                                                       |
| `ci` failed only at `migration-record-check`                      | Apply the migration and [update the record](#the-migration-record), then start again. Everything before that step has passed                  |
| `ci` and `smoke` passed, but "Workers Builds: home-fit" failed    | The commit is on `main` but not live; the old version keeps running. Read the build log in Cloudflare, fix the cause and release again        |
| An urgent release, and CI or GitHub fails for an unrelated reason | The owner sets the ruleset to **Disabled** (GitHub → **Settings** → **Rules** → **Rulesets**), pushes, and sets it back to **Active** at once |

While the ruleset is off, the Cloudflare build still runs the tests, but nothing runs `rls-check` or the smoke test before the release.

GitHub Actions (`.github/workflows/ci.yml`) runs the same script, plus the checks that need Supabase, but **never deploys**, so the two pipelines cannot race.

### Applying hosted Supabase migrations

Hosted database migrations are a separate, human-approved step from Worker deploys. After confirming the Supabase CLI is linked to the intended project and the migration is isolated in its own commit, apply it with:

```bash
npm run db:push
```

**Apply the migration before you push the code that needs it.** A push to `main` deploys the code at once and never touches the database. For a migration that _removes_ something, the order is reversed: release the code that stops using it, apply the migration, then push its file. Step-by-step instructions: `context/foundation/test-plan.md` §6.4.

`scripts/assert-migrations.mjs` enforces this. It stops a `git push` to `main` (through `.husky/pre-push`) and `npm run deploy` while production lacks a migration they contain, and names the missing files. Run it yourself with `npm run migration-check`. It only reads production.

One-time setup for each clone **and each git worktree**:

```bash
npm install                                       # also activates the git hooks
npx supabase login
npx supabase link --project-ref <production-ref>  # PRODUCTION_PROJECT_REF in scripts/assert-migrations.mjs
```

If production cannot be read (offline, logged out, not linked), the release stops too. For an urgent release, `ALLOW_UNREADABLE_MIGRATIONS=1 git push` continues **without checking anything**. It does not let through a migration that is known to be missing, an invalid file name or a link to the wrong project.

The live check runs only on your computer. Merging a pull request on GitHub does not run it, and `git push --no-verify` and `HUSKY=0` skip it. So does a push from a git worktree without the setup above, or while a branch from before the check existed is checked out: the hook is missing there, and git prints no warning. In all these cases CI and the deploy build still compare the release with [the record](#the-migration-record).

#### The migration record

The Cloudflare build cannot log in to Supabase, so `supabase/production-migrations.json` records which migrations production has. After every `npm run db:push`, update it and commit it, but not in the migration's own commit:

```bash
npm run migration-record         # reads production and writes the file
npm run migration-record-check   # compares the migrations on disk with the file; no network or login
```

`release-build` ends with `migration-record-check`, so CI and the deploy build fail while the record lacks a migration of the release. `ALLOW_UNREADABLE_MIGRATIONS` has no effect on it. The record can be out of date, so it adds to the live check and does not replace it. Never edit it by hand.

Treat every hosted migration as a no-auto-rollback boundary: `wrangler rollback` reverts Worker code only, not Supabase schema or data. Recover forward with a new migration instead; see [Rollback](#rollback).

### Deploying manually

Normally unnecessary — push to `main` instead. If you do need a manual deploy:

```bash
npx wrangler login
npm run deploy          # runs assert-secrets, assert-migrations, release-build, wrangler deploy
```

`predeploy` runs `scripts/assert-secrets.mjs`, which verifies the **runtime** secret store via `wrangler secret list` so a credential-less Worker cannot go live. On the very first deploy of a brand-new Worker no secrets can exist yet, so bootstrap with `ALLOW_MISSING_SECRETS=1 npm run deploy` once, set the secrets, then use plain `npm run deploy` forever after.

`predeploy` then runs `scripts/assert-migrations.mjs`, which compares the migration files on disk with production; see [Applying hosted Supabase migrations](#applying-hosted-supabase-migrations).

`deploy` runs the same `release-build` as Cloudflare, so a failing test stops it too. It does not pass through the GitHub ruleset, so `rls-check` and the smoke test do not protect it. Run them yourself first, or release through `main`.

> `wrangler deploy` rewrites `wrangler.jsonc` (retabs, expands `compatibility_flags`, strips the trailing newline). Repair with `npx prettier --write wrangler.jsonc`.

### Where secrets live

There are **three** stores. They are independent, and a rotation is only complete when every store you use has been updated — changing one does not propagate to the others.

| Store                          | Feeds                                                    | How to set                       | In git              |
| ------------------------------ | -------------------------------------------------------- | -------------------------------- | ------------------- |
| `.env`                         | local **Node** tooling — `astro build` loads it via Vite | edit the file                    | **no** — gitignored |
| `.dev.vars`                    | local **workerd** — `npm run dev`, `npm run preview`     | edit the file                    | **no** — gitignored |
| Cloudflare **runtime secrets** | the **deployed** Worker                                  | `npx wrangler secret put <NAME>` | n/a — write-only    |

Two further stores are deliberately left empty:

- **Cloudflare build variables** — the Workers Builds container. Empty on purpose: both vars are `optional: true` in `astro.config.mjs`, so the build does not need them, and Cloudflare states plainly that _"Build variables will not be accessible at runtime."_ Build variables and runtime secrets are disjoint.
- **GitHub repository secrets** — not set and not needed, for the same `optional: true` reason.

⚠️ **`.env` and `.dev.vars` must both contain the values.** Node tooling reads one and workerd reads the other; setting only one leaves `createClient()` returning `null` in whichever runtime you are actually testing. This is the single most-repeated trap in this repo.

Inspect the deployed set (names only — values are write-only by design):

```bash
npx wrangler secret list
```

⛔ Use the **publishable / anon** key. A `service_role` key (`sb_secret_…`, or a JWT containing `"role":"service_role"`) bypasses RLS on every request and must never reach a public edge runtime.

### Supabase Site URL — required after any hostname change

`signUp()` in `src/pages/api/auth/signup.ts` passes no `emailRedirectTo`, so **confirmation links are built entirely from the hosted Supabase Site URL**. The `site_url` in `supabase/config.toml` applies to the local stack only.

After the first deploy, and after any change to the deployed hostname, set **Authentication → URL Configuration → Site URL and Redirect URLs** in the hosted Supabase dashboard to the deployed URL. Skipping this is the most likely cause of a "the deploy worked but signup is broken" report: everything returns 200 and the confirmation email points at `localhost`.

### Password reset email

The reset uses the email that Supabase sends by default, because a free hosted project created on or after 3 June 2026 cannot change its templates. It needs only a correct **Authentication → URL Configuration → Site URL**: the deployed URL. Supabase then accepts any path on that host, so Redirect URLs needs no entry.

Keep the email link expiry at 3600 seconds, because the app promises one hour, and the minimum password length at 6, as in the forms.

Limits of the built-in sender: it emails **only members of the project's Supabase team**, 2 messages an hour. Before other people use the app, enable custom SMTP under **Authentication → Emails → SMTP Settings**. That also unlocks the templates. The content of `supabase/templates/recovery.html` is then the better choice for **Reset password**: an email scanner that opens its link does not use it up. The app accepts both links.

A person is never told that an email could not be sent to their address, because that would reveal that the address has an account. Look for `[password-reset] request failed` in Workers Logs. `over_email_send_rate_limit` means that the address asked again too soon or the project's hourly limit was reached; `email_address_not_authorized` means that the address is not in the Supabase team; `status 500` usually means that SMTP is set up wrongly. `link check failed` and `save failed` are the later steps, logged only when the app could not tell the person what went wrong.

### Rollback

**1. Choose a version.**

```bash
npx wrangler versions list        # prints only the 10 most recent versions
npx wrangler deployments list     # shows which version is currently at 100%
```

**2. Check that it can plan the weeks people have saved.** Older code cannot plan some of them, and the dashboard then says "We couldn't load today's plan" to those people, however often they refresh. First find the commit behind the version. It is in the commit's "Workers Builds: home-fit" check on GitHub, as `Version ID`. This searches the last 50 commits (needs `gh` and an up-to-date `main`; a version from `npm run deploy` is not listed):

```bash
for c in $(git log -50 --format=%h origin/main); do
  gh api "repos/{owner}/{repo}/commits/$c/check-runs" --jq '.check_runs[].output | (.summary // "") + (.text // "")' |
    grep -q "<version-id>" && git log -1 --oneline "$c"
done
```

If nothing is printed, the commit is unknown: do not roll back to that version until you have found it.

Then count the saved weeks in the Supabase SQL editor:

```sql
select cardinality(training_days) as days, count(*) from public.profiles group by 1 order by 1;
```

| If anyone has | The version must contain | Otherwise                                                                                              |
| ------------- | ------------------------ | ------------------------------------------------------------------------------------------------------ |
| 3 days        | `1d215f3`                | their dashboard fails                                                                                  |
| 4 days        | `4e474e1`                | their dashboard fails for some choices of days, and others are advised more sessions than they planned |

An empty number of days is a person who has not filled in the survey. This answers the second column, with `<required>` taken from the table and `<commit>` from the search above:

```bash
git merge-base --is-ancestor <required> <commit> && echo contains || echo "does NOT contain, or unknown commit"
```

Unless it prints `contains` for every row that applies, do not roll back: fix forward instead. A version without `fa9ade3` ignores moved and extra sessions, so it can offer the same session twice.

**3. Roll back.**

```bash
npx wrangler rollback <version-id> -y -m "why"
```

If the check was missed, nothing saved is lost: roll forward and the dashboards work again.

`-y` is required in a non-interactive shell. Roll forward the same way, passing the newer version ID. Note that `versions list` is hard-capped at 10 entries (`VERSION_LIST_LIMIT` in Wrangler), so an older rollback target may exist without appearing there — find it in the Cloudflare dashboard.

Confirm which version is actually serving:

```bash
npx wrangler tail --format json   # start FIRST, then send traffic
```

Each invocation reports `scriptVersion.id` and `outcome`. Two traps: `tail` only shows traffic that arrives while it is running, and **a tail session does not follow a rollback** — restart it after any rollback or deploy, or it will keep reporting the previous version ID.

**Rollback reverts code only.** It does _not_ revert:

- **runtime secrets** — so never rotate a secret in the same change as a deploy. There is no `wrangler secret rollback`: reverting the code strands it against whatever key is currently set, and a wrong-but-present key is worse than a missing one, because `createClient()` only returns `null` when a value is **absent** (`src/lib/supabase.ts`). A stale key still builds a real client, so there is no "NOT CONFIGURED" alarm in the logs — just failing auth.
- **Supabase migrations or data** — a commit that adds a migration is a **no-auto-rollback** point. Recover forward with a new migration instead, keep migrations in their own commit, and prefer expand/contract changes so old and new code are both valid for one deploy window.
- **answers saved since** — see step 2 above.
- **bound resources** — the `SESSION` KV namespace is shared across every version.
- **Supabase dashboard config** — Site URL, redirect URLs, the email-confirmation toggle, SMTP, the password reset template.

### Verifying a deploy without creating a user

`npm run smoke` signs up and then immediately signs in, so it only works where email confirmation is **off** — usually not the case in production. For a non-destructive production check, POST deliberately bad credentials:

```bash
U=https://<your-worker>.workers.dev
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" -X POST "$U/api/auth/signin" \
  -H "Origin: $U" -H "Content-Type: application/x-www-form-urlencoded" \
  --data "email=probe@example.com&password=wrong"
# → 302 .../auth/signin?error=Invalid%20login%20credentials
```

`Invalid login credentials` is Supabase's own error string, so that response proves the secrets resolved, `createClient()` returned a real client and the hosted project was reached — while creating no user. The `Origin` header is mandatory: without it Astro's `security.checkOrigin` returns 403, which looks like a broken deploy but is not.

## Smoke test

`scripts/smoke.mjs` is a dependency-free Node script that walks the whole auth flow (sign-up, sign-in, protected page, sign-out, password reset) over HTTP. Run it against the dev server or the production preview after dependency upgrades:

```bash
npm run dev            # or: npm run build && npm run preview
BASE_URL=http://localhost:4321 npm run smoke
```

It needs a reachable Supabase instance with email confirmation disabled, and its test mailbox, because it resets the password through a real email. Local Supabase has one at `http://localhost:54324`; set `MAILBOX_URL` if yours is elsewhere. After changing `supabase/config.toml`, restart local Supabase with `npx supabase stop` and `npx supabase start`.

> **Note:** the smoke test is one of several layers. It also covers the survey, today's plan, own workouts and the paths on an unplanned day. Unit and endpoint tests run with `npm test`, and what only a browser runs is under [Browser tests](#browser-tests). `context/foundation/test-plan.md` says which layer a new test belongs in.

## Browser tests

`npm run e2e` builds the app, starts it on port 4321 and uses it in Chromium: sign-in, the survey and today's answer, reducing a saved survey to fewer days, logging a workout from the week calendar by click and by keyboard, the dashboard, sign-in and the survey at phone width, a password reset through a real email, and typing before a form is ready. The tests are in `tests/e2e/`.

Install the browser once, and again after an upgrade of `@playwright/test`:

```bash
npx playwright install chromium
```

- Port 4321 must be free, so stop `npm run dev` first. The port is fixed, because local Supabase sends password reset links there.
- Local Supabase must be running. The tests create accounts, so they refuse any other Supabase. `npm run db:reset` removes the accounts, with all other local data.
- A failed test keeps a trace in `test-results/`, and the output shows the command that opens it.

## CI

GitHub Actions runs two jobs on every push to any branch and on every PR to `main`. Both must pass before a commit can reach `main`; see [Releasing a commit](#releasing-a-commit). **Neither deploys** — production is deployed by Cloudflare Workers Builds (see [Deployment](#deployment)), so the two pipelines never race.

- **ci** — `npm run release-build`, the same script as the deploy build: lint, `astro check`, `week-check`, tests, build and the migration record check. No repository secrets required: `SUPABASE_URL` and `SUPABASE_KEY` are `optional: true` in `astro.config.mjs`, so the build succeeds without them.
- **smoke** — starts a local Supabase via the Supabase CLI, runs `rls-check` and `catalogue-check`, checks that the generated database types are current, builds, runs the browser tests, then serves the production preview on the Cloudflare runtime and runs `npm run smoke` against it. No secrets required.

## License

MIT
