import { defineConfig, devices } from "@playwright/test";
import { requireLocalSupabase } from "./tests/e2e/support/local-supabase";

// Here, so that it runs before the app is built and started.
requireLocalSupabase();

// Fixed: local Supabase sends password reset links to this address (`site_url` in supabase/config.toml).
const baseURL = "http://localhost:4321";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: true,
  // A walk that passes only on the second try is a problem to look at.
  retries: 0,
  reporter: "list",
  use: {
    baseURL,
    actionTimeout: 10_000,
    navigationTimeout: 10_000,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run build && npm run preview -- --port 4321",
    url: baseURL,
    // Never test a server that was left running: it may serve an old build or another checkout.
    reuseExistingServer: false,
    timeout: 180_000,
    // Astro moves the preview to the background when an AI agent starts it. Playwright would then report that the server
    // exited, and the server would keep the port. Setting this variable keeps it in the foreground.
    // CLOUDFLARE_ENV is emptied, because it would make the app read another file than the checked `.dev.vars`.
    env: { ASTRO_PREVIEW_BACKGROUND: "1", CLOUDFLARE_ENV: "" },
  },
});
