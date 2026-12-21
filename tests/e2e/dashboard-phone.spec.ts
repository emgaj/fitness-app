// Risks: context/foundation/test-plan.md
//   #8  on a phone, today's answer is pushed below other content or the page scrolls sideways. Only a browser lays out
//       the page at a phone's width.
// The risk is where things are, so this walk reads positions and widths, which test-plan.md §6.8 rule 2 otherwise
// forbids. Elements are still found by role and by the text a person reads.
// The page wrapper is `overflow-x-clip`, so the document never scrolls sideways even when content is cut off. The walk
// therefore also checks that every link, button and heading in `main` ends inside the phone's width, and that today's
// first "Start workout" link is on the first screen.

import { expect, signIn, test } from "./support/test";

const PHONE = { width: 360, height: 800 };

// As the survey sends them.
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const now = new Date();
const weekdayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now).toLowerCase();

// As in main-path.spec.ts: the browser gets a zone where it is another day than in Europe/Warsaw, the app's fallback.
const fallbackToday = weekdayIn("Europe/Warsaw");
const timezoneId =
  ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find((zone) => weekdayIn(zone) !== fallbackToday) ?? "Pacific/Kiritimati";
const today = weekdayIn(timezoneId);

// Today trains and Warsaw's day does not, so an answer for the wrong day has no videos.
const [second, third, fourth, fifth] = WEEKDAYS.filter((day) => day !== today && day !== fallbackToday);

// The survey as the form submits it (scripts/smoke.mjs, `surveyA`), with the zone the form reads from the browser.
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

test("on a phone, today's answer is the first thing on the dashboard and the page does not scroll sideways", async ({
  page,
  account,
  baseURL,
}) => {
  await signIn(page, account);

  // The page's own request context sends the browser's cookies. Astro refuses a form from another origin.
  const saved = await page.request.post("/api/survey", {
    form: survey,
    headers: { Origin: baseURL ?? "" },
    maxRedirects: 0,
  });
  expect(saved.headers().location, "the survey must be saved").toBe("/dashboard");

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
