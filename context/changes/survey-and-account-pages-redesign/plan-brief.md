# The survey and account pages match (S-10) — Plan Brief

> Full plan: `context/changes/survey-and-account-pages-redesign/plan.md`

## What & Why

Sign in, sign up, the five password-reset pages, confirm email and the survey still have the old dark "cosmic" look, so the app has two looks. S-10 gives them HomeFit's look and makes it the app's only one. No text, question or saved answer changes (roadmap S-10, MS-03).

## Starting Point

Home and the dashboard opt into the theme with `<Layout homefit>`. The other nine pages use `bg-cosmic`, a translucent card, purple buttons and fields on glass. Their form parts (FormField, SubmitButton, ServerError, PasswordToggle) and the survey's shadcn parts read the old `:root` colours.

## Desired End State

Every page shares one look:

- a light-blue HomeFit header;
- account pages as a white card with the kettlebell beside the heading;
- the survey as white cards with clearly marked choices.

The theme lives in `:root`, and `.dark`, `.theme-homefit`, `bg-cosmic` and the `homefit` flag are gone. All tests and wording are unchanged.

## Key Decisions Made

| Decision           | Choice                                                             | Why (1 sentence)                                                                                                      |
| ------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Header             | A shared brand-only header; the survey adds Sign out               | It matches home and dashboard without putting a form before the reset-link page's form, which its script finds first. |
| Layout and mockups | One mockup: a white card on a soft background, with the kettlebell | It follows the look chosen in S-07 and keeps form fields on white.                                                    |
| Old style          | Delete old `:root`, `.dark`, `bg-cosmic` and `homefit`             | One look; nothing sets `.dark` today.                                                                                 |
| Survey             | Restyle in place                                                   | Nothing a person answers or saves can change, and every test label stays.                                             |
| Password reset     | Plan around the open change                                        | Its wording and script are kept; its hosted step stays separate.                                                      |
| Phone check        | One walk: sign-in and the survey at 360 px                         | Covers the most-used pages cheaply.                                                                                   |
| Release            | One release                                                        | Production never shows a mix of looks.                                                                                |

## Scope

**In scope:**

- the theme moved to `:root`, with the old style deleted;
- a shared header;
- 8 account pages and their form parts restyled;
- the survey restyled;
- the h1 of each page named (F6);
- the checked-state contrast measured (F4);
- a phone walk, the docs and the release.

**Out of scope:**

- any wording change;
- survey behaviour or data;
- APIs, database and the reset script's behaviour;
- dark mode;
- the password-reset hosted step;
- new drawings;
- the developer config banners.

## Architecture / Approach

Moving HomeFit's values into `:root` restyles every shadcn part at once. The account pages share `AuthCard.astro` with a new server-rendered `SiteHeader.astro`, and the form parts switch to the shared button and focus styles. Every text, role, label, island and prop that smoke and the walks read stays the same.

## Phases at a Glance

| Phase                            | What it delivers                                               | Key risk                                                      |
| -------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------- |
| 1. Mockup and wording            | One approved mockup and `copy.md` (all unchanged, h1 per page) | A new string sneaks in; it needs explicit approval            |
| 2. Theme default + account pages | Theme in `:root`, shared header, 8 account pages restyled      | Breaking the reset-link script or the one-island sign-in page |
| 3. Survey                        | Survey restyled, contrast measured, `bg-cosmic` deleted        | Checked choices too faint; smoke's island-props read          |
| 4. Phone walk, docs, release     | 360 px walk, one-look docs, live release                       | Layout break on narrow phones                                 |

**Prerequisites:** S-07 and F-04 are done. Password-reset stays open; only its hosted step remains.
**Estimated effort:** about 3–4 sessions across 4 phases.

## Open Risks & Assumptions

- Phases 2 and 3 are released together, because between them the survey looks wrong on the branch.
- If the mockup needs any new string, the owner approves it in `copy.md` first.
- The fonts are now preloaded on every page. That is accepted, because they were already imported globally.

## Success Criteria (Summary)

- A person moving from home to sign up, the survey and the dashboard sees one HomeFit look, on a phone and a computer.
- Every word, question and saved answer is the same as before, and all tests pass unchanged or with an equivalent proof.
- The old style is gone from the code.
