import { randomUUID } from "node:crypto";
import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";

export { expect };

export interface Account {
  email: string;
  password: string;
}

// `account` is a new person for each test, because the survey is one row per account. The browser stays signed out.
// Accounts are not removed: the publishable key cannot delete them. `npm run db:reset` clears local ones.
export const test = base.extend<{ account: Account; newDevice: () => Promise<Page> }>({
  // Not named `use`, as in Playwright's examples: ESLint would take it for React's `use` hook.
  account: async ({ playwright, baseURL }, provide) => {
    const account = { email: `e2e-${randomUUID()}@example.com`, password: "E2e-Test-Passw0rd!" };
    // Astro refuses a form from another origin, and only a browser sends this header by itself.
    const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL ?? "" } });
    const response = await request.post("/api/auth/signup", { form: { ...account }, maxRedirects: 0 });
    expect(response.headers().location, "sign-up must succeed").toBe("/auth/confirm-email");
    await request.dispose();

    await provide(account);
  },

  // Opens a page as on another device, signed out.
  newDevice: async ({ browser }, provide) => {
    const devices: BrowserContext[] = [];
    await provide(async () => {
      const device = await browser.newContext();
      devices.push(device);
      return device.newPage();
    });
    await Promise.all(devices.map((device) => device.close()));
  },
});

// The survey loses ticks made before React takes it over. Astro removes the `ssr` attribute at that moment.
export async function waitUntilInteractive(page: Page): Promise<void> {
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
}

export async function openPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitUntilInteractive(page);
}

export async function signIn(page: Page, { email, password }: Account): Promise<void> {
  await openPage(page, "/auth/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("/dashboard");
}
