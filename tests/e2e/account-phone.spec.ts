// Risks: context/foundation/test-plan.md
//   #10 on a phone, sign-in or the survey is cut off, scrolls sideways or cannot be filled in. Only a browser lays out
//       the page at a phone's width.
// The risk is where things are, so this walk reads positions and widths, as dashboard-phone.spec.ts does (test-plan.md
// §6.8 rule 2 otherwise forbids it). Elements are still found by role and by the text a person reads.
// The page wrapper is `overflow-x-clip`, so the document never scrolls sideways even when content is cut off: the
// check of every heading, control and question group against the phone's right edge is what catches it.
// The app has no dark mode. The last test opens the survey on a phone set to dark and expects the light look, because
// the shadcn parts carry `dark:` classes that must never apply (src/styles/global.css, `@custom-variant dark`).

import type { Page } from "@playwright/test";
import { expect, openPage, test } from "./support/test";

const PHONE = { width: 360, height: 800 };

const TRAINING_DAYS = "Which three to five days do you plan to train?";
const INTENSE_DAYS = "Which of your training days do you have the most in you?";
const SINGLE_ANSWERS = [
  ["What are you training for?", "Weight loss"],
  ["Over the last month, how many days a week did you actually train?", "1–2 days a week"],
  ["How much cardio have you been doing?", "Occasional"],
  ["How much strength training have you been doing?", "None"],
  ["How long is a realistic session for you?", "30 minutes"],
  ["Can you jump where you train?", "Yes"],
] as const;

test.use({ viewport: PHONE });

// The heading is on the first screen, and nothing a person reads, fills in or presses ends past the phone's width.
async function expectFitsPhone(page: Page, heading: string) {
  const main = page.getByRole("main");
  const header = page.getByRole("banner");
  const title = main.getByRole("heading", { level: 1, name: heading });
  const titleBox = await title.boundingBox();
  expect(titleBox, `the "${heading}" heading must be laid out`).not.toBeNull();
  expect(titleBox?.y).toBeGreaterThanOrEqual(0);
  expect((titleBox?.y ?? PHONE.height) + (titleBox?.height ?? 0)).toBeLessThanOrEqual(PHONE.height);

  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.screen);

  const items = [
    ...(await header.getByRole("link").all()),
    ...(await header.getByRole("button").all()),
    ...(await main.getByRole("heading").all()),
    ...(await main.getByRole("link").all()),
    ...(await main.getByRole("button").all()),
    ...(await main.getByRole("textbox").all()),
    ...(await main.getByRole("radio").all()),
    ...(await main.getByRole("checkbox").all()),
    // Each question with its choices. The choices' circles sit at the left, so a row cut off on the right shows here.
    ...(await main.getByRole("group").all()),
  ];
  expect(items.length, "main must have headings and controls").toBeGreaterThan(0);
  for (const item of items) {
    const box = await item.boundingBox();
    if (box === null) continue;
    const name = (await item.getAttribute("aria-label")) ?? (await item.textContent())?.trim() ?? "";
    expect(box.x + box.width, `"${name}" must end inside the screen`).toBeLessThanOrEqual(PHONE.width);
  }
}

test("on a phone, sign-in and the survey fit the screen and the survey saves as ticked", async ({ page, account }) => {
  await openPage(page, "/auth/signin");
  await expectFitsPhone(page, "Sign in");

  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("/dashboard");

  await openPage(page, "/survey");
  await expectFitsPhone(page, "Tell HomeFit how you train");

  const group = (question: string) => page.getByRole("group", { name: question });
  for (const [question, answer] of SINGLE_ANSWERS)
    await group(question).getByRole("radio", { name: answer, exact: true }).click();
  for (const day of ["Mon", "Tue", "Wed", "Thu"])
    await group(TRAINING_DAYS).getByRole("checkbox", { name: day, exact: true }).click();
  for (const day of ["Tue", "Thu"]) await group(INTENSE_DAYS).getByRole("checkbox", { name: day, exact: true }).click();

  // Three training days have one intense day. Going down to three keeps both choices, and the person drops one.
  await group(TRAINING_DAYS).getByRole("checkbox", { name: "Mon", exact: true }).click();
  await expect(group(INTENSE_DAYS).getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(group(INTENSE_DAYS)).toContainText("2 chosen, but a three-day week has one. Uncheck one.");
  await page.getByRole("button", { name: "Save survey" }).click();
  await expect(group(INTENSE_DAYS).getByRole("alert")).toHaveText("Choose exactly one intense day.");
  await group(INTENSE_DAYS).getByRole("checkbox", { name: "Thu", exact: true }).click();

  // With every answer given, the page still fits. Ticking scrolled the page, so go back to its top first.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await expectFitsPhone(page, "Tell HomeFit how you train");

  await page.getByRole("button", { name: "Save survey" }).click();
  await page.waitForURL("/dashboard");

  await openPage(page, "/survey");
  for (const [question, answer] of SINGLE_ANSWERS)
    await expect(group(question).getByRole("radio", { name: answer, exact: true })).toBeChecked();
  await expect(group(TRAINING_DAYS).getByRole("checkbox", { checked: true })).toHaveCount(3);
  await expect(group(INTENSE_DAYS).getByRole("checkbox", { checked: true })).toHaveCount(1);
  for (const day of ["Tue", "Wed", "Thu"])
    await expect(group(TRAINING_DAYS).getByRole("checkbox", { name: day, exact: true })).toBeChecked();
  await expect(group(INTENSE_DAYS).getByRole("checkbox", { name: "Tue", exact: true })).toBeChecked();
});

test.describe("on a phone set to dark", () => {
  test.use({ colorScheme: "dark" });

  // Reading colours is the point of this check, as positions are for the walk above.
  test("the survey keeps its light look", async ({ page, account }) => {
    await openPage(page, "/auth/signin");
    await page.getByLabel("Email").fill(account.email);
    await page.getByLabel("Password", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("/dashboard");

    await openPage(page, "/survey");
    const white = "rgb(255, 255, 255)";
    const goal = page.getByRole("group", { name: "What are you training for?" });
    await expect(goal.getByRole("radio", { name: "Weight loss", exact: true })).toHaveCSS("background-color", white);
    await expect(
      page.getByRole("group", { name: TRAINING_DAYS }).getByRole("checkbox", { name: "Mon", exact: true }),
    ).toHaveCSS("background-color", white);
    await expect(page.getByRole("banner").getByRole("button", { name: "Sign out" })).toHaveCSS(
      "border-top-color",
      "rgb(42, 53, 102)",
    );
  });
});
