// Risk: context/foundation/test-plan.md
//   #7  a person who forgot their password cannot get back in, or the session from the link stays in the address bar.
//       Only a browser runs the script on /auth/reset-link, which takes the session from behind the # into the form.
// Example followed: tests/e2e/main-path.spec.ts

import { readResetLink } from "./support/mailbox";
import { expect, openPage, signIn, test, waitUntilInteractive } from "./support/test";

const NEW_PASSWORD = "E2e-Test-N3w-Passw0rd!";

test("a forgotten password can be replaced through the emailed link, once", async ({ page, browser, account }) => {
  // Ask for a link.
  await openPage(page, "/auth/signin");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.waitForURL("/auth/forgot-password");
  await waitUntilInteractive(page);
  await page.getByLabel("Email").fill(account.email);
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const link = await readResetLink(account.email);

  // Open it on another device. The whole address is compared, so nothing of the session may be left in it.
  const phone = await (await browser.newContext()).newPage();
  await phone.goto(link);
  await expect(phone).toHaveURL("/auth/reset-link");

  // Choose a new password for the right account.
  await phone.getByRole("button", { name: "Continue" }).click();
  await phone.waitForURL("/auth/new-password");
  await waitUntilInteractive(phone);
  await expect(phone.getByText(`For ${account.email}`)).toBeVisible();
  await phone.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await phone.getByLabel("Confirm new password").fill(NEW_PASSWORD);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByRole("heading", { name: "Password changed" })).toBeVisible();

  // The new password signs in on a third device.
  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, { email: account.email, password: NEW_PASSWORD });

  // The link works only once, and the person is told what to do.
  const later = await (await browser.newContext()).newPage();
  await later.goto(link);
  await later.waitForURL(/\/auth\/forgot-password\?error=/);
  await expect(
    later.getByText("This link is invalid, has expired or was already used. Request a new one below."),
  ).toBeVisible();
});
