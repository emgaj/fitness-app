# Home page and visual style — Plan Brief

> Full plan: `context/changes/home-page-and-visual-style/plan.md`
> Approved design: `context/changes/home-page-and-visual-style/mockups/d-pastel-friends.html`

## What & Why

HomeFit's home page is still the demo of the starter it was built from. This change replaces it with a page that says what HomeFit does, in a look of its own: sweet, light baby blue, with drawn equipment and a kettlebell with a face. Every later page will reuse that look.

## Starting Point

Pages have their colours typed into each component, and the shared theme settings are mostly the defaults. The survey does read those settings, so a global change would alter it before its own redesign. The browser tab icon and a Polish configuration message also come from the starter.

## Desired End State

A signed-out person sees what HomeFit does, an example week, and links to sign up and sign in. A signed-in person goes straight to today's answer on the dashboard. Other pages look as before until their own redesign.

## Key Decisions Made

| Decision           | Choice                                                                      | Why                                                                            |
| ------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Look               | "Pastel friends": light baby blue, pink kettlebell with a bow, round shapes | The owner asked for sweet and girly; plain backgrounds stay calm for daily use |
| Animation          | Two hops on opening, again on pointing or tapping                           | Lively, but it does not distract from reading and needs no pause button        |
| Signed-in visitors | Sent to the dashboard                                                       | They get today's answer without an extra click                                 |
| Rollout            | Page by page, through an opt-in theme                                       | No existing page changes by accident                                           |
| Wording            | Approved as listed in the plan                                              | Project rule: no wording ships without approval                                |
| Starter leftovers  | Favicon, tab title and Polish message go; README and unused files stay      | The owner chose the favicon only, beside what the roadmap already names        |
| Fonts              | Fredoka and Nunito, served by the app                                       | They have Polish letters for video titles, and no visit is reported to Google  |
| Release check      | Extend `smoke`, no browser walk                                             | The test plan reserves browser walks for what only a browser runs              |

## Scope

**In scope:**

- Theme, fonts, favicon, default tab title, English configuration message
- Home page with drawings, animation and example week
- Redirect for signed-in people
- Smoke checks, and a rule for later pages in `AGENTS.md`

**Out of scope:**

- The dashboard (S-08), the calendar (S-09), the survey and account pages (S-10)
- Dark mode, a separate logo, the README and package name
- Screenshot tests

## Architecture / Approach

A class, `theme-homefit`, redefines the variables that shadcn components already read. The layout applies it when a page asks. The page is static Astro with inline SVG and CSS. The drawings for strength, cardio and rest are separate components, because the dashboard and calendar will reuse them.

## Phases at a Glance

| Phase                       | What it delivers                                   | Key risk                                        |
| --------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| 1. The look                 | Opt-in theme, fonts, favicon, English message      | The theme leaks into existing pages             |
| 2. The home page            | The approved page, drawings, animation, redirect   | It looks worse in real use than in the mockup   |
| 3. Release checks and rules | Smoke test for both visitors, rule for later pages | A check that passes even when the page is wrong |

**Prerequisites:** none; F-04 and F-05 are done. Local Supabase is needed for `smoke` and `e2e`.
**Estimated effort:** small to medium: 3 phases, with no data or coaching changes. The owner's approval is needed for the finished page and for the push to `main`.

## Open Risks & Assumptions

- Until S-10, moving from the home page to sign-in changes from light blue to the dark starter look.
- Pastel colours leave little contrast to spare. Raspberry text on pink and form borders on light blue fail the measured limits, so the plan forbids both.
- The sentence about weight loss and five training days must change when the app supports more.

## Success Criteria (Summary)

- A new person can tell from the home page what HomeFit does, and sign up from there.
- A signed-in person never has to pass through the home page.
- Nothing on the dashboard, survey or account pages changes, apart from the tab icon.
