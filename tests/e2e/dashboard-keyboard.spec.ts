// Risks: context/foundation/test-plan.md
//   #9  a day of the calendar can't be reached by keyboard. Only a browser has a tab order, follows a focused link and
//       moves the focus to the opened form.
// After the setup, the walk uses only `page.keyboard`. `click`, `check`, `fill`, `focus` and `locator.press` put the focus
// on the element themselves, so they would pass for an element that Tab never reaches.

import type { Locator, Page } from "@playwright/test";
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
import { expect, openPage, signIn, test, waitUntilInteractive } from "./support/test";

// More than the links and buttons of the whole dashboard. What comes before the calendar depends on the day.
const MOST_TABS = 40;

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < MOST_TABS; presses++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  await expect(target, `Tab must reach it within ${MOST_TABS} presses`).toBeFocused();
}

async function pressAndExpectFocus(page: Page, key: string, target: Locator) {
  await page.keyboard.press(key);
  await expect(target).toBeFocused();
}

test.use({ timezoneId });

test("with the keyboard alone, every calendar day is reached and yesterday's workout is logged", async ({
  page,
  account,
  baseURL,
}) => {
  await signIn(page, account);
  await saveSurvey(page, baseURL, todayTrains);

  // Tab goes through every shown day, oldest first. The two days before today are shown also when they are in last week.
  await openPage(page, "/dashboard");
  const main = page.getByRole("main");
  const dayLink = (name: RegExp) => main.getByRole("link", { name });
  const [firstDay, ...otherDays] = [
    ...["Sat", "Sun"].slice(Math.min(todayIndex, 2)).map((label) => dayLinkName(label, true)),
    ...LABELS.map((label) => dayLinkName(label, false)),
  ];
  await tabTo(page, dayLink(firstDay));
  for (const day of otherDays) await pressAndExpectFocus(page, "Tab", dayLink(day));

  // Open yesterday. The focus moves to the form's heading, so the next Tab is in the form.
  await openPage(page, "/dashboard");
  const yesterday = dayLink(yesterdayName);
  await expect(yesterday, "yesterday is not done yet").not.toContainText("Done");
  const openYesterday = async () => {
    await tabTo(page, yesterday);
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.searchParams.get("day") === yesterdayDate && url.hash === "#log-day");
    await waitUntilInteractive(page);
    await expect(main.getByRole("heading", { level: 3, name: yesterdayHeading, exact: true })).toBeFocused();
  };
  await openYesterday();

  // Tab enters each group of choices, and the arrow keys choose in it.
  const choice = (name: string) => main.getByRole("radio", { name, exact: true });
  await pressAndExpectFocus(page, "Tab", choice("Cardio"));
  await pressAndExpectFocus(page, "ArrowDown", choice("Strength"));
  await pressAndExpectFocus(page, "Tab", choice("Light"));
  await pressAndExpectFocus(page, "ArrowDown", choice("Moderate"));
  await pressAndExpectFocus(page, "Tab", main.getByRole("button", { name: "Save workout" }));
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => url.pathname === "/dashboard" && url.search === "");
  await waitUntilInteractive(page);

  // The workout is stored for yesterday, not for today: yesterday's form shows it.
  await expect(yesterday).toContainText("Done");
  await expect(dayLink(dayLinkName(LABELS[todayIndex], false))).not.toContainText("Done");
  await openYesterday();
  await expect(main.getByText("You logged: Strength · moderate.")).toBeVisible();
});
