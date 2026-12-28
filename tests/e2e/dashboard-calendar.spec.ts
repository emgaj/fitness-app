// Risks: context/foundation/test-plan.md
//   #9  a click in the week calendar logs to the wrong day, or a day can't be reached on a phone. Only a browser
//       follows the day link, opens the folded form and lays the calendar out at a phone's width.
// Yesterday is in this week, or on a Monday in the "Last week" group: support/calendar.ts works out which one.

import {
  dayLinkName,
  LABELS,
  timezoneId,
  todayIndex,
  todayTrains,
  yesterdayDate,
  yesterdayHeading,
  yesterdayName,
} from "./support/calendar";
import { saveSurvey } from "./support/survey";
import { expect, signIn, test, waitUntilInteractive } from "./support/test";

const PHONE = { width: 360, height: 800 };

test.use({ viewport: PHONE, timezoneId });

test("on a phone, clicking yesterday in the week logs a workout for yesterday", async ({ page, account, baseURL }) => {
  await signIn(page, account);
  await saveSurvey(page, baseURL, todayTrains);

  await page.goto("/dashboard");
  await waitUntilInteractive(page);
  const main = page.getByRole("main");
  const todayLink = main.getByRole("link", { name: dayLinkName(LABELS[todayIndex], false) });
  await expect(todayLink).toHaveAttribute("aria-current", "date");

  // Choose yesterday in the week.
  const yesterday = main.getByRole("link", { name: yesterdayName });
  await expect(yesterday, "yesterday is not done yet").not.toContainText("Done");
  await yesterday.click();
  await page.waitForURL((url) => url.searchParams.get("day") === yesterdayDate && url.hash === "#log-day");
  await waitUntilInteractive(page);

  // Yesterday is the selected day, and lies inside the phone's width.
  await expect(yesterday).not.toHaveAttribute("aria-current");
  await expect(yesterday).toContainText("Selected");
  const box = await yesterday.boundingBox();
  expect(box, "yesterday's link must be laid out").not.toBeNull();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? PHONE.width) + (box?.width ?? 0)).toBeLessThanOrEqual(PHONE.width);

  // The form opened by itself, for yesterday, and the link brought its heading onto the screen.
  const heading = main.getByRole("heading", { level: 3, name: yesterdayHeading, exact: true });
  await expect(heading).toBeVisible();
  await expect(heading).toBeInViewport();

  await main.getByRole("radio", { name: "Strength", exact: true }).check();
  await main.getByRole("radio", { name: "Moderate", exact: true }).check();
  await main.getByRole("button", { name: "Save workout" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard" && !url.searchParams.has("error"));
  await waitUntilInteractive(page);

  // Yesterday shows the workout; today is still today and not done.
  await expect(yesterday).toContainText("Done");
  await expect(yesterday).not.toHaveAttribute("aria-current");
  await expect(todayLink).toHaveAttribute("aria-current", "date");
  await expect(todayLink).not.toContainText("Done");

  // The workout was stored for yesterday, not for another day: yesterday's form shows it.
  await yesterday.click();
  await page.waitForURL((url) => url.searchParams.get("day") === yesterdayDate);
  await expect(main.getByText("You logged: Strength · moderate.")).toBeVisible();
  await expect(main.getByRole("radio", { name: "Strength", exact: true })).toBeChecked();
});
