# The survey and account pages match (S-10) Implementation Plan

## Overview

Every page that still has the old dark "cosmic" look gets HomeFit's look, and that look becomes the app's only one. This covers sign in, sign up, confirm email, the five password-reset pages and the survey. The theme moves from the opt-in `.theme-homefit` class to `:root`. The old colours, `.dark` and `bg-cosmic` are deleted. No visible text, survey question, saved answer, client script or test label changes. Roadmap S-10, PRD refs MS-02 and MS-03.

## Current State Analysis

- Only `src/pages/index.astro:25` and `src/pages/dashboard.astro:32` use `<Layout homefit>`. That puts `theme-homefit` on `<body>` (`src/layouts/Layout.astro:13,16,33`) and preloads the Fredoka and Nunito latin files (`:27-30`).
- `src/styles/global.css` has these parts:
  - `:9-42` `:root` holds the shadcn neutral defaults.
  - `:44-76` holds `.dark`, which nothing ever sets.
  - `:119-121` defines `@utility bg-cosmic`.
  - `:133-156` holds `.theme-homefit` (inside `@layer base`), which defines HomeFit's values. `--highlight` exists only there.
  - The comment at `:131-132` holds the two colour limits.
- The account pages:
  - Five of them render through `src/components/auth/AuthCard.astro:11-14`, which uses `bg-cosmic`, a translucent card (`bg-white/10 backdrop-blur-xl`) and a gradient h1. These are forgot-password, reset-link, new-password, reset-sent and password-changed.
  - `signin.astro:9-13`, `signup.astro:9-13` and `confirm-email.astro:22-25` copy that markup inline.
  - Links are `text-purple-300` and body text is `text-blue-100/*`.
- The shared form parts are all React and are used by both the account pages and the survey:
  - `FormField.tsx` is a raw `<input>`, `bg-white/10 text-white border-white/20 focus:ring-purple-400` (`:5-6,67`). It has pre-hydration value adoption (`:37-46`) that must stay.
  - `PasswordToggle.tsx`
  - `ServerError.tsx:11`
  - `SubmitButton.tsx:18`, a shadcn `Button` with `bg-purple-600`.
  - None of them use `buttonVariants`, `focusRing` or `focusOutline` from `src/lib/styles.ts`.
- `src/pages/survey.astro:55-60` renders `<main class="bg-cosmic …">`, a gradient h1 "Tell HomeFit how you train", and the `SurveyForm` island.
  - `SurveyForm.tsx` (735 lines) uses shadcn `Card`, `Checkbox`, `RadioGroup`, `Progress` and `Label`, all with translucent glass classes. The progress box is at `:257-267`, the section cards at `:544-547`, the legends at `:586-589`, the option rows at `:623-682` and the "soon" pill at `:632`.
  - Every control sits on glass, not on white.
- Each page has an h1 today:
  - Sign in: "Sign in"
  - Sign up: "Sign up"
  - Confirm email: "Registration successful" in dev, "Check your email" in production
  - Forgot password: "Reset your password"
  - Reset link and new password: "Set a new password"
  - Reset sent: "Check your email"
  - Password changed: "Password changed"
  - Survey: "Tell HomeFit how you train"
- Home and dashboard each copy a header: a `bg-secondary` band with the "HomeFit" brand link (`index.astro:30-44`, `dashboard.astro:34-47`). The dashboard's header has a "Sign out" form.
- `src/components/Banner.astro:27-41` has hardcoded hex colours for the missing-configuration banners. `src/components/ui/LibBadge.astro` is unused and uses old colours.
- The open change `context/changes/password-reset/` built the five reset pages. Its approved wording (its `plan.md:67-90`) is locked. Only its hosted row 3.5 is open.

## Desired End State

- Every page uses HomeFit's look, with no opt-in. A signed-out person who goes from the home page to sign up, the survey and the dashboard sees one design throughout.
- The account pages share one HomeFit header, which carries the brand only. The account card is a centred white card on a soft background, with the kettlebell beside the heading as in the approved mockup. Form fields sit on white, and buttons use the shared button styles with the navy focus outline.
- The survey keeps its sections, order, questions, progress box and Save button. It is shown as white cards, and its checked choices are marked by more than colour.
- `global.css` has one theme in `:root`, and no `.dark`, `.theme-homefit` or `bg-cosmic`. `Layout` has no `homefit` prop and always preloads the fonts.
- Every visible string matches the approved `copy.md`. All of it is unchanged.
- Each page's h1 is the one named in `copy.md` (F6).
- Verified by:
  - lint, types and unit tests;
  - smoke;
  - all browser walks, including a new phone check of sign-in and the survey at 360 px;
  - screenshots of every page at 360 and 1280 px against the mockup;
  - one release, followed by a live check.

### Key Discoveries:

- `src/pages/auth/reset-link.astro:29-59` takes the session from behind the `#` with a script that finds `document.querySelector("form")` and `form.querySelector("button")`. A header form placed before it, such as Sign out, would break it. The account header therefore has no form.
- `tests/e2e/early-typing.spec.ts:16-24` expects exactly one `astro-island` on `/auth/signin`, so the header must not be an island.
- `tests/e2e/support/test.ts:40` expects the islands to hydrate. They must stay `client:load`.
- Smoke reads the survey from the `SurveyForm` island's props (`scripts/smoke.mjs:176-192`). The prop names `initialAnswers`, `trainerOptions` and `serverError` must stay.
- Smoke also checks reset pages for `action="/api/auth/reset-link"` (`:693`) and `For ${email}` (`:717`).
- The walks find elements by text:
  - `support/test.ts:50-52`: "Email", "Password", "Sign in".
  - `password-reset.spec.ts:14-46`: "Forgot password?", "Send link", the heading "Check your email", "Continue", "New password", "Confirm new password", "Save password", the heading "Password changed", and the rejected-link text.
  - `main-path.spec.ts:39-44,83`: the fieldset groups named by each question, the option labels, and "Save survey".
- shadcn `Card`, `Checkbox`, `RadioGroup`, `Progress` and `Button` read the theme variables. Moving the values to `:root` restyles them everywhere at once (S-07 `plan.md:11,23`).
- Measured contrasts from S-07:
  - white on raspberry: 5.37
  - raspberry on light blue: 4.58
  - navy on every background: above 9
  - raspberry on pink: 4.17, which fails for text
  - form border on light blue: 2.73, which fails; on white it is 3.20
- S-08 follow-up F4: a checked radio on pink measures 4.17:1.

## What We're NOT Doing

- No wording changes: no new, changed or removed visible strings, error messages or headings, and no new header links. If the mockup needs a string that does not exist, it goes into `copy.md` for approval first.
- No change to the survey's questions, order, answers, validation, saved fields or island props, and no regrouping into steps.
- No change to any API route, middleware, Supabase call, database or migration, or to the reset-link script's behaviour.
- No dark mode. `.dark` is deleted, and shadcn's unused `dark:` classes in `src/components/ui/*` stay as generated.
- No work on the password-reset change's hosted Supabase step or its archive. That change stays open for row 3.5.
- No new drawings. The kettlebell is reused as it is.
- No restyle of `Banner.astro`'s configuration banners, which are developer-facing and keep their hex colours. `LibBadge.astro` is deleted because nothing imports it.

## Implementation Approach

The mockup and wording come first, approved by the owner, as in S-07 and S-08. Then the theme moves to `:root`, which restyles every shadcn part at once, and the account pages and form parts are restyled to match the mockup. The survey follows in its own phase because of its size. The phone walk, docs and one release come last.

Each restyle keeps every text, role, label, island and prop a test reads. Where markup has to change, the same commit updates the test to one that proves the same thing. Where the mockup and this plan differ on looks, the mockup wins. On text, `copy.md` wins.

## Critical Implementation Details

- **Ordering:** `bg-cosmic`, the old `:root` values and `.theme-homefit` must not be deleted until no page uses them. The theme switch (Phase 2) makes the survey's glass classes look wrong on white until Phase 3 restyles it. Both land before the single release, so production never shows the mix.
- **Fonts:** with the theme in `:root`, the preload in `Layout.astro` runs on every page. The `@fontsource-variable` imports in `global.css` stay, and no font is fetched from Google.

## Phase 1: Mockup and wording

### Overview

One self-contained mockup and a full wording list, approved by the owner before any code changes. Stop after this phase until both approvals are given.

### Changes Required:

#### 1. Mockup

**File**: `context/changes/survey-and-account-pages-redesign/mockups/account-pages.html`

**Intent**: Show the brand-only header and the white account card, with the kettlebell beside the heading, on a soft background. Show it for sign in (with an error and the password toggle), sign up, forgot password, new password (with "For {email}") and password changed. Also show the survey restyled in place: progress box, a section card, radio and checkbox rows checked and unchecked, the "soon" pill, an error, and Save. States switch by hash, as in S-09's mockup.

**Contract**:

- Theme values from `.theme-homefit` only. Hex colours are allowed only inside the drawing.
- Real strings from the current pages.
- Readable at 360 and 1280 px.
- Fields on white.
- The checked state is shown by more than colour: a filled dot or tick plus a navy border.
- Raspberry is never used as text on pink.
- The navy focus outline is shown on one field and one button.
- The mockup loads no fonts from Google. It uses the theme's font names with a system fallback.

#### 2. Wording list

**File**: `context/changes/survey-and-account-pages-redesign/copy.md`

**Intent**: List every visible string on the nine pages and in the shared form parts, with its source file, and mark each one Unchanged. Name each page's h1 (F6). Include an approval checkbox. List new strings only if the mockup truly needs one, in which case the owner approves it here.

**Contract**:

- Sections: Unchanged / New / Removed.
- One row per string, including validation messages, pending button text, aria-labels ("Show password" / "Hide password") and the dev and production variants of confirm-email.
- A heading table maps each page to its h1.
- The list ends with "- [ ] Owner approves this list (date, and any changes):".

### Success Criteria:

#### Automated Verification:

- The mockup uses no colour outside the theme's values and the drawing. Check this with a grep of its hex values against `.theme-homefit`.

#### Manual Verification:

- The owner approves the mockup at 360 and 1280 px.
- The owner approves the wording list and the h1 of each page.

---

## Phase 2: Theme as the default, and the account pages

### Overview

HomeFit's theme becomes the app's only one, the account pages share a header and a white card, and the shared form parts take the new look.

### Changes Required:

#### 1. Theme in `:root`

**File**: `src/styles/global.css`, `src/layouts/Layout.astro`, `src/pages/index.astro`, `src/pages/dashboard.astro`

**Intent**: Move HomeFit's values, including `--highlight` and `--radius`, into `:root` and delete the old neutral values, `.dark`, `@custom-variant dark` and `.theme-homefit`. Keep `body` on the theme's background, font and text colour. `Layout` loses the `homefit` prop and always preloads the fonts, and home and the dashboard stop passing it. Keep `bg-cosmic` until Phase 3.

**Contract**:

- `:root` defines every variable that `@theme inline` reads, including `--chart-*` and `--sidebar-*`, kept as they are or mapped to theme values.
- The colour-limit comment stays beside the values.
- Home and the dashboard render with the same classes as before. Compare with the class-identity check used in S-09.

#### 2. Shared header

**File**: `src/components/SiteHeader.astro` (new), `src/pages/index.astro`, `src/pages/dashboard.astro`

**Intent**: One server-rendered header: the light-blue band with the "HomeFit" brand link, plus an optional slot on the right. Home passes its Sign in and Sign up links, and the dashboard passes its Sign out form. The account pages pass nothing. The survey passes Sign out in Phase 3.

**Contract**:

- Not an island, and it contains no `<form>` unless the page passes one.
- The rendered markup of home and the dashboard is unchanged, so smoke's home-page check (`smoke.mjs:729-733`) keeps passing.

#### 3. Account card and pages

**File**: `src/components/auth/AuthCard.astro`, `src/pages/auth/{signin,signup,confirm-email,forgot-password,reset-link,new-password,reset-sent,password-changed}.astro`

**Intent**: AuthCard renders the header, then the centred white card on the soft background with the kettlebell beside the heading, as in the mockup. Sign in, sign up and confirm-email stop copying the shell and use AuthCard. Links and text use theme names. The reset-link page's Continue button uses `mainButton`. Its script and its form's place on the page stay as they are.

**Contract**:

- Each page has one `<h1>` with the text named in `copy.md`, inside `<main>`, with `<header>` before it.
- The form remains the first `<form>` on `/auth/reset-link`.
- Sign-in keeps exactly one island.

#### 4. Form parts

**File**: `src/components/auth/{FormField,PasswordToggle,ServerError,SubmitButton}.tsx`, `src/components/auth/{SignInForm,SignUpForm,ForgotPasswordForm,NewPasswordForm}.tsx` (class strings only)

**Intent**: Fields on white use the theme border and navy text, with the navy focus outline. The error state uses `text-destructive` and a destructive border. The submit button uses `buttonVariants` with `mainButton` and `focusRing`, full width. The toggle and the hints use theme names.

**Contract**:

- Labels, ids, names, types, placeholders, aria-labels, value adoption and pending text are unchanged.
- No hex colours.
- Classes are built with `cn()`.

### Success Criteria:

#### Automated Verification:

- Lint, types and unit tests pass.
- Smoke passes against the production preview.
- All browser walks pass, including `password-reset.spec.ts`. It fails when the reset-link script's `querySelector("form")` would find a different form, which is checked by temporarily adding a form to the header.
- Home and the dashboard render identical classes before and after the theme move. Check this with the class-identity script used in S-09.

#### Manual Verification:

- At 360 and 1280 px, each of the 8 account pages matches the approved mockup, with no sideways scroll.
- Keyboard: Tab reaches the header link, every field, the toggle and the button, each with a visible navy outline.

---

## Phase 3: Survey

### Overview

The survey is restyled in place, its header gets Sign out, and the old style is deleted.

### Changes Required:

#### 1. Survey page and form

**File**: `src/pages/survey.astro`, `src/components/survey/SurveyForm.tsx` (class strings only)

**Intent**: The page uses the shared header with Sign out, a white or soft background, and the h1 from `copy.md` in `font-display`. In the form:

- the progress box, section cards, legends, option rows, the "soon" pill, errors and the disabled-reason box take theme names, as in the mockup;
- checked radios and checkboxes show a dot or tick plus a navy border;
- option rows sit on white.

**Contract**:

- Sections, order, question text, fieldset and legend structure, option labels, hidden fields, island props and the Save button are unchanged.
- The checked state never relies on raspberry text on pink.

#### 2. Remove the old style

**File**: `src/styles/global.css`, `src/components/ui/LibBadge.astro`

**Intent**: Delete `@utility bg-cosmic` once nothing uses it, and delete the unused LibBadge.

**Contract**: `grep -r "bg-cosmic\|theme-homefit\|text-blue-100\|purple-" src/` finds nothing.

#### 3. Contrast

**File**: none (measured, then recorded in the plan's Addendum)

**Intent**: Measure the checked radio and checkbox against their row background, and the option-row border against its background. If any value is below 3:1 for a non-text mark, fix it.

**Contract**: The measured ratios are written into the Addendum.

### Success Criteria:

#### Automated Verification:

- Lint, types and unit tests pass.
- Smoke passes, including reading the saved survey back.
- All browser walks pass, including `main-path.spec.ts`.
- The grep for old-look classes is empty.

#### Manual Verification:

- At 360 and 1280 px the survey matches the approved mockup, with no sideways scroll, in its states: empty, partly filled, with an error, and saved.
- Keyboard and screen reader: every question is a named group, every option can be reached and announces whether it is checked, and the focus outline is visible.
- The measured contrasts are 3:1 or more for checked marks and borders.

---

## Phase 4: Phone walk, docs and release

### Overview

A phone check of the two most-used pages, the docs for one look, and one release.

### Changes Required:

#### 1. Phone walk

**File**: `tests/e2e/account-phone.spec.ts` (new)

**Intent**: At 360 px, on a new account, the walk opens sign-in and then the survey. On each page, every link, button, field and heading in main must end inside 360 px, and the h1 must be in the viewport. It then fills and saves the survey and checks the saved answers, as `main-path` does.

**Contract**:

- Follows test-plan §6.8: role and label locators, `waitUntilInteractive`, no waits, run twice, deliberate break.
- The break is giving the survey card a fixed width over 360 px.

#### 2. Docs

**File**: `AGENTS.md` (Visual style), `context/foundation/test-plan.md` (risk row and known gaps), `context/foundation/roadmap.md`

**Intent**: Rewrite Visual style for one look in `:root`: no opt-in and no `bg-cosmic`; the header is `SiteHeader.astro`; the account card is `AuthCard.astro`. Add a test-plan risk row: "an account or survey page is cut off or unreadable on a phone", with its tests. Update the known gap that only the dashboard was checked at 360 px. Fix S-09's stale roadmap line, which says the form stays folded for today.

**Contract**: AGENTS.md no longer mentions `homefit`, `theme-homefit`, `bg-cosmic` or "S-10".

#### 3. Release

As in S-09: push the branch, wait for CI `ci` and `smoke`, get the owner's approval, push to `main`, then do a live check.

### Success Criteria:

#### Automated Verification:

- The phone walk passes twice in a row, and fails when the survey card is wider than the screen.
- All walks and the release build pass.
- CI jobs `ci` and `smoke` pass for the pushed commit.

#### Manual Verification:

- The owner approves the push to main. On the live site, sign-in and the survey show the new look on a phone and a computer.

---

## Testing Strategy

### Unit Tests:

- No new logic. Existing tests must keep passing. If a form part's markup changes a role or label, its test (if any) changes in the same commit.

### Integration Tests:

- Smoke covers sign-up, sign-in, the survey save and read-back, the password reset, the home page and the dashboard. Its markup reads stay valid, or change in the same commit to an equivalent proof.
- Browser walks:
  - `main-path`
  - `early-typing`
  - `password-reset`
  - `dashboard-phone`
  - `dashboard-calendar`
  - the new `account-phone`

### Manual Testing Steps:

1. Screenshot all nine pages at 360, 768 and 1280 px and compare them with the mockup.
2. Tab through sign-in, sign-up and the survey, and check that the outline shows on each control.
3. Measure the survey's checked-state and border contrasts.
4. After the release, sign in and open the survey on the live site at phone and computer widths.

## Performance Considerations

The fonts are now preloaded on the account pages too. They were already imported globally, so this only moves the download earlier. The change adds no client JavaScript.

## Migration Notes

None. There are no data or schema changes.

## References

- S-07 visual style: `context/archive/2026-12-20-home-page-and-visual-style/plan.md` (theme values, colour limits, opt-in rationale)
- S-08 mockup and wording pattern: `context/archive/2026-12-20-dashboard-redesign/plan.md:54`, `copy.md`
- Follow-ups F4 and F6: `context/archive/2026-12-20-dashboard-redesign/follow-ups/review-fixes.md`
- Password reset: `context/changes/password-reset/plan.md:31-33,67-90`
- Test rules: `context/foundation/test-plan.md` §6.5 rule 11, §6.8
- Lessons: `context/foundation/lessons.md` (wording confirmation)

## Decisions

| #   | Decision              | Choice                                                                                                                                |
| --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Header                | A brand-only shared header. The survey adds Sign out. There is no header form on account pages, which protects the reset-link script. |
| 2   | Layout and mockups    | One mockup: a white card on a soft background, with the kettlebell beside the heading.                                                |
| 3   | Old style             | Delete the old `:root` values, `.dark`, `bg-cosmic` and the `homefit` flag.                                                           |
| 4   | Survey                | Restyle it in place. There is no regrouping.                                                                                          |
| 5   | Password reset change | Plan around it. Its wording and script are kept, and it stays open for its hosted step.                                               |
| 6   | Phone check           | One phone walk covers sign-in and the survey at 360 px.                                                                               |
| 7   | Release               | One release.                                                                                                                          |

All seven were chosen by the owner on 2026-12-21, each as the recommended option.

## Addendum (implementation)

- Phase 1, owner decisions (2026-12-21):
  - **Mockup:** the mockup (`mockups/account-pages.html`) is approved. It has 12 states: the 8 account pages, 3 survey parts, and keyboard focus. The subagent added the reset-link, reset-sent and confirm-email states so that every account page has a reference.
  - **Owner's change:** on phones (below 480 px) the kettlebell sits above the heading, so a long heading such as "Set a new password" is centred on one line. On wider screens the kettlebell sits beside the heading.
  - **Wording:** the wording list (`copy.md`) is approved with every string unchanged. Confirm email keeps its emoji (✅ in dev, 📧 in production) above the heading, next to the kettlebell. "HomeFit" in the header and "Sign out" on the survey are existing strings that are reused on these pages.
  - **"soon" tag:** it belongs to the goal options (Healthy lifestyle, Strength), not the trainers, so the mockup shows it on the goal card.
  - **Placeholders:** they are navy at reduced opacity. Phase 2 needs a theme-only class for them, with no hex.

- Phase 2:
  - **Header:** `SiteHeader.astro` takes an optional `class` for its inner row, so home keeps its own row. The class dump of home and the dashboard is identical before and after; only `theme-homefit` left `<body>`.
  - **Links:** `textLink` was added to `src/lib/styles.ts` for the links on the account pages: raspberry, underlined, with the navy outline. It uses `rounded-[4px]` because `--radius` is now 1.25rem.
  - **Emoji:** `AuthCard` takes an optional `emoji` for confirm email. It is now `aria-hidden`, so screen readers no longer read it, and the visible text is unchanged.
  - **Buttons:** fields and the main buttons are 48 px tall (`h-12`), as in the mockup. Placeholders use `text-foreground/75`.
  - **Break check:** with a sign-out form added to the header, `password-reset.spec.ts` failed (waitForURL timeout). The form was removed again.
  - **Outline check:** a keyboard walk over sign in, sign up and forgot password found 16 controls, each with a solid 3 px navy outline. Measured too early, the fields read half-strength, because of their colour transition.
  - **Screenshots:** sign in, sign up, forgot password, reset sent, password changed, confirm email, and reset link (which redirects to forgot password when it has no token) were checked at 360 and 1280 px, with scrollWidth equal to the viewport. New password needs a recovery session, so the reset walk covers it in a browser, but it had no screenshot.
  - **Survey:** it shows the new form parts on its old glass background until Phase 3. This is expected.

- Phase 3:
  - **Contrast, measured in Chromium at 360 px:**
    - checked radio border and dot on a white row: 5.37:1
    - checked row border (navy) on a white card: 11.67:1
    - unchecked control and row border: 3.20:1
    - The section card's light-blue edge on pink is decorative, as on AuthCard.
  - **Checked rows:** the 3 px border is a 2 px border plus a 1 px inset ring, so a row does not shift when it is checked.
  - **Section titles:** they stay shadcn `CardTitle` divs, because the survey's structure must not change. They are styled like the mockup.
  - **Screenshots:** empty, with errors, and partly filled, at 360 and 1280 px, with scrollWidth equal to the viewport. The saved state and the named groups are covered by `main-path.spec.ts` and smoke, both green.
  - **Removed:** `@utility bg-cosmic` and the unused `LibBadge.astro`. The grep for old-look classes in `src/` is empty.

- Phase 4:
  - **First break check:** `account-phone.spec.ts` first checked only headings, links, buttons, fields, radios and checkboxes. With the survey cards widened to 420 px it stayed green, because the cards' titles are divs and the radio and checkbox circles sit at the left. The walk now also checks every question group (`role=group`), and with the same break it fails on "What are you training for?". It passes twice in a row with the break removed.
  - **Scroll:** ticking scrolls the page, so the walk goes back to the top before its second "fits" check.
  - **Test plan:** it gained risk #10 (phone layout of sign-in and the survey) and the updated known gap.
  - **Roadmap:** S-09's stale "form stays folded for today" line was corrected.

- Release (2026-12-21):
  - **Pushed:** `daa103f` went to `main` after CI `ci` and `smoke` passed on the branch and the owner approved. The pre-push migration check passed, and Cloudflare deployed version `165ba7a6`.
  - **Live check, signed out:** sign in, sign up, forgot password, reset sent, password changed, confirm email, reset link and home show the new look at 360 and 1280 px, with no sideways scroll and the h1s named in `copy.md`. `/survey` and `/dashboard` redirect to sign-in, and `no-store` is still set.
  - **Owner check:** the owner confirmed the signed-in survey on a phone and a computer on 2026-12-21 (row 4.4).

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Mockup and wording

#### Automated

- [x] 1.1 The mockup uses no colour outside the theme's values and the drawing — 731dd7f

#### Manual

- [x] 1.2 The owner approves the mockup at 360 and 1280 px — 731dd7f
- [x] 1.3 The owner approves the wording list and the h1 of each page — 731dd7f

### Phase 2: Theme as the default, and the account pages

#### Automated

- [x] 2.1 Lint, types and unit tests pass — a05961d
- [x] 2.2 Smoke passes against the production preview — a05961d
- [x] 2.3 All browser walks pass, and the password-reset walk fails when the header gains a form — a05961d
- [x] 2.4 Home and the dashboard render identical classes before and after the theme move — a05961d

#### Manual

- [x] 2.5 At 360 and 1280 px each account page matches the approved mockup, with no sideways scroll — a05961d
- [x] 2.6 Keyboard reaches every link, field, toggle and button with a visible navy outline — a05961d

### Phase 3: Survey

#### Automated

- [x] 3.1 Lint, types and unit tests pass — 1a249a3
- [x] 3.2 Smoke passes, including reading the saved survey back — 1a249a3
- [x] 3.3 All browser walks pass — 1a249a3
- [x] 3.4 The grep for old-look classes is empty — 1a249a3

#### Manual

- [x] 3.5 At 360 and 1280 px the survey matches the approved mockup in each state, with no sideways scroll — 1a249a3
- [x] 3.6 Every question is a named group, every option is reachable and announces its state, and focus is visible — 1a249a3
- [x] 3.7 Checked marks and borders measure at least 3:1 — 1a249a3

### Phase 4: Phone walk, docs and release

#### Automated

- [x] 4.1 The phone walk passes twice in a row, and fails when the survey card is wider than the screen — daa103f
- [x] 4.2 All walks and the release build pass — daa103f
- [x] 4.3 CI jobs ci and smoke pass for the pushed commit — daa103f

#### Manual

- [x] 4.4 The owner approves the push to main, and live sign-in and survey show the new look on a phone and a computer — daa103f
