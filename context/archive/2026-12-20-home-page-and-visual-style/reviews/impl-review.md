<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Home page and visual style

- **Plan**: context/changes/home-page-and-visual-style/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3
- **Date**: 2026-12-20
- **Verdict**: APPROVED
- **Findings**: 0 critical, 2 warnings, 5 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | PASS    |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | PASS    |

Success criteria re-run on 2026-12-20: both greps find nothing; lint, astro check, week-check, 1137 tests, migration-record-check and the build pass; 3 browser walks pass; smoke passes against the production preview. Break checks (3.2) and CI (3.4, run 50679541356) were verified during implementation. Manual items 1.4, 2.9 and 3.5 are owner decisions given in chat; the others have screenshots or script output.

After triage (all 7 fixed): lint, astro check, 1137 tests, week-check, record check, build, 3 browser walks and smoke pass; the preload URLs match the CSS font URLs.

## Findings

### F1 — Plan does not record the owner's kettlebell decision

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/home-page-and-visual-style/plan.md:5, :143; change.md (Notes empty)
- **Detail**: The plan still describes the mockup's pink kettlebell ("a kettlebell with a face", "the kettlebell from the mockup"). The owner replaced it during implementation with a light grey kettlebell with a light grey headband, used in the hero and as the favicon, and the mockup's constant sway and blink were dropped (consistent with "No constant animation"). Neither decision is written down in the change folder, so S-08 to S-10 planning would read the old design.
- **Fix**: Add an "Addendum (implementation)" section to plan.md above Progress, and a line in change.md Notes, recording both decisions and the date.
- **Decision**: FIXED

### F2 — Made-up week marks Wednesday as the real current date

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/components/home/ExampleWeek.astro:48
- **Detail**: The plan asked for `aria-current="date"` on Wednesday, and the code does that. But the week is an example: a screen reader announces Wednesday as "current date" whatever day it really is, which is false on six days out of seven. Sighted visitors see only the pink fill, which in an example reads as "this is today" without claiming the real date. A plan flaw, implemented faithfully.
- **Fix A ⭐ Recommended**: Remove `aria-current` from the example week (keep it in the real WeekStrip).
  - Strength: No false statement; needs no new wording, so no copy approval.
  - Tradeoff: Screen-reader users lose the cue that Wednesday is "today" in the example; the "Today's pick" card above still explains it.
  - Confidence: HIGH — one attribute, no visual change.
  - Blind spot: Whether the owner wants an explicit spoken "today" in the example.
- **Fix B**: Replace it with visually hidden text, for example "today in this example".
  - Strength: Keeps the cue for screen readers without a false date.
  - Tradeoff: New screen-reader copy, which needs the owner's approval first (lessons.md).
  - Confidence: MED — wording is the open question.
  - Blind spot: Smoke and CI do not check screen-reader text.
- **Decision**: FIXED (Fix A)

### F3 — Example week rebuilds slotLine's format

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/home/ExampleWeek.astro:58-65
- **Detail**: The plan says labels come from `slotLine` where it exists. The page splits type and intensity so the wide layout can stack them, and adds " · " on phones only; the result equals `slotLine`'s text but is a second copy of its format.
- **Fix**: Add a one-line comment that this mirrors `slotLine` and why it is split.
- **Decision**: FIXED

### F4 — Hero dumbbell is scenery, not the strength symbol

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: src/components/illustrations/HeroScene.astro:33-58
- **Detail**: The hero's purple dumbbell and bottle are drawn inline, not from `Dumbbell.astro` (pink), matching the mockup. AGENTS.md says "Dumbbell = strength", so a later editor could "fix" the hero to reuse the symbol, or reuse the hero's colours for strength.
- **Fix**: Add a comment in HeroScene that its dumbbell and bottle are scenery and that `Dumbbell.astro` is the strength symbol.
- **Decision**: FIXED

### F5 — Nothing stops raspberry "Done" landing on today's pink

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/components/home/ExampleWeek.astro:67
- **Detail**: The colour rule holds today ("Done" appears only on Monday and Tuesday, on white). If the fixed week were changed so that the today cell is done, raspberry text would land on pink (contrast 4.17, below the limit).
- **Fix**: Use `text-accent-foreground` for "Done" in the today cell, so the rule holds by construction.
- **Decision**: FIXED

### F6 — AGENTS.md focus note omits the ring buttonVariants already draws

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: AGENTS.md, "Visual style", Buttons bullet
- **Detail**: It says `outline-none` "hides the focus outline unless you add `focus-visible:outline-solid`". True for the outline, but `buttonVariants` already draws a faint 3px ring on focus, so the line could suggest buttons have no focus indicator at all.
- **Fix**: Reword: shadcn's own focus ring is faint on the pastel backgrounds; add `focus-visible:outline-solid` with the `focusRing` classes for the visible navy outline.
- **Decision**: FIXED

### F7 — Headings flash in a system font on first visit

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/styles/global.css:5-6
- **Detail**: The fonts use `font-display: swap` and there is no preload, so on a first visit the home page shows a system font until Fredoka and Nunito arrive. Pages without the theme download no fonts (checked).
- **Fix**: Preload the latin Fredoka and Nunito woff2 files in Layout.astro when `homefit` is set.
- **Decision**: FIXED
