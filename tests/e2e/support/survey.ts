import type { Page } from "@playwright/test";
import { expect } from "./test";

export type SurveyAnswers = Record<string, string | string[]>;

// Saves the survey as the form submits it (scripts/smoke.mjs, `surveyA`), for a walk whose risk is not the form.
export async function saveSurvey(page: Page, baseURL: string | undefined, answers: SurveyAnswers): Promise<void> {
  const form = new FormData();
  for (const [field, value] of Object.entries(answers)) {
    for (const item of [value].flat()) form.append(field, item);
  }
  // The page's own request context sends the browser's cookies. Astro refuses a form from another origin.
  const saved = await page.request.post("/api/survey", {
    form,
    headers: { Origin: baseURL ?? "" },
    maxRedirects: 0,
  });
  expect(saved.headers().location, "the survey must be saved").toBe("/dashboard");
}
