import { describe, expect, it } from "vitest";
import { weekTemplate } from "@/lib/services/coaching-week";
import { parseSurveySubmission, saveSurveyAnswers } from "@/lib/services/survey";
import { createFakeSupabase, singleRow } from "@/lib/services/testing/fake-supabase";
import type { SurveySubmission } from "@/types";

// The server's rules, checked against context/foundation/survey-spec.md (Tier 1 and Tier 2). Allowed values are
// written out from the spec, not imported from src/types.ts, so a change to the vocabulary fails here.

const TRAINER_IDS = new Set(["caroline_girvan", "codziennie_fit"]);
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

type Fields = Record<string, readonly string[]>;

const VALID: Fields = {
  goal: ["weight_loss"],
  activity_last_month: ["1_2"],
  cardio_experience: ["occasional"],
  strength_experience: ["none"],
  training_days: ["mon", "tue", "thu", "fri", "sun"],
  intense_days: ["tue", "fri"],
  session_minutes: ["30"],
  impact_allowed: ["true"],
  preferred_trainers: ["caroline_girvan"],
  timezone: ["Asia/Tokyo"],
};

// One valid submission with some fields replaced. An empty list leaves the field out.
function parse(changes: Fields = {}) {
  const form = new FormData();
  for (const [field, values] of Object.entries({ ...VALID, ...changes })) {
    for (const value of values) form.append(field, value);
  }
  return parseSurveySubmission(form, TRAINER_IDS);
}

function accepted(changes: Fields = {}): SurveySubmission {
  const result = parse(changes);
  if (!result.success) throw new Error(`refused: ${JSON.stringify(result.errors)}`);
  return result.answers;
}

function refusedFields(changes: Fields): string[] {
  const result = parse(changes);
  return result.success ? [] : Object.keys(result.errors);
}

describe("a valid submission", () => {
  it("returns every answer unchanged", () => {
    expect(accepted()).toEqual({
      goal: "weight_loss",
      activity_last_month: "1_2",
      cardio_experience: "occasional",
      strength_experience: "none",
      training_days: ["mon", "tue", "thu", "fri", "sun"],
      intense_days: ["tue", "fri"],
      session_minutes: "30",
      impact_allowed: true,
      preferred_trainers: ["caroline_girvan"],
      timezone: "Asia/Tokyo",
    });
  });

  it.each([
    ["activity_last_month", ["0", "under_1", "1_2", "3_4", "5_plus"]],
    ["cardio_experience", ["none", "occasional", "regular_under_6m", "regular_6m_plus"]],
    ["strength_experience", ["none", "occasional", "regular_under_6m", "regular_6m_plus"]],
    ["session_minutes", ["20", "30", "45", "60_plus"]],
  ] as const)("accepts every allowed value of %s", (field, values) => {
    expect(values.map((value) => accepted({ [field]: [value] })[field])).toEqual(values);
  });

  it("keeps a 'no' to jumping as false", () => {
    expect(accepted({ impact_allowed: ["false"] }).impact_allowed).toBe(false);
  });

  it("returns days in week order, whatever order they were sent in", () => {
    const answers = accepted({ training_days: ["sun", "thu", "mon", "fri", "tue"], intense_days: ["fri", "tue"] });
    expect(answers.training_days).toEqual(["mon", "tue", "thu", "fri", "sun"]);
    expect(answers.intense_days).toEqual(["tue", "fri"]);
  });
});

describe("a required answer", () => {
  it.each([
    "goal",
    "activity_last_month",
    "cardio_experience",
    "strength_experience",
    "session_minutes",
    "impact_allowed",
    "intense_days",
  ])("%s is refused when missing, empty or unknown", (field) => {
    expect(refusedFields({ [field]: [] })).toEqual([field]);
    expect(refusedFields({ [field]: [""] })).toEqual([field]);
    expect(refusedFields({ [field]: ["something else"] })).toEqual([field]);
  });

  it.each(["healthy_lifestyle", "strength"])("the goal %s is refused in this version", (goal) => {
    expect(refusedFields({ goal: [goal] })).toEqual(["goal"]);
  });

  it.each(["yes", "1", "TRUE"])("impact_allowed=%s is refused, not read as a yes or a no", (value) => {
    expect(refusedFields({ impact_allowed: [value] })).toEqual(["impact_allowed"]);
  });

  it("reports every wrong answer, not only the first", () => {
    expect(refusedFields({ goal: [], session_minutes: ["90"] }).sort()).toEqual(["goal", "session_minutes"]);
  });
});

describe("training days", () => {
  it.each<[string, string[]]>([
    ["missing", []],
    ["two days", ["tue", "fri"]],
    ["six days", ["mon", "tue", "wed", "thu", "fri", "sun"]],
    ["four different days plus a repeated one", ["mon", "tue", "thu", "fri", "fri"]],
    ["three different days plus a repeated one", ["tue", "thu", "fri", "fri"]],
    ["two different days plus a repeated one", ["tue", "fri", "fri"]],
    ["two different days plus an unknown one", ["tue", "fri", "someday"]],
    ["five different days plus a repeated one", ["mon", "tue", "thu", "fri", "sun", "sun"]],
    ["four different days plus an unknown one", ["mon", "tue", "thu", "fri", "someday"]],
    ["five different days plus an unknown one", ["mon", "tue", "thu", "fri", "sun", "someday"]],
    ["one joined value", ["mon,tue,thu,fri,sun"]],
  ])("%s: refused", (_, training_days) => {
    // The right number of intense days is unknown until the training days are right, so there is one error.
    expect(refusedFields({ training_days })).toEqual(["training_days"]);
  });

  it("four days: accepted and stored", async () => {
    const training_days = ["mon", "tue", "thu", "fri"];
    expect(accepted({ training_days }).training_days).toEqual(training_days);
    expect((await storedBy({ training_days })).training_days).toEqual(training_days);
  });

  it("three days with one intense day: accepted and stored", async () => {
    const changes = { training_days: ["mon", "tue", "thu"], intense_days: ["tue"] };
    expect(accepted(changes)).toMatchObject(changes);
    expect(await storedBy(changes)).toMatchObject(changes);
  });

  it("names the allowed numbers when it refuses the days", () => {
    const result = parse({ training_days: ["tue", "fri"] });
    expect(result).toEqual({
      success: false,
      errors: { training_days: "Choose three to five different training days." },
    });
  });
});

describe("intense days", () => {
  it.each<[string, string[]]>([
    ["one day", ["tue"]],
    ["three days", ["tue", "thu", "fri"]],
    ["a repeated day", ["tue", "tue"]],
    ["a day outside the five training days", ["tue", "wed"]],
    ["both days outside the five training days", ["wed", "sat"]],
  ])("%s: refused", (_, intense_days) => {
    expect(refusedFields({ intense_days })).toEqual(["intense_days"]);
  });

  it("a day outside four training days: refused", () => {
    const result = parse({ training_days: ["mon", "tue", "thu", "fri"], intense_days: ["tue", "sun"] });
    expect(result).toEqual({
      success: false,
      errors: { intense_days: "Intense days must be two of your training days." },
    });
  });
});

describe("the intense day of three training days", () => {
  const COUNT = "Choose exactly one intense day.";
  it.each<[string, string[], string]>([
    ["none", [], COUNT],
    ["two", ["tue", "thu"], COUNT],
    ["the same day twice", ["tue", "tue"], COUNT],
    ["a day outside the three", ["sun"], "Your intense day must be one of your training days."],
  ])("%s: refused", (_, intense_days, error) => {
    const result = parse({ training_days: ["mon", "tue", "thu"], intense_days });
    expect(result).toEqual({ success: false, errors: { intense_days: error } });
  });

  it.each([
    ["four", ["mon", "tue", "thu", "fri"]],
    ["five", ["mon", "tue", "thu", "fri", "sun"]],
  ])("one with %s training days: refused", (_, training_days) => {
    const result = parse({ training_days, intense_days: ["tue"] });
    expect(result).toEqual({ success: false, errors: { intense_days: "Choose exactly two intense days." } });
  });
});

describe("the week built from accepted days", () => {
  const choices = (size: number, from: readonly string[]): string[][] =>
    size === 0
      ? [[]]
      : from.flatMap((day, index) => choices(size - 1, from.slice(index + 1)).map((rest) => [day, ...rest]));

  it.each([
    [3, 1, 105],
    [4, 2, 210],
    [5, 2, 210],
  ])("has one session on each of %i chosen days, %i intense, for all %i choices", (size, intenseSize, count) => {
    const pairs = choices(size, WEEK).flatMap((training) =>
      choices(intenseSize, training).map((intense) => ({ training, intense })),
    );
    expect(pairs).toHaveLength(count);

    for (const { training, intense } of pairs) {
      const week = weekTemplate(accepted({ training_days: training, intense_days: intense }), 1);
      const days = Object.entries(week).flatMap(([day, slot]) => (slot ? [day] : []));
      expect(days, `training ${training.join()}, intense ${intense.join()}`).toEqual(training);
    }
  });
});

// The body of the UPDATE that a submission leads to.
async function storedBy(changes: Fields) {
  const { client, requests, unexpected } = createFakeSupabase({ "PATCH profiles": [singleRow({ id: "user-1" })] });
  await saveSurveyAnswers(client, "user-1", accepted(changes));
  expect(unexpected).toEqual([]);
  expect(requests).toHaveLength(1);
  return requests[0].body as Record<string, unknown>;
}

describe("preferred trainers", () => {
  const unknown = { saved_trainers_unknown: ["true"] };

  it.each<[string, Fields, string[]]>([
    ["nothing chosen means no preference", { preferred_trainers: [] }, ["no_preference"]],
    ["only unknown trainers means no preference", { preferred_trainers: ["ghost"] }, ["no_preference"]],
    ["no preference", { preferred_trainers: ["no_preference"] }, ["no_preference"]],
    [
      "no preference on a form that could not load them",
      { preferred_trainers: ["no_preference"], ...unknown },
      ["no_preference"],
    ],
    [
      "a trainer on a form that could not load them",
      { preferred_trainers: ["codziennie_fit"], ...unknown },
      ["codziennie_fit"],
    ],
    [
      "both trainers, once each",
      { preferred_trainers: ["codziennie_fit", "caroline_girvan", "codziennie_fit"] },
      ["caroline_girvan", "codziennie_fit"],
    ],
    [
      "an unknown trainer is dropped next to a known one",
      { preferred_trainers: ["ghost", "codziennie_fit"] },
      ["codziennie_fit"],
    ],
    [
      "a trainer outranks no preference",
      { preferred_trainers: ["no_preference", "codziennie_fit"] },
      ["codziennie_fit"],
    ],
    [
      "only the value true marks them as unknown",
      { preferred_trainers: [], saved_trainers_unknown: ["false"] },
      ["no_preference"],
    ],
  ])("%s", async (_, changes, stored) => {
    expect((await storedBy(changes)).preferred_trainers).toEqual(stored);
  });

  it.each<[string, string[]]>([
    ["nothing was chosen", []],
    ["only unknown trainers were sent", ["ghost"]],
  ])("the stored trainers are kept when the form could not load them and %s", async (_, preferred_trainers) => {
    const body = await storedBy({ preferred_trainers, ...unknown });
    expect(body).not.toHaveProperty("preferred_trainers");
    expect(body).toHaveProperty("goal", "weight_loss");
  });
});

describe("timezone", () => {
  it("stores a real zone", async () => {
    expect((await storedBy({ timezone: ["America/New_York"] })).timezone).toBe("America/New_York");
  });

  it.each<[string, string[]]>([
    ["missing", []],
    ["empty", [""]],
    ["not a zone", ["Mars/Olympus"]],
    ["too long", ["x".repeat(65)]],
  ])("keeps the stored zone when the submitted one is %s", async (_, timezone) => {
    const body = await storedBy({ timezone });
    expect(body).not.toHaveProperty("timezone");
    expect(body).toHaveProperty("goal", "weight_loss");
  });
});
