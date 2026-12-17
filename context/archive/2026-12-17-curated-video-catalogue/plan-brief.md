# Curated Video Catalogue — Plan Brief

> Full plan: `context/changes/curated-video-catalogue/plan.md`

## What & Why

F-03 builds a hand-curated catalogue of about 20 workout videos from two trainers, tagged so the app can match them to a day's slot. S-02 `todays-pick` (the north star) cannot propose anything until this material exists. The catalogue also replaces the survey's provisional, hardcoded trainer list.

## Starting Point

There is no catalogue. Trainers exist only as `SURVEY_TRAINER_OPTIONS` in `src/types.ts`, and saved survey answers store those ids in `profiles.preferred_trainers` (`text[]`). The coaching-week spec fixes the slot vocabulary (cardio/strength × light/moderate/intense), and the survey spec defines two filters the catalogue must support: session length and high impact.

## Desired End State

`public.trainers` (2 rows) and `public.videos` (≥18 active rows) exist locally and on the hosted project. Signed-in people can read them and no API role can write them. The survey lists trainers from the database. `npm run catalogue-check` passes in CI, proving every slot has at least 3 videos a no-jumping person can do. A tagging guide makes future curation consistent.

## Key Decisions Made

| Decision            | Choice                                                                   | Why (1 sentence)                                                                                                                                                                                                  |
| ------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storage             | Supabase tables, rows inserted by migration                              | Later plan and session rows get real foreign keys; fulfils the promised trainer table                                                                                                                             |
| Curation            | User picks and tags videos; agent writes the guide and worksheet         | The PRD makes the builder the curator, and only a human can watch the videos. **Changed 2026-12-17:** the agent proposed videos from the trainers' channels and the user approved each one; see `change.md` notes |
| Tags                | type, intensity, trainer + `duration_minutes` + `high_impact`            | Without them the `session_minutes` and `impact_allowed` survey answers do nothing                                                                                                                                 |
| Trainers            | Keep `caroline_girvan` and `codziennie_fit`, ids unchanged               | No reconciliation of saved answers needed                                                                                                                                                                         |
| Coverage bar        | ≥3 active non-high-impact videos in each of 6 slots; session length soft | No-jump people always get a full day; reachable at ~20–24 videos; S-02 owns length fallback                                                                                                                       |
| Intensity           | Talk-test rubric; trainer's own label is only a hint                     | One consistent scale across trainers                                                                                                                                                                              |
| High impact         | `true` if any jump has no low-impact alternative shown on screen         | Honours "Can you jump?" literally while keeping videos with modifications                                                                                                                                         |
| Survey trainer list | Read from `public.trainers`; constant removed                            | One source of truth                                                                                                                                                                                               |
| Retiring            | `is_active` flag, never delete                                           | Future plan/session references stay valid                                                                                                                                                                         |
| New copy            | Two confirmed messages for trainer load and check failures               | lessons.md: no unconfirmed user-facing copy                                                                                                                                                                       |

## Scope

**In scope:**

- Tagging guide (`context/foundation/video-catalogue-rubric.md`) and curation worksheet
- Schema migration (enums, trainers + 2 rows, videos, RLS, grants), regenerated types, rls-check assertions
- Survey switch to the database trainer list
- Data migration from the worksheet, `npm run catalogue-check`, CI step, AGENTS.md note

**Out of scope:**

- Proposal/selection logic, trainer tie-break, session-length fallback (S-02)
- Equipment tag, admin UI, third trainer, thumbnails/embeds, link-rot monitoring, hard deletes

## Architecture / Approach

Two shared, read-only tables sit beside `profiles`: `trainers` and `videos`, keyed by stable text ids so local and hosted match. Trainers ship with the schema, which unblocks the survey switch. Videos ship later from the user's worksheet. `src/lib/services/catalogue.ts` is the single reader, used by the survey now and by S-02 next. `catalogue-check` reads as a real signed-in person, so it proves both access and coverage.

## Phases at a Glance

| Phase                                   | What it delivers                                         | Key risk                                                   |
| --------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------- |
| 1. Tagging guide and curation worksheet | Tag rules, coverage bar, empty worksheet                 | Ambiguous rules give inconsistent tags                     |
| 2. Catalogue tables                     | Migration, types, rls-check assertions                   | Grants left additive (must revoke before grant)            |
| 3. Survey reads trainers from the DB    | Catalogue service, survey switch, two confirmed messages | Production survey breaks if pushed before hosted `db:push` |
| 4. Load your videos and check coverage  | Data migration, `catalogue-check` in CI                  | Curation falls short of 3 non-high-impact videos in a slot |

**Prerequisites:** The Phase 4 worksheet is filled by the user and its tally meets the bar. A human runs `npm run db:push` before Phase 3 reaches `main`.
**Estimated effort:** ~3 implementation sessions plus the user's curation time (the long pole), which overlaps with Phases 2–3.

## Open Risks & Assumptions

- Intense, non-high-impact cardio is the hardest slot to fill from two trainers. If curation cannot reach 3, the bar or the trainer set must be revisited before Phase 4.
- Short-video coverage (≤20 minutes) is not asserted. The check prints it so S-02 plans its fallback knowingly.
- Videos may disappear from YouTube later. There is no automated detection, so they are retired by hand.

## Success Criteria (Summary)

- A signed-in person sees the real trainer list on the survey, and their saved choices still work.
- Every slot the coaching week can ask for has at least 3 videos a no-jumping person can do, proven in CI.
- S-02 can start planning against a real, readable catalogue.
