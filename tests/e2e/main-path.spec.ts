// Risks: context/foundation/test-plan.md
//   #3  a survey save loses or alters answers. Only a browser runs the form that turns ticks into a submission.
//   #4  today's picks are wrong, here because "today" comes from the wrong time zone. Only a browser sends its own zone.
// This is the example to copy for a new walk (test-plan.md §6.8).

import type { Page } from "@playwright/test";
import { expect, openPage, signIn, test, waitUntilInteractive } from "./support/test";

// As the form shows them.
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const now = new Date();
const weekdayIn = (timeZone: string) => new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);

// The app uses Europe/Warsaw when it does not know the person's zone. The browser gets a zone where it is another day:
// one of these two always is. If the zone is lost on the way, the app answers for the wrong day.
const fallbackToday = weekdayIn("Europe/Warsaw");
const timezoneId =
  ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find((zone) => weekdayIn(zone) !== fallbackToday) ?? "Pacific/Kiritimati";
const today = weekdayIn(timezoneId);

// Warsaw's day is never a training day, so an answer for Warsaw's day would be a rest day without videos.
const [swappedOut, second, third, fourth, swappedIn] = WEEKDAYS.filter((day) => day !== today && day !== fallbackToday);

const TRAINING_DAYS = "Which three to five days do you plan to train?";
const INTENSE_DAYS = "Which of your training days do you have the most in you?";
const TRAINERS = "Any trainers you prefer?";

// None of these is selected when the form opens for the first time.
const SINGLE_ANSWERS = [
  ["Over the last month, how many days a week did you actually train?", "3–4 days a week"],
  ["How much cardio have you been doing?", "Regular, less than 6 months"],
  ["How much strength training have you been doing?", "Occasional"],
  ["How long is a realistic session for you?", "45 minutes"],
  ["Can you jump where you train?", "No"],
] as const;

const radio = (page: Page, question: string, answer: string) =>
  page.getByRole("group", { name: question }).getByRole("radio", { name: answer, exact: true });
const checkbox = (page: Page, question: string, answer: string) =>
  page.getByRole("group", { name: question }).getByRole("checkbox", { name: answer, exact: true });

async function expectTicked(page: Page, question: string, answers: string[]) {
  const ticked = page.getByRole("group", { name: question }).getByRole("checkbox", { checked: true });
  await expect(ticked).toHaveCount(answers.length);
  for (const answer of answers) await expect(checkbox(page, question, answer)).toBeChecked();
}

// The title of each video, today's pick first.
async function videoTitles(page: Page) {
  await expect(page.getByText("Today's pick")).toBeVisible();
  const videos = page.getByRole("article");
  await expect(videos).toHaveCount(3);
  return videos.getByRole("heading").allTextContents();
}

test.use({ timezoneId });

test("the survey is saved as ticked and gives the person's own today three videos", async ({ page, account }) => {
  // Sign in. A new person is asked to fill in the survey.
  await signIn(page, account);
  await page.getByRole("link", { name: "Fill in your training survey" }).click();
  await page.waitForURL("/survey");
  await waitUntilInteractive(page);

  for (const [question, answer] of SINGLE_ANSWERS) await radio(page, question, answer).click();
  await checkbox(page, TRAINERS, "CodziennieFit").click();

  // The intense days open at three training days, with room for one. A fourth training day makes room for a second.
  for (const day of [today, swappedOut]) await checkbox(page, TRAINING_DAYS, day).click();
  await expect(checkbox(page, INTENSE_DAYS, swappedOut)).toBeDisabled();
  await checkbox(page, TRAINING_DAYS, second).click();
  await checkbox(page, INTENSE_DAYS, swappedOut).click();
  await expect(checkbox(page, INTENSE_DAYS, today)).toBeDisabled();
  await checkbox(page, TRAINING_DAYS, third).click();
  await checkbox(page, INTENSE_DAYS, today).click();

  // Choose five training days; a sixth cannot be added.
  await checkbox(page, TRAINING_DAYS, fourth).click();
  await expect(checkbox(page, TRAINING_DAYS, swappedIn)).toBeDisabled();

  // Stop training on one of the two intense days. Its intense choice must go as well.
  await expectTicked(page, INTENSE_DAYS, [today, swappedOut]);
  await checkbox(page, TRAINING_DAYS, swappedOut).click();
  await expectTicked(page, INTENSE_DAYS, [today]);

  // Choose another day instead, and make it intense.
  await checkbox(page, TRAINING_DAYS, swappedIn).click();
  await checkbox(page, INTENSE_DAYS, swappedIn).click();

  // Save. The dashboard has a session for the day it is where the person lives.
  await page.getByRole("button", { name: "Save survey" }).click();
  await page.waitForURL("/dashboard");
  const firstTitles = await videoTitles(page);

  // The same videos are there after a reload.
  await page.reload();
  expect(await videoTitles(page)).toEqual(firstTitles);

  // Every answer is stored as it was ticked.
  await openPage(page, "/survey");
  for (const [question, answer] of SINGLE_ANSWERS) await expect(radio(page, question, answer)).toBeChecked();
  await expectTicked(page, TRAINERS, ["CodziennieFit"]);
  await expectTicked(page, TRAINING_DAYS, [today, second, third, fourth, swappedIn]);
  await expectTicked(page, INTENSE_DAYS, [today, swappedIn]);
});
