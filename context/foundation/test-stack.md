# Test stack

## E2E

<!-- Written by /10x-e2e-setup. Re-run it to change this section; other skills only read it. -->

- runner: Playwright Test, @playwright/test 1.66.1
- config: playwright.config.ts
- single-spec command: npm run e2e -- tests/e2e/<name>.spec.ts
- full-suite command: npm run e2e
- base URL: http://localhost:4321
- port: 4321 (fixed: local Supabase sends password reset links to this address, so E2E_PORT is not supported; if the port is taken, stop that server)
- web server command: npm run build && npm run preview -- --port 4321, with ASTRO_PREVIEW_BACKGROUND=1; a running server is never reused
- auth setup project: none. Each test gets a new account from the `account` fixture in tests/e2e/support/test.ts
- storageState: none
- seed: tests/e2e/main-path.spec.ts — protects #3 (a survey save loses or alters answers) and #4 (today's picks are wrong)
- browser CLI: npx -y @playwright/cli -s=homefit, --help only
- updated: 2026-12-20
