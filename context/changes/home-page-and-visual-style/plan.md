# Home page and visual style Implementation Plan

## Overview

Replace the starter's demo at `/` with HomeFit's own home page, in the "Pastel friends" look: light baby blue, pink, round shapes, and a kettlebell with a face that hops. The look is built as a theme that pages opt into, so that the dashboard (S-08) and the survey and account pages (S-10) can take it over later without a second design round. Roadmap item: S-07.

## Current State Analysis

- `/` renders `src/components/Welcome.astro`, the starter's demo. It shows the same page to everyone, including signed-in people.
- Pages type their colours into each component (`bg-cosmic`, `text-blue-100/80`, `bg-purple-500/30`). The theme variables in `src/styles/global.css` still have shadcn's grey defaults.
- The shadcn components do read those variables, and the survey uses `Card`, `Checkbox`, `RadioGroup`, `Progress` and `Label`. Changing `:root` would therefore change the survey.
- No web font is loaded.
- The starter also shows in the default tab title (`src/layouts/Layout.astro:10`), the favicon, and a Polish configuration message in `src/lib/config-status.ts`, with more Polish in the layout that shows it.

## Desired End State

A signed-out person who opens `/` sees what HomeFit does, an example week, and links to sign up and sign in, in the approved look and wording. A signed-in person who opens `/` lands on `/dashboard`. Every other page looks as it did before, apart from the favicon. A later page gets the look by asking the layout for it.

The approved design is `mockups/d-pastel-friends.html`. Where the mockup and this plan differ, the plan wins.

### Key Discoveries:

- Theme variables reach Tailwind through `@theme inline` (`src/styles/global.css`), so a class that redefines the variables restyles everything inside it, shadcn components included.
- The middleware fills `locals.user` on every request and sets `no-store` on every response (`src/middleware.ts`). The redirect needs no new sign-in check and no cache rule.
- When the sign-in check fails, `locals.user` is `null` and the public page still loads (`src/middleware.test.ts`, "still loads a public page when the sign-in check fails"). That must stay so.
- Video titles contain Polish letters. Fredoka and Nunito have the `latin-ext` subset, and their Fontsource packages load it only when a page needs it.
- Contrast measured for the chosen colours: white on the raspberry action colour 5.37, raspberry on light blue 4.58, navy text on every background above 9. Two pairs fail: raspberry text on pink (4.17), and the form border on light blue (2.73; on white it is 3.20).
- The test plan (§6.8, §7) reserves browser walks for what only a browser runs and excludes layout snapshots. `smoke` is the right check for this page.

## What We're NOT Doing

- No restyling of the dashboard, survey, account pages or configuration banner. Until S-10 the app has two looks.
- No change to the theme in `:root`, and no removal of `bg-cosmic`.
- No dark mode for the new look.
- No change to the README, the package name, `LibBadge.astro` or `public/template.png` (not selected by the owner).
- No constant animation and no pause button.
- No browser walk and no screenshot test for this page.
- No logo beyond the name HomeFit set in the heading font.
- No real video title or trainer name in the example, because it would suggest an endorsement.

## Implementation Approach

The theme is a class that redefines the existing shadcn variables and adds the few that the look needs. `Layout.astro` applies it when a page asks. The home page is static Astro with inline SVG and CSS, with no React island. The drawings are separate components, because S-08 and S-09 reuse the ones for strength, cardio and rest.

### Approved copy

Approved by the owner on 2026-12-20. Use it as written; any other visible or screen-reader text needs approval first.

| Where                               | Text                                                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Tab title of the home page          | HomeFit: know what to train today                                                                                  |
| Default tab title                   | HomeFit                                                                                                            |
| Top bar                             | HomeFit · Sign in · Sign up                                                                                        |
| Heading                             | Know what to train today                                                                                           |
| Below it, and the meta description  | HomeFit picks a workout video for each training day, based on what you've already done this week.                  |
| Buttons (below the intro, and last) | Sign up · Sign in                                                                                                  |
| Above the example                   | An example week                                                                                                    |
| Example pick                        | Today's pick / 30-minute cardio, no jumping / Cardio · moderate · 30 min                                           |
| Section heading                     | How it works                                                                                                       |
| Step 1                              | Answer nine questions / Say which five days you train, how long you have, and whether you can jump.                |
| Step 2                              | Open today's pick / On a training day you get three workout videos, with one picked for you.                       |
| Step 3                              | Log what you did / Did something else? Add it, and the rest of your week adjusts.                                  |
| Section                             | Not a training day? / HomeFit tells you whether to move a session, do an extra one or rest, and why.               |
| Section                             | Find out what to train today / HomeFit plans five training days a week, for weight loss.                           |
| Configuration message               | Supabase isn't configured, so signing up and signing in are turned off. See "Supabase Configuration" in README.md. |

Example week, a valid week from `coaching-week-spec.md` (WE-1), with Wednesday as today:

| Mon                | Tue              | Wed               | Thu                 | Fri               | Sat  | Sun  |
| ------------------ | ---------------- | ----------------- | ------------------- | ----------------- | ---- | ---- |
| Strength · intense | Cardio · intense | Cardio · moderate | Strength · moderate | Cardio · moderate | Rest | Rest |
| Done               | Done             |                   |                     |                   |      |      |

## Critical Implementation Details

**User experience spec.** The kettlebell hops twice when the page opens, then rests, and hops again when someone points at it or taps it. All motion stays under five seconds, so it needs no pause button. With `prefers-reduced-motion: reduce` nothing moves. The kettlebell is decoration, hidden from screen readers and not focusable: it must not look like a control that a keyboard user cannot reach. A tap has no hover, so a small client script restarts the animation for both.

**Colour limits.** Raspberry text never goes on pink, and form fields go on white only. The measured contrast fails otherwise.

## Phase 1: The look

### Overview

The theme, the fonts and the parts of the layout that still show the starter. No page uses the new look yet.

### Changes Required:

#### 1. Fonts

**File**: `package.json`, `package-lock.json`

**Intent**: Serve the fonts from the app itself, so that a visit sends nothing to Google and the build does not depend on another site.

**Contract**: Dependencies `@fontsource-variable/fredoka` (headings) and `@fontsource-variable/nunito` (text), both under the OFL licence. Their CSS is imported where the theme is defined.

#### 2. Theme

**File**: `src/styles/global.css`

**Intent**: Define the look once, by the names shadcn components already read, and only inside the class.

**Contract**: A class `theme-homefit` that redefines the existing variables and sets font, text colour and background. `:root` and `.dark` stay as they are. Values:

| Variable                                                    | Value                 | Use                              |
| ----------------------------------------------------------- | --------------------- | -------------------------------- |
| `--background`                                              | `#ffffff`             | page                             |
| `--foreground`, `--card-foreground`, `--popover-foreground` | `#2a3566`             | text                             |
| `--card`, `--popover`                                       | `#ffffff`             | cards, fields                    |
| `--primary` / `--primary-foreground`                        | `#c0326b` / `#ffffff` | main action                      |
| `--secondary` / `--secondary-foreground`                    | `#dcf0fd` / `#2a3566` | light blue bands                 |
| `--accent` / `--accent-foreground`                          | `#ffd9e6` / `#2a3566` | today, the pick                  |
| `--muted` / `--muted-foreground`                            | `#fff4f8` / `#2a3566` | quiet cards                      |
| `--highlight` (new)                                         | `#fff1c9`             | the butter-yellow band           |
| `--border`, `--input`                                       | `#7f8fbd`             | borders of fields, on white only |
| `--ring`                                                    | `#2a3566`             | focus                            |
| `--destructive`                                             | `#b3261e`             | errors                           |
| `--radius`                                                  | `1.25rem`             | corners; buttons are fully round |

New Tailwind names: `bg-highlight`, `font-display` (Fredoka) and `font-body` (Nunito).

#### 3. Layout

**File**: `src/layouts/Layout.astro`

**Intent**: Let a page ask for the look, and remove the starter's name and the Polish words.

**Contract**: New optional props `homefit?: boolean` (default `false`), which puts `theme-homefit` on `<body>`, and `description?: string`, which renders the meta description. The default title is `HomeFit`. The banner shows only the message: no "Uwaga:" and no link text.

#### 4. Configuration message

**File**: `src/lib/config-status.ts`

**Intent**: Say it in English and stop linking to the starter's repository.

**Contract**: The approved message. Remove `docsUrl` and `docsLabel`, which nothing uses any more.

#### 5. Favicon

**File**: `public/favicon.svg` (new), `public/favicon.png` (replaced)

**Intent**: Show the kettlebell's face in the browser tab on every page.

**Contract**: The kettlebell from the mockup, simplified to body, handle and face so that it is readable at 16 px. The PNG is a 48 px export for browsers without SVG icons. The layout links both.

### Success Criteria:

#### Automated Verification:

- The release build passes: `npm run release-build`
- `grep -rniE "10x Astro|Uwaga|Dokumentacja|nie jest" src/layouts src/lib` finds nothing

#### Manual Verification:

- Sign-in, survey and dashboard look the same as before, apart from the favicon and tab titles
- The favicon is recognisable in a light and a dark browser tab bar
- With `SUPABASE_URL` unset, the banner shows the approved English message

**Implementation Note**: The agent does the manual checks itself with browser tools and shows screenshots. Pause only for the owner's opinion of the favicon.

---

## Phase 2: The home page

### Overview

The page itself, the drawings and the redirect for signed-in people.

### Changes Required:

#### 1. Drawings

**File**: `src/components/illustrations/` (new): `Kettlebell.astro`, `Dumbbell.astro`, `SkippingRope.astro`, `Moon.astro`, `HeroScene.astro`

**Intent**: Move the mockup's drawings into components. The hero scene combines the kettlebell, dumbbell, bottle, mat, clouds and hearts. The dumbbell means strength, the rope cardio and the moon rest, here and on later pages.

**Contract**: Inline SVG, `aria-hidden="true"`, sized by the `class` prop. In the example week the word always stands beside the drawing, so nothing depends on recognising it.

#### 2. Hopping kettlebell

**File**: `src/components/illustrations/HeroScene.astro`

**Intent**: Two hops when the page opens, and again on pointing or tapping, as specified under Critical Implementation Details.

**Contract**: CSS keyframes from the mockup with a limited count, plus a small `<script>` that restarts them. Without JavaScript the hops on opening still play.

#### 3. Example week

**File**: `src/components/home/ExampleWeek.astro` (new)

**Intent**: Show the product itself: the pick and the seven days, with today marked.

**Contract**: An ordered list with `aria-current="date"` on Wednesday. Labels come from `src/lib/copy.ts` (`WEEKDAY_LABELS`, `slotLine`) where they exist there. Seven columns on a wide screen and one row per day on a phone, as `src/components/today/WeekStrip.astro` does. Fixed content: no database read.

#### 4. Page

**File**: `src/pages/index.astro`, `src/components/home/` (sections as needed)

**Intent**: Build the approved design from the theme's names, with no typed-in colours outside the drawings. Send a signed-in person to the dashboard.

**Contract**: `if (Astro.locals.user) return Astro.redirect("/dashboard")` before anything renders. When the sign-in check failed, `user` is `null` and the home page shows. Links: `/auth/signup`, `/auth/signin`. One `h1`, and `header` and `main` landmarks. Buttons are links styled with `buttonVariants`, at least 44 px high, with a visible focus ring.

#### 5. Removed components

**File**: `src/components/Welcome.astro`, `src/components/Topbar.astro`

**Intent**: Delete the starter's page and its top bar, which only that page used.

**Contract**: No remaining import.

### Success Criteria:

#### Automated Verification:

- The release build passes: `npm run release-build`
- The existing browser walks pass: `npm run e2e`
- `grep -rn "Welcome.astro\|Topbar" src` finds nothing

#### Manual Verification:

- Every visible line matches the approved copy
- The page reads well at 360, 768 and 1280 px, with no sideways scroll
- The kettlebell hops twice and rests, hops again on pointing and on tapping, and stays still with reduced motion
- A keyboard reaches every link in order with a visible focus ring, and the accessibility tree has no drawing in it
- Signed in, `/` opens the dashboard; signed out again, it shows the home page
- The owner likes the finished page on a desktop and a phone

**Implementation Note**: The agent does all checks except the last one and shows screenshots. Pause for the owner's approval of the finished page: every later slice copies it.

---

## Phase 3: Release checks and rules

### Overview

Keep the page working, and make sure later pages use the look in the same way.

### Changes Required:

#### 1. Smoke test

**File**: `scripts/smoke.mjs`

**Intent**: A `200` alone would accept an empty or starter page. Check what each kind of visitor gets.

**Contract**: The step "home renders" also expects the `h1` text "Know what to train today" and links to `/auth/signup` and `/auth/signin`. Report differences through `problems`, as other steps do. A new step right after the first successful sign-in expects `/` to answer 302 to exactly `/dashboard`, with `no-store`.

#### 2. Rule for later pages

**File**: `AGENTS.md`

**Intent**: S-08 to S-10 must reuse the look and not type colours in again.

**Contract**: A short section, "Visual style": how a page opts in; use the theme's names, never typed-in colours; which drawing means strength, cardio and rest; the two colour limits; motion is short and respects reduced motion; S-10 moves the theme to `:root` and deletes `bg-cosmic`. Also add the home-page checks to the description of `smoke`.

### Success Criteria:

#### Automated Verification:

- The smoke test passes against the production preview: `BASE_URL=http://localhost:4321 npm run smoke`
- The smoke test fails when the redirect is removed, and when the heading is changed (restore both afterwards)
- The release build passes: `npm run release-build`
- The CI jobs `ci` and `smoke` pass for the pushed branch

#### Manual Verification:

- The owner approves the push to `main`, and the live home page then works for a signed-out and a signed-in person

---

## Testing Strategy

### Unit Tests:

- None new. The page has no rules of its own, and `src/middleware.test.ts` already covers the sign-in check on `/`.

### Integration Tests:

- `smoke`: the home page for a signed-out person, and the redirect for a signed-in one.

### Manual Testing Steps:

1. Open `/` signed out at 360, 768 and 1280 px and compare it with the mockup and the approved copy.
2. Watch the hops, point at the kettlebell, tap it, then repeat with reduced motion on.
3. Tab through the page.
4. Sign in and open `/`, then sign out.
5. Open the sign-in page, the survey and the dashboard and compare them with screenshots taken before phase 1.

## Performance Considerations

The page ships no React and no image files. The browser loads only the font subsets that the page uses. Animate `transform` only.

## Migration Notes

No data changes and no migration. To undo it, revert the commits.

## References

- Approved design: `context/changes/home-page-and-visual-style/mockups/d-pastel-friends.html`
- Roadmap item: `context/foundation/roadmap.md`, S-07
- Copy rule: `context/foundation/lessons.md`, "Never ship user-facing copy without confirmation"
- Similar implementation: `src/components/today/WeekStrip.astro`

## Addendum (implementation)

Decided by the owner on 2026-12-20, after the plan was approved. Where this differs from the sections above, this wins.

- HomeFit's character is a light grey kettlebell with a light grey headband, a navy outline, shiny eyes, pink cheeks and a small smile (`src/components/illustrations/Kettlebell.astro`). It replaces the mockup's pink kettlebell in the hero, and the favicon (`public/favicon.svg`, `public/favicon.png`) is the same drawing. Change both together.
- The mockup's constant sway (dumbbell, bottle) and blink (kettlebell eyes) were dropped, as "No constant animation" requires. Only the kettlebell's hop moves.

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: The look

#### Automated

- [x] 1.1 The release build passes — 19b04b1
- [x] 1.2 No starter name or Polish text is left in the layout and lib — 19b04b1

#### Manual

- [x] 1.3 Sign-in, survey and dashboard look the same as before, apart from the favicon and tab titles — 19b04b1
- [x] 1.4 The favicon is recognisable in a light and a dark browser tab bar — 19b04b1
- [x] 1.5 With SUPABASE_URL unset, the banner shows the approved English message — 19b04b1

### Phase 2: The home page

#### Automated

- [x] 2.1 The release build passes — 716a281
- [x] 2.2 The existing browser walks pass — 716a281
- [x] 2.3 Nothing refers to Welcome or Topbar — 716a281

#### Manual

- [x] 2.4 Every visible line matches the approved copy — 716a281
- [x] 2.5 The page reads well at 360, 768 and 1280 px, with no sideways scroll — 716a281
- [x] 2.6 The kettlebell hops twice and rests, hops again on pointing and on tapping, and stays still with reduced motion — 716a281
- [x] 2.7 A keyboard reaches every link in order with a visible focus ring, and the accessibility tree has no drawing in it — 716a281
- [x] 2.8 Signed in, / opens the dashboard; signed out again, it shows the home page — 716a281
- [x] 2.9 The owner likes the finished page on a desktop and a phone — 716a281

### Phase 3: Release checks and rules

#### Automated

- [x] 3.1 The smoke test passes against the production preview — 6eae32c
- [x] 3.2 The smoke test fails when the redirect is removed, and when the heading is changed — 6eae32c
- [x] 3.3 The release build passes — 6eae32c
- [x] 3.4 The CI jobs ci and smoke pass for the pushed branch — 6eae32c

#### Manual

- [x] 3.5 The owner approves the push to main, and the live home page then works for a signed-out and a signed-in person
