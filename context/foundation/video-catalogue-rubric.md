---
project: HomeFit
doc: video-catalogue-rubric
version: 1
status: ready
created: 2026-12-17
updated: 2026-12-17
roadmap_refs: [F-03, S-02]
plan: context/changes/curated-video-catalogue/plan.md
---

# Video catalogue rubric

> How every catalogue video is identified and tagged, and the coverage the catalogue must reach.
> Edit-in-place. A curator follows these rules for every new video; `npm run catalogue-check`
> enforces the coverage bar. Tags are data, not display copy: any wording shown to a person is
> proposed and confirmed in the slice that renders it (`context/foundation/lessons.md`).

## Trainers

| `trainer_id`      | Display name    |
| ----------------- | --------------- |
| `caroline_girvan` | Caroline Girvan |
| `codziennie_fit`  | CodziennieFit   |

- These ids are the values already stored in `profiles.preferred_trainers`. They never change.
- `no_preference` is a survey sentinel, never a trainer row.
- A new trainer is a new row added by migration, with a new id. Existing ids are never renamed.

## Video id

- kebab-case (`^[a-z][a-z0-9]*(-[a-z0-9]+)*$`), prefixed with the trainer code: `cg-` for Caroline
  Girvan, `cf-` for CodziennieFit. Example: `cg-full-body-dumbbell-30`.
- Unique across the catalogue and **never reused**, including after the video is retired.

## Tags

### Type — `cardio` · `strength`

The dominant training effect of the whole video. A video that mixes both is tagged by what most of
its working time is: continuous elevated heart rate is `cardio`, and sets against resistance
(bodyweight or load) are `strength`. Mobility or stretching videos are not catalogued (PRD
Non-Goals).

### Intensity — `light` · `moderate` · `intense`

Judged with the **talk test**, applied to the working part of the video (not the warm-up or
cool-down):

| Intensity  | Talk test                                         |
| ---------- | ------------------------------------------------- |
| `light`    | You can hold a conversation in full sentences     |
| `moderate` | You can speak in short sentences, not hold a chat |
| `intense`  | You can get out only a few words at a time        |

The trainer's own level label (beginner / intermediate / advanced, or similar) is a hint, not the
rule. When it disagrees with the talk test, the talk test wins. When a video sits between two
levels, tag the **higher** one, because the gates in `coaching-week-spec.md` only demote.

### Duration — `duration_minutes`

Whole minutes of the **full video, including warm-up and cool-down**, rounded **up**
(28:10 → 29). Not the trainer's advertised "20 minute workout" if the video runs longer.

Matching semantics for S-02: a video fits a person's `session_minutes` when
`duration_minutes ≤` the answer's minutes (`20`, `30`, `45`). `60_plus` has no limit. This filter
is **soft**: the catalogue is not required to fill every slot at every length, and S-02 owns the
fallback when it cannot.

### High impact — `high_impact`

`true` if **any** segment requires jumping and **no low-impact alternative is shown on screen**.
A demonstrated no-jump option (the trainer or a second person shows it) keeps it `false`. A
spoken-only "you can step instead" does **not** count. This applies to both types. People who
answered no to "Can you jump where you train?" (`impact_allowed = false`) are never proposed a
`high_impact` video.

### Active — `is_active`

`true` for every video added. When a video disappears or is replaced, it is retired with a
migration that sets `is_active = false`. Rows are **never deleted**, because later plan and
session rows reference them.

## Coverage bar

The catalogue is complete for v1 when, over **active** videos:

- each of the **6 slots** (`cardio`/`strength` × `light`/`moderate`/`intense`) has **≥ 3 videos
  with `high_impact = false`**, so at least 18 videos in total;
- every trainer has at least one active video.

The target is about 20–24 videos. Short-video coverage (≤ 20 / ≤ 30 / ≤ 45 minutes) is reported by
`catalogue-check` for S-02 but is not part of the bar.

## Spec mapping

The coaching-week spec writes slots as `[CS]-[LMI]`. The catalogue uses readable enum values:

| Catalogue  | Spec |
| ---------- | ---- |
| `cardio`   | `C`  |
| `strength` | `S`  |
| `light`    | `L`  |
| `moderate` | `M`  |
| `intense`  | `I`  |

The template places `S-I`, `C-I`, `S-M` and `C-M`. The counterbalancing map can ask for all six
slots, and the unplanned-day one-off and the rest offer use `C-L` and `C-M`. Every slot therefore
needs coverage, including the light ones.
