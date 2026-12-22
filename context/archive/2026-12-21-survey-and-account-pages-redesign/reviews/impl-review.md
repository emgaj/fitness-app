<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: The survey and account pages match (S-10)

- **Plan**: context/changes/survey-and-account-pages-redesign/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-21
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 2 warnings, 4 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | PASS    |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | WARNING |
| Success Criteria    | WARNING |

Checks re-run on 2026-12-21:

- `npm run release-build`: PASS
- smoke against the production preview: PASS
- all 6 browser walks: PASS
- the grep for old-look classes in `src/`: empty

Plan drift:

- 32 MATCH, no MISSING.
- Every string is unchanged or approved.
- There is one h1 per page, as in `copy.md`.
- The reset-link script is byte-identical.
- SurveyForm changed only in its classes.
- EXTRA: 3 minor class-only touches (spinner `motion-reduce`, `pr-12` on every field, a 36 px toggle hit area).

## Findings

### F1 — `dark:` styles now follow the device's dark mode

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/styles/global.css:1-8 (removed `@custom-variant dark (&:is(.dark *));`)
- **Detail**:
  - **What changed:** deleting the custom variant with `.dark` switches Tailwind 4 back to its default `dark:` variant, `@media (prefers-color-scheme: dark)`. The built CSS confirms it: `dist/client/_astro/Layout.*.css` has `@media (prefers-color-scheme:dark){.dark\:border-input…}`.
  - **What a visitor in dark mode sees:**
    - the dashboard's and the survey's Sign out button (`otherButton`) loses its navy border and gets a grey-blue fill (`ui/button.tsx:16`);
    - the survey's radios and checkboxes get a grey-blue fill (`ui/radio-group.tsx:16`, `ui/checkbox.tsx:12`).
  - **Why it matters:** the measured contrasts and the "fields on white" rule no longer hold. This is live in production now. AGENTS.md says "there is no dark mode", which is not quite true.
- **Fix**: Put back a `@custom-variant dark (&:is(.dark *));` with a comment that it keeps shadcn's `dark:` classes from ever applying, and add a guard: the phone walk runs once with `colorScheme: "dark"` and checks that the survey's radios are on white.
  - Strength: A one-line fix that restores exactly the old behaviour. The generated ui files stay as they are, as the plan intends.
  - Tradeoff: A new check adds a few seconds to the walks.
  - Confidence: HIGH — confirmed in the built CSS; before this change the variant could never fire.
  - Blind spot: The dark-mode visit to production was not checked, because the sign-in there has expired.
- **Decision**: FIXED — `@custom-variant dark` restored with a comment, AGENTS.md says why it must stay, and `account-phone.spec.ts` gained a dark-mode test. With the line deleted, that test failed (radio fill `oklab(… / 0.3)` instead of white).

### F2 — The plan says row 4.4 is still open after it was ticked

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: context/changes/survey-and-account-pages-redesign/plan.md (Addendum, Release)
- **Detail**: The Addendum still says "Still open: the owner checks the signed-in survey…", but row 4.4 is `[x]`. The owner confirmed it on 2026-12-21.
- **Fix**: Replace the line with "the owner confirmed the signed-in survey on a phone and a computer on 2026-12-21 (row 4.4)".
- **Decision**: FIXED — the Addendum line now records the owner's confirmation.

### F3 — The phone walk's page-width check can never fail

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: tests/e2e/account-phone.spec.ts:20-21
- **Detail**: `AuthCard.astro` and `survey.astro` wrap the page in `overflow-x-clip`, so `scrollWidth <= innerWidth` always holds. The per-element loop is the real protection, and the break check proved it. `dashboard-phone.spec.ts` explains this in its header; this walk does not.
- **Fix**: Add the same note to the walk's header comment.
- **Decision**: FIXED — the walk's header comment explains the `overflow-x-clip` limit.

### F4 — The phone walk does not check the header

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: tests/e2e/account-phone.spec.ts:13
- **Detail**: `expectFitsPhone` looks only inside `main`. On the survey, the header holds the brand link and Sign out at 360 px, and nothing checks that they fit.
- **Fix**: Also run the right-edge check on the links and buttons in `page.getByRole("banner")`.
- **Decision**: FIXED — the walk also checks the header's links and buttons.

### F5 — The 800 px column is typed three times

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/components/SiteHeader.astro:12, src/pages/dashboard.astro:30, src/pages/survey.astro:56
- **Detail**: `mx-auto w-full max-w-[800px] px-5` is repeated, so a change of width must be made in three places.
- **Fix**: Export the column string from `src/lib/styles.ts` and use it in all three places.
- **Decision**: FIXED — `column` is exported from `src/lib/styles.ts` and used by SiteHeader, the dashboard and the survey. The home page and dashboard class dump is identical.

### F6 — Colour fades on fields and the password toggle

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: src/components/auth/FormField.tsx:8, src/components/auth/PasswordToggle.tsx:17
- **Detail**: `transition-colors` animates colour, while AGENTS.md says motion animates only `transform`. The fades predate S-10 and are short hover and focus fades.
- **Fix**: Add `motion-reduce:transition-none`, or drop the transitions.
- **Decision**: FIXED — both fades got `motion-reduce:transition-none`.
