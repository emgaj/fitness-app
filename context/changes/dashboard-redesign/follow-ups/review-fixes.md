# Review fixes for dashboard-redesign (from reviews/impl-review.md)

These are queued for a follow-up change. They were not fixed before the archive. All of them are safe to do after release: none changes what the app proposes.

1. **F1 (warning):** the phone walk's sideways-scroll check cannot fail inside `overflow-x-clip`. Make it check the right edge of items in `main`, and that today's first "Start workout" is on the first screen. Then break it on purpose.
2. **F2 (warning):** the dashboard has no h1. Make "Today" the h1 and change smoke's `Today</h2>` pattern in the same commit.
3. **F3:** move `focusRing` and the button class strings into one shared module.
4. **F4:** measure the contrast of a checked radio on pink, or mark the checked state with the border only.
5. **F5:** make smoke require `rel="noopener` on video links.
6. **F6:** S-10's plan names each page's h1 when it removes or replaces a heading.
