<!-- IMPL-REVIEW-REPORT -->

# Implementation Review: Curated video catalogue

- **Plan**: context/changes/curated-video-catalogue/plan.md
- **Scope**: Full plan
- **Reviewed phases**: 1, 2, 3, 4
- **Date**: 2026-12-17
- **Verdict**: NEEDS ATTENTION
- **Findings**: 0 critical, 4 warnings, 3 observations

## Verdicts

| Dimension           | Verdict |
| ------------------- | ------- |
| Plan Adherence      | WARNING |
| Scope Discipline    | WARNING |
| Safety & Quality    | WARNING |
| Architecture        | PASS    |
| Pattern Consistency | PASS    |
| Success Criteria    | WARNING |

Automated criteria re-run on 2026-12-17, all passing: prettier check on the rubric and worksheet; `catalogue-check`; `rls-check`; `week-check` (39 cases); no reference to the provisional trainer list in `src`; lint; `astro check` (0 errors, 0 warnings); `db:types` regenerates with no diff. Both migration commits (37cd44c, 183c59c) contain only their migration. The seed migration matches all 25 worksheet rows exactly.

## Findings

### F1 — A failed trainer load can overwrite a saved trainer choice

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Safety & Quality
- **Location**: src/pages/survey.astro:39-45, src/lib/services/survey.ts:156-167
- **Detail**: If the page fails to load trainers, the form renders only "No preference" and the saved `preferred_trainers` are not pre-checked. If the POST then loads trainers successfully, the save writes `{no_preference}` over the person's earlier choice without telling them. This follows the accepted Phase 3 contract (plan.md:190, :198), so it is a plan gap rather than drift. It needs two failures in a row to differ from a successful load, so it is rare.
- **Fix A ⭐ Recommended**: When the trainer list fails to load, render the saved trainer ids as hidden `preferred_trainers` inputs, so the endpoint keeps them.
  - Strength: Preserves the saved choice with no new copy and no endpoint change; the endpoint already validates ids against the loaded set (survey.ts:156-167).
  - Tradeoff: The person cannot see or change those hidden selections on that page load.
  - Confidence: HIGH — the parser already reads every `preferred_trainers` value.
  - Blind spot: Have not checked how SurveyForm renders hidden inputs alongside the "No preference" checkbox.
- **Fix B**: Accept the behaviour and record it in the plan as a known limitation.
  - Strength: No code change; the case needs two consecutive failures.
  - Tradeoff: A silent overwrite of user data stays possible.
  - Confidence: MED — depends on how often the trainers query fails in practice.
  - Blind spot: No production error data yet.
- **Decision**: FIXED (Fix A) — saved trainer ids are resubmitted as hidden inputs when the trainer list fails to load; verified locally with the trainers grant revoked and restored.

### F2 — Check 4.6 is ticked, but tags were not checked by watching

- **Severity**: ⚠️ WARNING
- **Impact**: 🔎 MEDIUM — real tradeoff; pause to reason through it
- **Dimension**: Success Criteria
- **Location**: context/changes/curated-video-catalogue/plan.md:376
- **Detail**: Check 4.6 says every URL opens the intended video "with matching duration and high-impact tag". Links and lengths were verified automatically, and the product owner confirmed the check. But the intensity and high-impact tags came from titles and the trainers' own labels. The rubric's rules (talk test; no-jump alternative shown on screen) cannot be settled from a title. The worksheet itself marks three rows "spot-check".
- **Fix A ⭐ Recommended**: Add a note under the worksheet's "How this list was built" stating exactly what 4.6 covered (links and lengths verified; tags from titles; spot-checks by the product owner), and carry a "watch-verify tags" item to S-02.
  - Strength: Keeps the record honest without blocking; S-02 is the first consumer that depends on the tags.
  - Tradeoff: Tags stay unverified until then.
  - Confidence: HIGH — documentation only.
  - Blind spot: Which rows the product owner actually opened is not recorded.
- **Fix B**: Untick 4.6 until every video has been watched against the rubric.
  - Strength: Strictest match to the criterion as written.
  - Tradeoff: About 15 hours of video; blocks archiving the change.
  - Confidence: HIGH that it is accurate; LOW that it is worth the cost now.
  - Blind spot: None significant.
- **Decision**: FIXED (Fix A) — the worksheet records what 4.6 covered; watch-checking tags is carried to S-02 in roadmap F-03.

### F3 — Plan and brief still say the user picks the videos

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/curated-video-catalogue/plan.md:50, plan-brief.md (Key Decisions, curation row)
- **Detail**: Curation changed to "Claude proposes, the product owner approves". That is recorded in change.md and the worksheet, but plan.md (line 50 and the Phase 1 contract) and plan-brief.md still describe the old process.
- **Fix**: Add a dated addendum note to the plan brief's curation decision, pointing to the change.md note. Leave the plan's Phase blocks as written.
- **Decision**: FIXED — dated note added to the plan brief's curation decision.

### F4 — Trainer split stated as 10 / 15; the rows are 11 / 14

- **Severity**: ⚠️ WARNING
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Plan Adherence
- **Location**: context/changes/curated-video-catalogue/catalogue-worksheet.md (Tally), context/foundation/roadmap.md (F-03 answered bullet)
- **Detail**: Both files say "Caroline Girvan 10, Codziennie Fit 15". The worksheet and the database hold 11 `cg-` and 14 `cf-` videos.
- **Fix**: Change both to "Caroline Girvan 11, Codziennie Fit 14".
- **Decision**: FIXED — worksheet and roadmap corrected to Caroline Girvan 11, Codziennie Fit 14.

### F5 — Why the CLI is pinned is recorded only in the commit message

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Scope Discipline
- **Location**: .github/workflows/ci.yml:36-38
- **Detail**: The pin to Supabase CLI 2.117.0 (712bab2) is an out-of-plan fix. It is justified, since CLI v3 rejects `[inbucket]` in supabase/config.toml, but nothing in the file says why the pin exists or when to lift it. Separately, check 4.5 cites 3d94980, though CI only passed after 712bab2.
- **Fix**: Add a one-line comment above `version: 2.117.0` explaining the pin and the upgrade path (`[inbucket]` → `[local_smtp]`).
- **Decision**: FIXED — comment above the pin in ci.yml explains it and how to lift it.

### F6 — No video fits a 20-minute session

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Success Criteria
- **Location**: supabase/migrations/20261217140000_seed_catalogue_videos.sql
- **Detail**: The shortest active video is 21 minutes, so anyone who answered `session_minutes = 20` hits S-02's fallback in every slot. The rubric's duration filter is soft, so the coverage bar still passes. This is already noted in roadmap F-03 and the worksheet.
- **Fix**: None now; S-02 planning takes it as an input, or a later migration adds videos of 20 minutes or less.
- **Decision**: ACCEPTED — already recorded for S-02 in roadmap F-03 and the worksheet.

### F7 — The survey page loads profile and trainers one after the other

- **Severity**: 💡 OBSERVATION
- **Impact**: 🏃 LOW — quick decision; fix is obvious and narrowly scoped
- **Dimension**: Safety & Quality
- **Location**: src/pages/survey.astro:15-45
- **Detail**: `listTrainers` starts only after the profile query finishes. The two queries are independent, so each page load waits for two round trips in a row.
- **Fix**: Run both queries with `Promise.all`.
- **Decision**: FIXED — survey page runs the profile and trainer queries together with Promise.all.
