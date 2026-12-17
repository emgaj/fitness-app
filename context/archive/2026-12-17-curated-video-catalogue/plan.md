# Curated Video Catalogue Implementation Plan

## Overview

Build roadmap item F-03: a hand-curated catalogue of about 20 workout videos from two trainers, stored in Supabase and tagged by type, intensity, trainer, duration and high impact. The survey's trainer list moves from a hardcoded constant to the catalogue. A coverage check proves the catalogue can fill every slot the coaching-week spec can ask for. S-02 `todays-pick` cannot propose anything until this material exists.

## Current State Analysis

- There is no catalogue. The only trainer data is the provisional `SURVEY_TRAINER_OPTIONS` constant in `src/types.ts:42-49` (`caroline_girvan`, `codziennie_fit`, `no_preference`). It feeds the survey form (`src/components/survey/SurveyForm.tsx:17`) and the validator (`src/lib/services/survey.ts:25-28`, `:163-173`).
- `profiles.preferred_trainers` is `text[]` (`supabase/migrations/20260930100000_add_survey_answers_to_profiles.sql`). A CHECK enforces distinctness and that `no_preference` stands alone. The column comment promises that F-03 "creates the trainer table and reconciles identifiers already stored here".
- The coaching-week spec (`context/foundation/coaching-week-spec.md`, Consumers table, line 45) gives F-03 its coverage target. The template emits `S-I`, `C-I`, `S-M` and `C-M`; the counterbalancing map may emit all six `[CS]-[LMI]` slots, and the one-off and rest offers use `C-L` and `C-M`.
- `context/foundation/survey-spec.md:45-46` defines the two filters the catalogue must support: `session_minutes` ("a video longer than this is not proposable") and `impact_allowed` ("removes high-impact cardio"). Open question 2 (`survey-spec.md:184-186`) delegates the coverage test against these filters to F-03.
- Verification is done by dependency-free scripts: `scripts/week-check.mjs` (no Supabase) and `scripts/rls-check.mjs`. The latter signs up test users with the publishable key against local Supabase and runs in CI's `smoke` job (`.github/workflows/ci.yml:50`).

## Desired End State

- `public.trainers` (2 rows, ids unchanged) and `public.videos` (≥18 active rows) exist locally and on the hosted project. Signed-in people can read them, signed-out visitors cannot, and no API role can write them.
- The survey lists trainers read from `public.trainers`, and `SURVEY_TRAINER_OPTIONS` no longer exists. Stored `preferred_trainers` values need no rewrite because the ids did not change.
- `npm run catalogue-check` passes locally and in CI. It asserts at least 3 active, non-high-impact videos in each of the 6 slots, plus valid URLs, durations and trainer references.
- `context/foundation/video-catalogue-rubric.md` defines every tag, so a later curator tags new videos the same way.

Verify with `npm run db:reset && npm run rls-check && npm run catalogue-check`, then sign in and open `/survey`.

### Key Discoveries:

- `src/pages/survey.astro:10-26` handles a failed load by showing a message and still allowing a submit. The trainer-list failure follows the same shape.
- `src/lib/services/survey.ts:163-173` silently drops unknown trainer ids and falls back to `no_preference`. That behaviour stays; only the set of known ids changes source.
- `src/pages/api/survey.ts` redirects to `/survey?error=<encoded>` on failure (AGENTS.md "Auth conventions"), and the new submit-time failure uses the same redirect.
- `scripts/rls-catalog.sql` lists RLS state, policies and grants for `public.profiles` so local and hosted output can be compared. It is extended to the two new tables.
- `lessons.md`: a commit touching `supabase/migrations/` contains only that migration, and no user-facing copy ships without confirmation. The two new messages below were confirmed during planning.

## What We're NOT Doing

- No proposal or selection logic: which three videos a day shows, the trainer tie-break and the relaxing of the session-length filter all belong to S-02.
- No `equipment` tag (deferred outside v1 by `survey-spec.md`).
- No admin UI and no in-app editing. The catalogue is edited only by migration (PRD §Access Control).
- No third trainer and no change to trainer ids, so no reconciliation migration for `preferred_trainers`.
- No thumbnails, embeds, video player or playback tracking (PRD Non-Goals).
- No automated ingestion or tagging, and no link-rot monitoring (PRD Non-Goals). Videos that disappear later are retired by hand with `is_active = false`.
- No hard deletes of video rows.

## Implementation Approach

The data comes first, then the code that reads it. Phase 1 delivers the tagging rules and a worksheet, so curation (the slowest step, done by the user) can start at once and run in parallel with Phases 2–3. Trainer rows are fixed by decision and ship with the schema, which unblocks the survey switch before any video is chosen. Video rows come from the completed worksheet in a separate data migration. The coverage check closes F-03's open roadmap question: is ~20 videos enough?

## Critical Implementation Details

**Hosted migration before Phase 3 reaches `main`.** Pushing to `main` deploys to production. After Phase 3 the survey page queries `public.trainers`, so the Phase 2 migration must be applied to the hosted project with the human-approved `npm run db:push` **before** Phase 3 is pushed. Otherwise the production survey loses its trainer list. The same applies to the Phase 4 data migration before anything that depends on videos ships, which in practice means S-02.

**Commit split within Phases 2 and 4.** Each phase lands as two commits: first the migration alone, then everything else (regenerated types, scripts, CI, docs). `/10x-implement` records the closing (second) SHA in Progress.

## Phase 1: Tagging guide and curation worksheet

### Overview

Write the rules every tag follows and a worksheet the user fills in with the chosen videos. Once the guide is accepted, the user can start curating while Phases 2–3 are built.

### Changes Required:

#### 1. Tagging guide

**File**: `context/foundation/video-catalogue-rubric.md`

**Intent**: A living foundation doc that defines each tag precisely, so tagging is consistent across trainers and later curators. It also states the coverage bar the check enforces.

**Contract**: Sections, in this order:

- **Trainers**: the two ids `caroline_girvan` and `codziennie_fit` with display names; `no_preference` is a survey sentinel, never a trainer row.
- **Video id**: kebab-case, prefixed by a short trainer code (for example `cg-…`, `cf-…`), unique and never reused.
- **Type**: `cardio` or `strength`, the dominant training effect of the whole video.
- **Intensity**: a talk-test rubric for the working part of the video: `light` means you can hold a conversation, `moderate` means short sentences only, `intense` means only a few words. The trainer's own level label is a hint, not the rule.
- **Duration**: whole minutes of the full video including warm-up and cool-down, rounded up. Matching semantics for S-02: a video fits `session_minutes` when its duration ≤ the answer's minutes (`60_plus` has no limit). The filter is soft, and S-02 owns the fallback.
- **High impact**: `true` if any segment requires jumping and no low-impact alternative is shown on screen; a demonstrated no-jump option keeps it `false`. This applies to both types.
- **Active / retiring**: retire with `is_active = false` by migration and never delete.
- **Coverage bar**: ≥3 active videos with `high_impact = false` in each of the 6 type × intensity slots. That implies at least 18 such videos, and about 20–24 videos in total is the target.
- **Spec mapping**: `cardio`/`strength` ↔ `C`/`S` and `light`/`moderate`/`intense` ↔ `L`/`M`/`I` in `coaching-week-spec.md`.

#### 2. Curation worksheet

**File**: `context/changes/curated-video-catalogue/catalogue-worksheet.md`

**Intent**: The single input the Phase 4 data migration is built from. The user fills one row per video.

**Contract**: A markdown table with columns `id | trainer_id | title | url | duration_minutes | type | intensity | high_impact | notes`, followed by a 6-row tally table (slot × count of non-high-impact videos × target 3) the user updates while curating. It starts with no video rows.

### Success Criteria:

#### Automated Verification:

- Both files exist and pass formatting: `npx prettier --check context/foundation/video-catalogue-rubric.md context/changes/curated-video-catalogue/catalogue-worksheet.md`

#### Manual Verification:

- The user has read the tagging guide and accepts every definition (intensity, duration, high impact, coverage bar)

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Catalogue tables

### Overview

Create the catalogue schema with the two trainer rows and access rules, then regenerate types and extend the RLS check. Two commits: the migration alone, then the rest.

### Changes Required:

#### 1. Schema migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_create_catalogue.sql`

**Intent**: Add the shared, read-only catalogue that later slices reference by foreign key, and register the existing trainer ids as real rows.

**Contract**:

- Ordered enums `public.workout_type ('cardio', 'strength')` and `public.workout_intensity ('light', 'moderate', 'intense')`, declared least to greatest, following the ordered-enum note in the survey migration. S-03/S-05 reuse them for logged sessions.
- `public.trainers`: `id text primary key` (kebab/snake id check), `display_name text not null`, `created_at timestamptz not null default now()`. It is seeded in this migration with `caroline_girvan` "Caroline Girvan" and `codziennie_fit` "CodziennieFit".
- `public.videos`: `id text primary key` (kebab-case check), `trainer_id text not null references public.trainers(id)`, `title text not null` (non-blank), `url text not null` (`^https://` check, unique), `duration_minutes smallint not null` (check 1–180), `type public.workout_type not null`, `intensity public.workout_intensity not null`, `high_impact boolean not null`, `is_active boolean not null default true`, `created_at timestamptz not null default now()`. Index on `(type, intensity) where is_active`.
- RLS enabled on both tables. Per table: a `select` policy for `authenticated` using `true`, an explicit `anon` denial policy, and no insert/update/delete policies.
- Grants per table: `revoke all ... from anon, authenticated;` then `grant select ... to authenticated;` (AGENTS.md migration rules).
- `comment on column public.profiles.preferred_trainers`: rewritten to say the values are `public.trainers.id` (or `no_preference`), validated by the survey endpoint because arrays cannot carry foreign keys.
- `comment on table` for both tables, stating that the data is curated by migration only and that rows are retired via `is_active`, never deleted.

#### 2. Generated types

**File**: `src/db/database.types.ts`

**Intent**: Regenerate so code can reference the new tables and enums.

**Contract**: Output of `npm run db:types` only; never hand-edited.

#### 3. RLS check and catalog query

**File**: `scripts/rls-check.mjs`, `scripts/rls-catalog.sql`

**Intent**: Prove the catalogue access contract the same way profile isolation is proven, and make the new tables comparable between local and hosted.

**Contract**: New `rls-check` assertions: a signed-in person reads both seeded trainers; a signed-out (anon) client reads zero rows or is denied for both tables; a signed-in person's insert, update and delete on both tables are rejected. `rls-catalog.sql` reports RLS state, policies and grants for `public.trainers` and `public.videos` alongside `public.profiles`.

### Success Criteria:

#### Automated Verification:

- Migrations apply cleanly from scratch: `npm run db:reset`
- Generated types are current: `npm run db:types && git diff --exit-code src/db/database.types.ts`
- RLS check passes, including the new catalogue assertions: `npm run rls-check`
- Type check and lint pass: `npx astro sync && npm run lint && npx astro check`
- Week check still passes: `npm run week-check`

#### Manual Verification:

- Local Supabase Studio shows `public.trainers` with exactly the two rows and an empty `public.videos`
- `scripts/rls-catalog.sql` output for the two new tables shows only a `select` grant to `authenticated` and the expected policies
- The migration commit contains only the migration file

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Survey reads trainers from the database

### Overview

Replace the hardcoded trainer constant with a catalogue service. The survey page, form and endpoint use the trainers table, and both failure paths get their confirmed messages.

### Changes Required:

#### 1. Catalogue service

**File**: `src/lib/services/catalogue.ts`

**Intent**: One place that reads the catalogue, for the survey now and for S-02 later.

**Contract**: `listTrainers(supabase)` returns `{ data: Trainer[] } | { error }`, ordered by `display_name`. `listActiveVideos(supabase)` returns active videos (unused until S-02, but it is the read contract the coverage check mirrors). Both take the non-null client; callers handle `null` as today.

#### 2. Shared types

**File**: `src/types.ts`

**Intent**: Remove the provisional trainer vocabulary and expose catalogue DTOs.

**Contract**: Delete `SURVEY_TRAINER_OPTIONS` and `SurveyTrainerId`. Add `Trainer` (`id`, `display_name`) and `CatalogueVideo` derived from `Database` row types, plus a `NO_PREFERENCE = "no_preference"` constant shared by the form and the validator.

#### 3. Survey page and form

**File**: `src/pages/survey.astro`, `src/components/survey/SurveyForm.tsx`

**Intent**: The page loads trainers server-side and passes them to the form, and the form renders them plus the existing "No preference" option.

**Contract**: `SurveyForm` gains a `trainerOptions: Trainer[]` prop. On a trainer load error the page shows (confirmed copy): **"We could not load the trainer list. You can still submit the form without choosing a trainer."**, and the form renders only "No preference". The existing "No preference" label and question text are unchanged.

#### 4. Survey validation and endpoint

**File**: `src/lib/services/survey.ts`, `src/pages/api/survey.ts`

**Intent**: Validate submitted trainer ids against the trainers table, not a constant.

**Contract**: `parseSurveySubmission(form, trainerIds: ReadonlySet<string>)`. Unknown ids are dropped and an empty selection falls back to `no_preference`, as today. The endpoint loads trainers before parsing. On a load error it redirects to `/survey?error=` with (confirmed copy): **"We could not check the trainer list, so the survey was not saved. Please try again."**

### Success Criteria:

#### Automated Verification:

- No reference to the provisional list remains: `grep -rn "SURVEY_TRAINER_OPTIONS\|SurveyTrainerId" src` returns nothing
- Type check, lint and build pass: `npx astro sync && npm run lint && npx astro check && npm run build`
- Auth smoke test passes against a running server: `BASE_URL=http://localhost:4321 npm run smoke`

#### Manual Verification:

- Signed in on `/survey`, the trainer question lists "Caroline Girvan", "CodziennieFit" and "No preference", and a previously saved selection is pre-checked
- Saving with one trainer selected stores that id in `profiles.preferred_trainers`, and saving with none stores `{no_preference}`
- With the trainers query made to fail locally (for example by revoking select temporarily), the page shows the confirmed load message and a submit redirects with the confirmed save message
- `npm run db:push` has applied the Phase 2 migration to the hosted project before this phase is pushed to `main`

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 4: Load your videos and check coverage

### Overview

Turn the completed worksheet into a data migration and add a coverage check that runs locally and in CI. Prerequisite: the worksheet is filled and its tally meets the bar.

### Changes Required:

#### 1. Data migration

**File**: `supabase/migrations/<YYYYMMDDHHmmss>_seed_catalogue_videos.sql`

**Intent**: Insert every worksheet row into `public.videos`.

**Contract**: One `insert into public.videos (...) values ...` with the worksheet's values exactly, and no other statements. Committed alone.

#### 2. Coverage check script

**File**: `scripts/catalogue-check.mjs`, `package.json`

**Intent**: Prove that the catalogue a signed-in person can read meets the rubric's coverage bar and data rules, so a gap is found here rather than inside S-02.

**Contract**: Dependency-free apart from `@supabase/supabase-js`, mirroring `rls-check.mjs` (signs up a throwaway user with the publishable key, so it also proves authenticated read). Script `"catalogue-check": "node --env-file=.env scripts/catalogue-check.mjs"`. Over active videos it asserts: for each of the 6 type × intensity slots, ≥3 videos with `high_impact = false`; every `trainer_id` is a known trainer; every trainer has ≥1 active video; URLs are unique and start with `https://`. It prints a per-slot tally (total, non-high-impact, and ≤20 / ≤30 / ≤45 minutes) as information for S-02, not as an assertion. It exits non-zero on any failure.

#### 3. CI and repository guidelines

**File**: `.github/workflows/ci.yml`, `AGENTS.md`

**Intent**: Run the check where local Supabase already exists, and document it next to the other checks.

**Contract**: In the `smoke` job, a `npm run catalogue-check` step right after `npm run rls-check`. In `AGENTS.md`, a Commands bullet and a sentence in Testing naming `@scripts/catalogue-check.mjs` as the fourth dependency-free check.

#### 4. Roadmap unknown

**File**: `context/foundation/roadmap.md`

**Intent**: Record the answer to F-03's coverage unknown.

**Contract**: The F-03 Unknowns bullet is marked answered, citing the per-slot tally from `catalogue-check`. Status fields are left to the 10x skills.

### Success Criteria:

#### Automated Verification:

- Migrations apply cleanly from scratch: `npm run db:reset`
- Coverage check passes: `npm run catalogue-check`
- RLS check still passes: `npm run rls-check`
- Lint and type check pass: `npx astro sync && npm run lint && npx astro check`
- CI's `smoke` job runs `catalogue-check` and passes on the pushed branch

#### Manual Verification:

- Every URL in the worksheet opens the intended video, and its duration and high-impact tag match the rubric
- The printed per-slot tally is reviewed, and any slot that is thin at ≤20 minutes is noted for S-02
- The data migration commit contains only the migration file
- `npm run db:push` has applied both catalogue migrations to the hosted project

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Testing Strategy

### Unit Tests:

- None. The repo has no unit-test framework yet (AGENTS.md "Testing"); verification follows the dependency-free script pattern.

### Integration Tests:

- `rls-check`: catalogue read for signed-in people, denial for anon, and write rejection for everyone.
- `catalogue-check`: coverage bar and data rules over the catalogue an authenticated client actually reads.
- `smoke`: the auth flow and survey still work end to end.

### Manual Testing Steps:

1. `npm run db:reset`, start `npm run dev`, sign up and open `/survey`. The trainers come from the database.
2. Submit with a trainer selected and check the stored value, then submit with none.
3. Make the trainers query fail locally and see both confirmed messages.
4. Open each catalogue URL and spot-check tags against the rubric.

## Performance Considerations

The survey adds one small query (2 rows). The catalogue (~20–24 rows) is small enough for S-02 to read whole per request within the 2-second NFR, and the partial index on `(type, intensity)` covers later filtered reads.

## Migration Notes

- Two forward-only migrations: schema plus trainers, then videos. Each is committed alone. Hosted application is a human-approved `npm run db:push`, and the schema migration must be pushed before Phase 3 reaches `main`.
- Existing `preferred_trainers` values stay valid because trainer ids are unchanged, so no data rewrite is needed.
- Later catalogue edits are new migrations: insert new rows, or `update ... set is_active = false` to retire one. Never delete.

## References

- Roadmap item: `context/foundation/roadmap.md` (F-03)
- Coaching week spec, slot vocabulary: `context/foundation/coaching-week-spec.md`
- Survey filter definitions: `context/foundation/survey-spec.md:45-46`, `:184-186`
- Provisional trainer list: `src/types.ts:42-49`
- Survey failure pattern: `src/pages/survey.astro:10-26`, `src/pages/api/survey.ts`
- RLS check pattern: `scripts/rls-check.mjs`, `scripts/rls-catalog.sql`
- Lessons: `context/foundation/lessons.md`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Tagging guide and curation worksheet

#### Automated

- [x] 1.1 Both files exist and pass formatting — 9f573e0

#### Manual

- [x] 1.2 The user has read the tagging guide and accepts every definition — 9f573e0

### Phase 2: Catalogue tables

#### Automated

- [x] 2.1 Migrations apply cleanly from scratch — d60fecd
- [x] 2.2 Generated types are current — d60fecd
- [x] 2.3 RLS check passes, including the new catalogue assertions — d60fecd
- [x] 2.4 Type check and lint pass — d60fecd
- [x] 2.5 Week check still passes — d60fecd

#### Manual

- [x] 2.6 Local Supabase Studio shows exactly the two trainer rows and an empty videos table — d60fecd
- [x] 2.7 rls-catalog.sql output shows only a select grant to authenticated and the expected policies — d60fecd
- [x] 2.8 The migration commit contains only the migration file — d60fecd

### Phase 3: Survey reads trainers from the database

#### Automated

- [x] 3.1 No reference to the provisional list remains — 74a3ba0
- [x] 3.2 Type check, lint and build pass — 74a3ba0
- [x] 3.3 Auth smoke test passes against a running server — 74a3ba0

#### Manual

- [x] 3.4 The survey lists trainers from the database and pre-checks a saved selection — 74a3ba0
- [x] 3.5 Saving stores the selected trainer id, or no_preference when none is selected — 74a3ba0
- [x] 3.6 A failing trainers query shows both confirmed messages — 74a3ba0
- [x] 3.7 The Phase 2 migration is applied to the hosted project before this phase is pushed — 74a3ba0

### Phase 4: Load your videos and check coverage

#### Automated

- [x] 4.1 Migrations apply cleanly from scratch — 3d94980
- [x] 4.2 Coverage check passes — 3d94980
- [x] 4.3 RLS check still passes — 3d94980
- [x] 4.4 Lint and type check pass — 3d94980
- [x] 4.5 CI's smoke job runs catalogue-check and passes — 3d94980

#### Manual

- [x] 4.6 Every URL opens the intended video with matching duration and high-impact tag — 3d94980
- [x] 4.7 The per-slot tally is reviewed and thin short-video slots are noted for S-02 — 3d94980
- [x] 4.8 The data migration commit contains only the migration file — 183c59c
- [x] 4.9 Both catalogue migrations are applied to the hosted project — 183c59c
