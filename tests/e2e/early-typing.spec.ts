// Protects the fix for text typed before a form is ready: it stayed visible, but the form reported it as missing.
// Only a browser shows this, because it happens between the server's page and React taking over.
// All auth forms share the same input, so the sign-in form stands for the others.

import { expect, test } from "./support/test";

test("an email and password typed before the sign-in form is ready are submitted", async ({ page, account }) => {
  // Hold back the scripts, as on a slow connection.
  const scripts = Promise.withResolvers<undefined>();
  await page.route("**/_astro/*.js", async (route) => {
    await scripts.promise;
    await route.continue();
  });

  // Type while React has not taken over yet.
  await page.goto("/auth/signin", { waitUntil: "commit" });
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(1);

  // The form becomes ready and accepts what was typed.
  scripts.resolve(undefined);
  await expect(page.locator("astro-island[ssr]")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("/dashboard");
});
