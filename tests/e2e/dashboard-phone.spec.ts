// Risks: context/foundation/test-plan.md
//   #8  on a phone, today's answer is pushed below other content or the page scrolls sideways. Only a browser lays out
//       the page at a phone's width.
// The risk is where things are, so this walk reads positions and widths, which test-plan.md §6.8 rule 2 otherwise
// forbids. Elements are still found by role and by the text a person reads.
// The page wrapper is `overflow-x-clip`, so the document never scrolls sideways even when content is cut off. The walk
// therefore also checks that every link, button and heading in `main` ends inside the phone's width, and that today's
// first "Start workout" link is on the first screen.

import { timezoneId, todayTrains } from "./support/calendar";
import { saveSurvey } from "./support/survey";
import { expect, signIn, test } from "./support/test";

const PHONE = { width: 360, height: 800 };

test.use({ viewport: PHONE, timezoneId });

test("on a phone, today's answer is the first thing on the dashboard and the page does not scroll sideways", async ({
  page,
  account,
  baseURL,
}) => {
  await signIn(page, account);

  await saveSurvey(page, baseURL, todayTrains);
  await page.goto("/dashboard");

  // Today's real answer, not an error or an empty page.
  await expect(page.getByText("Today's pick")).toBeVisible();

  // Today comes first after the header, and on the first screen.
  const main = page.getByRole("main");
  const todayHeading = main.getByRole("heading").first();
  await expect(todayHeading).toHaveText("Today");
  const todayBox = await todayHeading.boundingBox();
  expect(todayBox, "the Today heading must be laid out").not.toBeNull();
  expect(todayBox?.y).toBeGreaterThanOrEqual(0);
  expect(todayBox?.y).toBeLessThan(PHONE.height);

  // The week follows today.
  const weekBox = await main.getByRole("heading", { name: "This week" }).boundingBox();
  expect(weekBox, "the This week heading must be laid out").not.toBeNull();
  expect(todayBox?.y).toBeLessThan(weekBox?.y ?? 0);

  // Nothing is wider than the phone.
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    screen: window.innerWidth,
  }));
  expect(widths.page).toBeLessThanOrEqual(widths.screen);

  // Nothing a person reads or presses is cut off at the right edge.
  const items = [
    ...(await main.getByRole("link").all()),
    ...(await main.getByRole("button").all()),
    ...(await main.getByRole("heading").all()),
  ];
  expect(items.length, "main must have links, buttons and headings").toBeGreaterThan(0);
  for (const item of items) {
    const box = await item.boundingBox();
    // A folded control (the closed "Log your own workout" form) has no box and is not on screen.
    if (box === null) continue;
    const name = (await item.textContent())?.trim() ?? "";
    expect(box.x + box.width, `"${name}" must end inside the screen`).toBeLessThanOrEqual(PHONE.width);
  }

  // Today's pick can be started without scrolling.
  const startBox = await main.getByRole("link", { name: "Start workout" }).first().boundingBox();
  expect(startBox, "today's Start workout link must be laid out").not.toBeNull();
  expect(startBox?.y).toBeGreaterThanOrEqual(0);
  expect((startBox?.y ?? PHONE.height) + (startBox?.height ?? 0)).toBeLessThanOrEqual(PHONE.height);
});
