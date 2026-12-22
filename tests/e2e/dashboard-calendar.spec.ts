// Risks: context/foundation/test-plan.md
//   #9  a click in the week calendar logs to the wrong day, or a day can't be reached on a phone. Only a browser
//       follows the day link, opens the folded form and lays the calendar out at a phone's width.
// Yesterday is in this week, or on a Monday in the "Last week" group, so the walk works out which one from the date in
// the browser's zone, the zone the survey sends.

import { expect, signIn, test, waitUntilInteractive } from "./support/test";

const PHONE = { width: 360, height: 800 };

// As the survey sends them, from Monday, and as the calendar and the form heading show them.
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const now = new Date();
const weekdayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now).toLowerCase();

// As in main-path.spec.ts: the browser gets a zone where it is another day than in Europe/Warsaw, the app's fallback.
// A day link built in the wrong zone then points at another date.
const fallbackToday = weekdayIn("Europe/Warsaw");
const timezoneId =
  ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find((zone) => weekdayIn(zone) !== fallbackToday) ?? "Pacific/Kiritimati";
const today = weekdayIn(timezoneId);

// The person's local date (YYYY-MM-DD), and yesterday's, worked out on the calendar date alone.
const todayDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezoneId }).format(now);
const yesterdayAt = new Date(Date.parse(`${todayDate}T00:00:00Z`) - 24 * 60 * 60 * 1000);
const yesterdayDate = yesterdayAt.toISOString().slice(0, 10);
// getUTCDay counts from Sunday; WEEKDAYS from Monday.
const yesterdayIndex = (yesterdayAt.getUTCDay() + 6) % 7;
// Only on a Monday is yesterday in last week.
const lastWeek = today === "mon";
const todayIndex = WEEKDAYS.indexOf(today);

// A day link's name starts with its short weekday; last week's add ", last week" for screen readers. On a Monday this
// week's Sunday has the same short name, so a this-week name must not go on with ", last week". The browser puts a space
// before the comma, because the hidden words are a box of their own.
const dayLinkName = (label: string, inLastWeek: boolean) =>
  new RegExp(`^${label}${inLastWeek ? "\\s*, last week" : "(?!\\s*, last week)"}\\b`);
const yesterdayName = dayLinkName(LABELS[yesterdayIndex], lastWeek);
const yesterdayHeading = lastWeek ? `${NAMES[yesterdayIndex]}, last week` : NAMES[yesterdayIndex];

// Today trains, as in dashboard-phone.spec.ts (scripts/smoke.mjs, `surveyA`), with the zone the form reads from the
// browser.
const [second, third, fourth, fifth] = WEEKDAYS.filter((day) => day !== today && day !== fallbackToday);
const survey = new FormData();
for (const [field, value] of Object.entries({
  goal: "weight_loss",
  activity_last_month: "3_4",
  cardio_experience: "regular_under_6m",
  strength_experience: "regular_6m_plus",
  training_days: [today, second, third, fourth, fifth],
  intense_days: [second, fourth],
  session_minutes: "45",
  impact_allowed: "false",
  timezone: timezoneId,
})) {
  for (const item of [value].flat()) survey.append(field, item);
}

test.use({ viewport: PHONE, timezoneId });

test("on a phone, clicking yesterday in the week logs a workout for yesterday", async ({ page, account, baseURL }) => {
  await signIn(page, account);

  // The page's own request context sends the browser's cookies. Astro refuses a form from another origin.
  const saved = await page.request.post("/api/survey", {
    form: survey,
    headers: { Origin: baseURL ?? "" },
    maxRedirects: 0,
  });
  expect(saved.headers().location, "the survey must be saved").toBe("/dashboard");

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
