<!-- IMPL-REVIEW-REPORT -->
# Implementation Review: Today's Pick Implementation Plan

- **Plan**: context/changes/todays-pick/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-17
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 3 warnings, 7 observations

## Verdicts

| Dimension | Verdict |
|-----------|---------|
| Plan Adherence | WARNING |
| Scope Discipline | WARNING |
| Safety & Quality | WARNING |
| Architecture | PASS |
| Pattern Consistency | WARNING |
| Success Criteria | PASS |

Success criteria were re-run on 2026-12-17 and all pass: `npm test` (246), lint, `astro check` (0 errors), `week-check` (39/39), `db:reset`, `rls-check`, `db:types` (no diff), migration-only commit `0efe4ca`, build, and smoke. All 11 manual rows were exercised in the browser pane, with evidence recorded in the implementation session.

## Findings

### F1 — Stored row's slot is never checked against today's slot

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/todays-pick.ts:284
- **Detail**: Today's row is rebuilt only when `survey_completed_at > generated_at`. The slot line on the page comes from the freshly computed `todaySlot` (:349), but the videos come from the stored row. Nothing compares the row's `type`/`intensity` with `todaySlot`. With `PROGRESSION_WEEK = 1` the two can't diverge today. Once S-03 makes `w` variable, or a deploy changes the template or gate logic, the page could show one slot's label over another slot's videos. This is broader than the Q10 rule as written, so fixing it changes the rule.
- **Fix A ⭐ Recommended**: Also treat today's row as stale when its type or intensity differs from `slotToCatalogue(todaySlot.slot)`. Give the rebuild update a matching guard (the row's current slot) so it stays idempotent.
  - Strength: The slot line and the videos can never disagree, whatever changes the slot. It's about 5 lines and needs no schema change.
  - Tradeoff: It widens Q10 ("rebuild only after a survey edit"), so the plan's decision table needs a note.
  - Confidence: HIGH — the row already stores `type`/`intensity`, and `slotToCatalogue` exists.
  - Blind spot: The guard on the update has to cover both triggers. A plain `.lt("generated_at")` filter won't match a slot-only change.
- **Fix B**: Leave the code as it is and record it as a prerequisite in the S-03 plan, where `w` first becomes variable.
  - Strength: Keeps S-02 exactly to its approved Q10 rule.
  - Tradeoff: Relies on S-03 remembering it; if it doesn't, the mismatch reaches users.
  - Confidence: MED — the roadmap is read by /10x-plan, but this is a code-level detail.
  - Blind spot: A template or gate fix deployed before S-03 would cause the mismatch too.
- **Decision**: FIXED via Fix A — stale also when stored type/intensity differs from today's slot; update guarded on the read `generated_at`; Q10 note added to plan

### F2 — Redundant read-back on every training-day load

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/todays-pick.ts:327-333
- **Detail**: The read-back of today's row runs even when the row was already in `rows` and nothing was written. That adds a third sequential round trip to every load (profile, then videos and history, then read-back), and a fourth on a first open or a rebuild. The plan's Performance section implies the reads are parallel. The 2 s check (4.10) still passed at about 140 ms locally.
- **Fix**: Use `todayRow` directly when no write happened; keep the read-back only after an insert or update.
- **Decision**: FIXED — fresh row used as read; read-back only after a write

### F3 — Plan's Phase 3 test contract still states the old Q6 rule

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/todays-pick/plan.md:234
- **Detail**: The Q6 test bullet still says "with no fitting video, the shortest ranks first". Q6 was changed during Phase 3 so that fit is a yes/no bucket and length is not a sort key. The code, the tests, the decision table and the brief all follow the new rule; this bullet doesn't.
- **Fix**: Change the bullet to "fit is a yes/no bucket; length does not order videos that don't fit, and they rotate".
- **Decision**: FIXED — plan bullet rewritten to the revised Q6

### F4 — A survey save without JavaScript clears a stored timezone

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/survey.ts:120
- **Detail**: Every save writes `timezone: answers.timezone`. If the hidden field is still `""` (JavaScript failed, or the form was submitted before hydration), a previously valid zone is overwritten with NULL, and the person silently falls back to Europe/Warsaw.
- **Fix**: Leave `timezone` out of the update when the parsed value is null, so an existing zone is kept.
- **Decision**: FIXED — `timezone` omitted from the update when null

### F5 — Two page headings and an uneven heading outline

- **Severity**: 💬 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Pattern Consistency
- **Location**: src/pages/dashboard.astro:26-28, src/components/today/TodayPlan.astro:16,25, src/components/today/WeekStrip.astro:15
- **Detail**: The existing `<h1>Dashboard</h1>` stays and `Today` is an `<h2>` under it, so the approved page heading `Today` is not the page heading. `Or try one of these` and `This week` are `<h2>` elements alongside `Today`, although they belong to its section.
- **Fix A ⭐ Recommended**: Demote `Or try one of these` and `This week` to `<h3>` and keep `Dashboard` as the `<h1>`.
  - Strength: The outline is correct, and no copy changes, so no new approval is needed.
  - Tradeoff: The page still opens with `Dashboard`, not `Today`.
  - Confidence: HIGH — markup only.
  - Blind spot: None significant.
- **Fix B**: Make `Today` the page's `<h1>` and drop the `Dashboard` heading, demoting the sub-headings as in A.
  - Strength: Matches the plan's "Page heading: Today".
  - Tradeoff: It removes existing visible copy, which lessons.md says you must confirm.
  - Confidence: MED — the welcome line's placement may need adjusting too.
  - Blind spot: The existing smoke and auth flows only check for 200; nothing depends on the `Dashboard` text.
- **Decision**: FIXED via Fix A — sub-headings demoted to h3; `Dashboard` stays the h1

### F6 — A video retired during the day stays in today's proposals

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/lib/services/todays-pick.ts:337-347
- **Detail**: If a video is retired (`is_active = false`) after today's row was written, the stale check ignores it. The retired, possibly dead, link stays on the page until the next day. It still renders, because the full catalogue is read.
- **Fix**: Also treat today's row as stale when any of its videos is inactive.
- **Decision**: FIXED — stale also when a stored video is inactive or missing

### F7 — The create / rebuild / keep decision is untested

- **Severity**: 💬 OBSERVATION
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: src/lib/services/todays-pick.test.ts
- **Detail**: Unit tests cover the pure functions: ranking, history, local date and timezone. Nothing tests the branch in `getToday` that decides whether to create, rebuild or keep today's row. Smoke checks only reload stability. That gap is why F1 wasn't caught.
- **Fix**: Extract the decision into a pure helper, `todayRowAction(todayRow, profile, todaySlot)` returning `"create" | "rebuild" | "keep"`, and unit-test it. Cover: missing row, survey retaken, fresh row, and, if F1 is fixed, slot changed.
  - Strength: Fits the repo's "tests cover pure modules" rule (AGENTS.md), so no Supabase stub is needed.
  - Tradeoff: A small refactor of `getToday`.
  - Confidence: HIGH — the decision depends only on values `getToday` already has.
  - Blind spot: The write and re-read path stays covered only by smoke.
- **Decision**: DEFERRED — user will add the tests separately (should also cover the F1 and F6 conditions)

### F8 — Unplanned shared module src/lib/copy.ts

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: src/lib/copy.ts
- **Detail**: Phase 4 moved `WEEKDAY_LABELS` out of `SurveyForm.tsx` into a new `src/lib/copy.ts`, along with `WEEKDAY_NAMES` and `slotLine()`. The strings are unchanged and approved; the module isn't in the plan.
- **Fix**: Add a one-line note about the module to the plan's Phase 4 description, as an addendum.
- **Decision**: FIXED — one-line addendum under the plan's decisions table

### F9 — AGENTS.md still describes rls-check as profiles-only

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Pattern Consistency
- **Location**: AGENTS.md:20
- **Detail**: The Commands line says `rls-check` covers `public.profiles` only. It now also covers the catalogue, `day_proposals` and `profiles.timezone`.
- **Fix**: Update the Commands line and the Testing paragraph to list the tables it checks.
- **Decision**: FIXED — Commands line and Testing paragraph updated

### F10 — Owners can rewrite their own proposal rows freely

- **Severity**: 💬 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: supabase/migrations/20261217160000_create_day_proposals_and_profile_timezone.sql:69
- **Detail**: Authenticated owners hold UPDATE on every column. Through the API they can set any `generated_at`, slot or video id (for example a high-impact video) on their own rows. This only affects their own rows, so it isn't a security issue. But the stored history that feeds no-repeat and rotation can be edited by the person who owns it.
- **Fix**: No change for S-02. Note it for S-03/S-04 in case they start trusting these rows (column-level grants or an RPC).
- **Decision**: FIXED — no code change; note added to the S-03 and S-04 roadmap items

## Triage summary (2026-12-17)

- **Fixed**: F1 (Fix A), F2, F3, F4, F5 (Fix A), F6, F8, F9, F10 — 9
- **Deferred**: F7 — tests to be written by the user separately — 1

Verified after the fixes: `npm test` (246), lint, `astro check` (0 errors), build and `npm run smoke` all pass. A scratch check against local Supabase showed that a fresh row is kept on reload, that a stored slot mismatch rebuilds today's row with today's slot (F1), and that a retired pick is replaced (F6). The video was re-activated afterwards.
