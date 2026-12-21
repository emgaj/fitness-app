# Review follow-ups: clickable-week-calendar

From `reviews/impl-review.md` (2026-12-21).

- **F4: a refused save loses the selected day.** `src/pages/api/own-workout.ts` redirects errors to bare `/dashboard?error=…`, so the form comes back folded on today. A later change should keep `day=<ISO>` in the error redirect, and in the success redirect too if the owner wants to stay on that day. It needs an API change, which S-09 kept out of scope.
