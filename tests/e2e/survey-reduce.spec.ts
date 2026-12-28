// Risks: context/foundation/test-plan.md
//   #3  a survey save loses or alters answers, and
//   #4  the week no longer fits after the number of training days changes: here, because the form keeps an intense day
//       that the person no longer trains on. Only a browser runs the form that starts from the saved answers.
// main-path.spec.ts and account-phone.spec.ts change a form that was never saved. Here the answers are saved first.
// How many intense days a week has: context/foundation/survey-spec.md.

import type { Page } from "@playwright/test";
import { saveSurvey } from "./support/survey";
import { expect, openPage, signIn, test } from "./support/test";

const TRAINING_DAYS = "Which three to five days do you plan to train?";
const INTENSE_DAYS = "Which of your training days do you have the most in you?";
const TRAINERS = "Any trainers you prefer?";

// Saved before the form is opened, and never touched in it. The second list is how the form shows them,
// without the goal: it has only one allowed answer, so the form shows that one even if the saved goal is lost.
const UNTOUCHED = {
  goal: "weight_loss",
  activity_last_month: "3_4",
  cardio_experience: "regular_under_6m",
  strength_experience: "occasional",
  session_minutes: "45",
  impact_allowed: "false",
};
const UNTOUCHED_SHOWN = [
  ["Over the last month, how many days a week did you actually train?", "3–4 days a week"],
  ["How much cardio have you been doing?", "Regular, less than 6 months"],
  ["How much strength training have you been doing?", "Occasional"],
  ["How long is a realistic session for you?", "45 minutes"],
  ["Can you jump where you train?", "No"],
] as const;

const group = (page: Page, question: string) => page.getByRole("group", { name: question });
const checkbox = (page: Page, question: string, answer: string) =>
  group(page, question).getByRole("checkbox", { name: answer, exact: true });

async function expectTicked(page: Page, question: string, answers: string[]) {
  await expect(group(page, question).getByRole("checkbox", { checked: true })).toHaveCount(answers.length);
  for (const answer of answers) await expect(checkbox(page, question, answer)).toBeChecked();
}

async function saveAndReopen(page: Page) {
  await page.getByRole("button", { name: "Save survey" }).click();
  await page.waitForURL("/dashboard");
  await openPage(page, "/survey");
  for (const [question, answer] of UNTOUCHED_SHOWN)
    await expect(group(page, question).getByRole("radio", { name: answer, exact: true })).toBeChecked();
}

test("a saved five-day survey is reduced to four and then three days", async ({ page, account, baseURL }) => {
  await signIn(page, account);
  await saveSurvey(page, baseURL, {
    ...UNTOUCHED,
    training_days: ["mon", "tue", "wed", "thu", "fri"],
    intense_days: ["mon", "wed"],
    timezone: "Europe/Warsaw",
  });

  await openPage(page, "/survey");
  await expectTicked(page, TRAINING_DAYS, ["Mon", "Tue", "Wed", "Thu", "Fri"]);
  await expectTicked(page, INTENSE_DAYS, ["Mon", "Wed"]);

  // Stop training on an intense day. It no longer counts as one, so another must be chosen.
  await checkbox(page, TRAINING_DAYS, "Wed").click();
  await expect(checkbox(page, INTENSE_DAYS, "Wed")).toHaveCount(0);
  await expect(group(page, INTENSE_DAYS)).toContainText("1 of 2 chosen.");
  await page.getByRole("button", { name: "Save survey" }).click();
  await expect(group(page, INTENSE_DAYS).getByRole("alert")).toHaveText("Choose exactly two intense days.");
  await checkbox(page, INTENSE_DAYS, "Fri").click();
  // One other answer changes too. It must survive the next change of days.
  await checkbox(page, TRAINERS, "CodziennieFit").click();
  await saveAndReopen(page);
  await expectTicked(page, TRAINING_DAYS, ["Mon", "Tue", "Thu", "Fri"]);
  await expectTicked(page, INTENSE_DAYS, ["Mon", "Fri"]);
  await expectTicked(page, TRAINERS, ["CodziennieFit"]);

  // Three training days have one intense day. The person decides which of the two saved ones to give up.
  await checkbox(page, TRAINING_DAYS, "Tue").click();
  await expectTicked(page, INTENSE_DAYS, ["Mon", "Fri"]);
  await page.getByRole("button", { name: "Save survey" }).click();
  await expect(group(page, INTENSE_DAYS).getByRole("alert")).toHaveText("Choose exactly one intense day.");
  await checkbox(page, INTENSE_DAYS, "Mon").click();
  await saveAndReopen(page);
  await expectTicked(page, TRAINING_DAYS, ["Mon", "Thu", "Fri"]);
  await expectTicked(page, INTENSE_DAYS, ["Fri"]);
  await expectTicked(page, TRAINERS, ["CodziennieFit"]);
});
