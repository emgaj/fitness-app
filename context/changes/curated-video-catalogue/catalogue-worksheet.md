# Catalogue worksheet

> Input to the Phase 4 data migration (`plan.md`). One row per video, tagged by
> `context/foundation/video-catalogue-rubric.md`. Fill it in while Phases 2–3 are built.

## How to fill a row

- `id`: kebab-case with the trainer code prefix (`cg-…` or `cf-…`), never reused
- `trainer_id`: `caroline_girvan` or `codziennie_fit`
- `title`: the video's title as published
- `url`: the full `https://` link to the video
- `duration_minutes`: the full video length including warm-up and cool-down, rounded up
- `type`: `cardio` or `strength`
- `intensity`: `light`, `moderate` or `intense`, by the talk test
- `high_impact`: `true` if any jump has no low-impact alternative shown on screen, otherwise `false`
- `notes`: optional, for example "no-jump option shown" or "between moderate and intense"

## Videos

| id  | trainer_id | title | url | duration_minutes | type | intensity | high_impact | notes |
| --- | ---------- | ----- | --- | ---------------- | ---- | --------- | ----------- | ----- |

## Tally

Count only rows with `high_impact = false`. Every slot needs at least 3.

| Slot                | Non-high-impact videos | Target |
| ------------------- | ---------------------- | ------ |
| cardio · light      | 0                      | 3      |
| cardio · moderate   | 0                      | 3      |
| cardio · intense    | 0                      | 3      |
| strength · light    | 0                      | 3      |
| strength · moderate | 0                      | 3      |
| strength · intense  | 0                      | 3      |

Each trainer also needs at least one video.
