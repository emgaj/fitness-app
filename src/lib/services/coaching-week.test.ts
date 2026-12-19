import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  catalogueToSlot,
  progressionWeek,
  slotToCatalogue,
  weekPlan,
  weekTemplate,
  type DayAnswer,
  type RecordedSession,
  type Slot,
  type WeekSlot,
  type WeekTemplateAnswers,
} from "@/lib/services/coaching-week";
import { shiftDate, weekdayOf } from "@/lib/services/local-date";
import { WEEKDAY_ORDER, type Weekday } from "@/types";

interface FixtureCase {
  id: string;
  kind: string;
  input: { answers: WeekTemplateAnswers; progression_week: number };
  expected: Record<Weekday, WeekSlot>;
}

const fixturesPath = path.resolve(import.meta.dirname, "../../../context/foundation/coaching-week-fixtures.json");
const fixtures = JSON.parse(readFileSync(fixturesPath, "utf8")) as { cases: FixtureCase[] };
const templateCases = fixtures.cases.filter((c) => c.kind === "template");

interface HistoryEntry {
  date: string;
  type: "C" | "S";
  intensity: "L" | "M" | "I";
  origin: string;
}

type WeekAnswers = Record<Weekday, DayAnswer | null>;

interface PlanCase {
  id: string;
  kind: string;
  input: {
    answers: WeekTemplateAnswers;
    progression_week: number;
    today: string;
    history: HistoryEntry[];
    history_complete?: boolean;
    declined?: string[];
    plan?: WeekAnswers;
  };
  expected: unknown;
}

const planCases = (fixtures.cases as unknown as PlanCase[]).filter(
  (c) => c.kind === "recompute" || c.kind === "planned_day",
);
const isSupported = (c: PlanCase) => c.input.history.every((s) => s.origin === "planned" || s.origin === "own");

const planFor = ({ input }: PlanCase) =>
  weekPlan({
    answers: input.answers,
    w: input.progression_week,
    sessions: input.history.map(({ date, type, intensity, origin }) => ({
      date,
      slot: `${type}-${intensity}`,
      origin: origin as RecordedSession["origin"],
    })),
    declined: input.declined ?? [],
    weekOf: input.today,
  });

const cdist = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
const successor = (index: number) => (index + 1) % 7;

describe("weekTemplate fixtures", () => {
  it("finds template cases, so the suite cannot pass vacuously", () => {
    expect(templateCases.length).toBeGreaterThan(0);
  });

  it.each(templateCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    expect(weekTemplate(c.input.answers, c.input.progression_week)).toEqual(c.expected);
  });
});

const choices: { training: Weekday[]; intense: [Weekday, Weekday] }[] = [];
for (let mask = 0; mask < 128; mask++) {
  const training = WEEKDAY_ORDER.filter((_day, index) => (mask >> index) & 1);
  if (training.length !== 5) continue;
  for (let i = 0; i < 5; i++) {
    for (let j = i + 1; j < 5; j++) {
      choices.push({ training, intense: [training[i], training[j]] });
    }
  }
}

// T6/T7: every 5-day training choice x every pair of intense days, ungated (regular profile, B = 2, no caps).
describe("weekTemplate T7 over all 210 choices", () => {
  it("enumerates 210 choices", () => {
    expect(choices).toHaveLength(210);
  });

  it.each(choices.map((c) => [`${c.training.join("/")} intense ${c.intense.join("/")}`, c] as const))(
    "%s",
    (_name, { training, intense }) => {
      const week = weekTemplate(
        {
          activity_last_month: "5_plus",
          cardio_experience: "regular_6m_plus",
          strength_experience: "regular_6m_plus",
          training_days: training,
          intense_days: intense,
        },
        1,
      );
      const slots: { day: number; slot: Slot }[] = [];
      for (const [day, weekday] of WEEKDAY_ORDER.entries()) {
        const answer = week[weekday];
        expect(answer !== null).toBe(training.includes(weekday));
        if (answer) slots.push({ day, slot: answer.slot });
      }
      const intenseIndexes = intense.map((weekday) => WEEKDAY_ORDER.indexOf(weekday));
      const dayOf = (slot: Slot) => slots.find((s) => s.slot === slot)?.day;

      // Composition (T1): one S-I, one C-I, one S-M, two C-M.
      expect(slots.map((s) => s.slot).sort()).toEqual(["C-I", "C-M", "C-M", "S-I", "S-M"]);

      // No two strength sessions cyclically adjacent (H1 across Sun -> Mon).
      const strength = slots.filter((s) => s.slot.startsWith("S"));
      for (const a of strength) {
        for (const b of strength) {
          if (a !== b) expect(cdist(a.day, b.day)).toBeGreaterThanOrEqual(2);
        }
      }

      const strongDay = dayOf("S-I");
      const cardioDay = dayOf("C-I");
      if (strongDay === undefined || cardioDay === undefined) throw new Error("composition already asserted");

      // S-I earlier than C-I when adjacent (D2).
      if (cdist(strongDay, cardioDay) === 1) expect(successor(strongDay)).toBe(cardioDay);

      // S-M never on the cyclic successor of the C-I day.
      expect(dayOf("S-M")).not.toBe(successor(cardioDay));

      // Every I on an intense day.
      for (const s of slots) {
        if (s.slot.endsWith("I")) expect(intenseIndexes).toContain(s.day);
      }
    },
  );
});

// P9: no rule fires on a week that is followed, or that is only partly recorded.
describe("weekPlan P9 over all 210 choices and six progression weeks", () => {
  const MONDAY = "2026-10-05";
  const profiles = [
    { activity_last_month: "5_plus", cardio_experience: "regular_6m_plus", strength_experience: "regular_6m_plus" },
    { activity_last_month: "0", cardio_experience: "none", strength_experience: "none" },
    { activity_last_month: "0", cardio_experience: "none", strength_experience: "occasional" },
    { activity_last_month: "0", cardio_experience: "occasional", strength_experience: "none" },
  ] as const;

  it.each(profiles.map((p) => [Object.values(p).join("/"), p] as const))("%s", (_name, profile) => {
    for (const { training, intense } of choices) {
      const answers = { ...profile, training_days: training, intense_days: intense };
      for (let w = 1; w <= 6; w++) {
        const template = weekTemplate(answers, w);
        const followed = [-7, 0].flatMap((shift) =>
          WEEKDAY_ORDER.flatMap((weekday, index): RecordedSession[] => {
            const planned = template[weekday];
            if (!planned) return [];
            return [{ date: shiftDate(MONDAY, index + shift), slot: planned.slot, origin: "planned" }];
          }),
        );
        const plan = (sessions: RecordedSession[]) => weekPlan({ answers, w, sessions, declined: [], weekOf: MONDAY });
        expect(plan(followed)).toEqual(template);
        expect(plan(followed.slice(0, 7))).toEqual(template);
      }
    }
  });
});

describe("weekPlan fixtures", () => {
  // These use sessions of origin `moved` or `one_off`, which S-06 adds. M1, M2, M5 and M9 are covered below with
  // own workouts instead.
  it("skips only the known cases", () => {
    expect(planCases.filter((c) => !isSupported(c)).map((c) => c.id)).toEqual([
      "P6-MOVE-RELEASES-SOURCE-DAY",
      "M1-OFF-PLAN-RUN-WITH-I-RESTS",
      "M2-LONG-OFF-PLAN-RUN-RESTS",
      "M5-OFF-PLAN-CARDIO-STREAK-TURNS-STRENGTH",
      "M9-OFF-PLAN-INTENSE-PAIR-LIGHTENS",
    ]);
  });

  const supported = planCases.filter(isSupported);

  it.each(supported.filter((c) => c.kind === "planned_day").map((c) => [c.id, c] as const))("%s", (_id, c) => {
    expect(planFor(c)[weekdayOf(c.input.today)]).toEqual(c.expected);
  });

  // A fixture gives null for the days up to the deviation. They keep what the plan said before it (P5).
  it.each(supported.filter((c) => c.kind === "recompute").map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const expected = c.expected as WeekAnswers;
    const merged = Object.fromEntries(
      WEEKDAY_ORDER.map((weekday) => [weekday, expected[weekday] ?? c.input.plan?.[weekday] ?? null]),
    );
    expect(planFor(c)).toEqual(merged);
  });
});

describe("weekPlan rules", () => {
  const MONDAY = "2026-10-05";
  const answers: WeekTemplateAnswers = {
    activity_last_month: "5_plus",
    cardio_experience: "regular_6m_plus",
    strength_experience: "regular_6m_plus",
    training_days: ["mon", "tue", "wed", "thu", "fri"],
    intense_days: ["mon", "tue"],
  };
  // Offsets count from Monday, so -1 is the Sunday before.
  const session = (offset: number, slot: Slot, origin: RecordedSession["origin"] = "planned"): RecordedSession => ({
    date: shiftDate(MONDAY, offset),
    slot,
    origin,
  });
  const plan = (
    sessions: RecordedSession[],
    declined: number[] = [],
    profile: Partial<WeekTemplateAnswers> = {},
    w = 5,
  ) =>
    weekPlan({
      answers: { ...answers, ...profile },
      w,
      sessions,
      declined: declined.map((offset) => shiftDate(MONDAY, offset)),
      weekOf: MONDAY,
    });
  const rest = (reason: string) => ({ kind: "rest", reason, offer: "C-L" });
  const slot = (value: Slot) => ({ kind: "session", slot: value });

  it("M1: three days in a row with an own workout off the plan and an intense session give rest", () => {
    const week = plan([session(-2, "C-M", "own"), session(-1, "C-L", "own"), session(0, "S-I")]);
    expect(week.tue).toEqual(rest("off_plan_run_intense"));
  });

  it("M2: four days in a row without an intense session give rest, three do not", () => {
    const weekend = [session(-2, "C-L", "own"), session(-1, "C-L", "own")];
    const week = plan([...weekend, session(0, "S-M"), session(1, "C-M")]);
    expect(week.tue).toEqual(slot("C-I"));
    expect(week.wed).toEqual(rest("off_plan_run_long"));
  });

  it("M5: three cardio days in a row with an own workout off the plan turn cardio into strength", () => {
    const week = plan([session(-2, "C-M", "own"), session(-1, "C-M", "own"), session(0, "C-M", "own")]);
    expect(week.tue).toEqual(slot("S-I"));
  });

  it("M9: two days in a row with an own workout off the plan and an intense session lower today to light", () => {
    const week = plan([session(-2, "C-L", "own"), session(-1, "S-I", "own")]);
    expect(week.mon).toEqual(slot("C-L"));
  });

  it("M4: a third strength session in the week becomes cardio", () => {
    const week = plan([session(0, "S-I"), session(1, "S-M", "own"), session(2, "C-M")]);
    expect(week.thu).toEqual(slot("C-M"));
  });

  it("D9: an own workout on a planned day is not off-plan, so it starts no rest", () => {
    const week = plan([session(0, "S-I"), session(1, "C-M", "own"), session(2, "C-M", "own")]);
    expect(week.thu).toEqual(slot("S-M"));
  });

  it("P10: the days before a declined day do not count either", () => {
    // Not regularly active and in week 1, so nothing is intense and only the length of the run matters.
    const beginner = { activity_last_month: "0" } satisfies Partial<WeekTemplateAnswers>;
    const sessions = [session(-2, "C-M", "own"), session(-1, "C-M", "own"), session(1, "C-M")];
    expect(plan(sessions, [], beginner, 1).tue).toEqual(slot("C-M"));
    expect(plan(sessions, [], beginner, 1).wed).toEqual(rest("off_plan_run_long"));
    expect(plan(sessions, [0], beginner, 1).wed).toEqual(slot("C-M"));
  });

  it("P10: a declined day breaks a cardio streak", () => {
    const profile = {
      activity_last_month: "0",
      training_days: ["mon", "tue", "wed", "thu", "sat"],
      intense_days: ["wed", "thu"],
    } satisfies Partial<WeekTemplateAnswers>;
    const weekend = [session(-2, "C-L", "own"), session(-1, "C-L", "own")];
    // Monday is cardio too, so counting it completes a streak of three (M5).
    expect(plan(weekend, [], profile, 1).mon).toEqual(slot("C-M"));
    expect(plan(weekend, [], profile, 1).tue).toEqual(slot("S-M"));
    expect(plan(weekend, [0], profile, 1).tue).toEqual(slot("C-M"));
  });

  it("P5: a workout logged today changes later days and not today", () => {
    const before = plan([session(0, "S-I")]);
    const after = plan([session(0, "S-I"), session(1, "C-I"), session(2, "S-M", "own")]);
    expect(after.wed).toEqual(before.wed);
    expect(before.thu).toEqual(slot("S-M"));
    expect(after.thu).toEqual(slot("C-M"));
  });

  it("P2: any session after a rest answer is a deviation, also the light one on offer", () => {
    const run = [session(-2, "C-M", "own"), session(-1, "C-M", "own"), session(0, "S-I")];
    expect(plan(run).wed).toEqual(slot("C-M"));
    // The run now holds four days, so Wednesday rests too.
    expect(plan([...run, session(1, "C-L")]).wed).toEqual(rest("off_plan_run_intense"));
  });

  it("P7: an own workout on Sunday reaches Monday", () => {
    expect(plan([session(-1, "S-M", "own")]).mon).toEqual(slot("C-I"));
  });

  it("gives null for every day that is not planned", () => {
    const week = plan([]);
    expect(week.sat).toBeNull();
    expect(week.sun).toBeNull();
  });
});

describe("progressionWeek", () => {
  const today = "2026-10-07"; // Wednesday

  it.each([
    ["no sessions", [], 1],
    ["sessions in the current week only", ["2026-10-05", "2026-10-07"], 1],
    ["the Sunday before this week", ["2026-10-04"], 2],
    ["several sessions in one earlier week", ["2026-09-28", "2026-10-01", "2026-10-04"], 2],
    ["the Sunday and the Monday of neighbouring weeks", ["2026-09-27", "2026-09-28"], 3],
    ["an empty week in between, which does not count", ["2026-09-09", "2026-09-16", "2026-09-30"], 4],
  ])("D7: %s", (_name, dates, expected) => {
    expect(progressionWeek(dates, today)).toBe(expected);
  });

  it("D7: agrees with the fixtures that give a complete history", () => {
    const complete = planCases.filter((c) => c.input.history_complete);
    expect(complete.length).toBeGreaterThan(0);
    for (const { input } of complete) {
      const dates = input.history.map((entry) => entry.date);
      expect(progressionWeek(dates, input.today)).toBe(input.progression_week);
    }
  });
});

describe("slotToCatalogue", () => {
  it("maps slot letters to catalogue type and intensity", () => {
    expect(slotToCatalogue("C-L")).toEqual({ type: "cardio", intensity: "light" });
    expect(slotToCatalogue("C-M")).toEqual({ type: "cardio", intensity: "moderate" });
    expect(slotToCatalogue("S-I")).toEqual({ type: "strength", intensity: "intense" });
  });
});

describe("catalogueToSlot", () => {
  it.each<Slot>(["C-L", "C-M", "C-I", "S-L", "S-M", "S-I"])("reverses slotToCatalogue for %s", (slot) => {
    expect(catalogueToSlot(slotToCatalogue(slot))).toBe(slot);
  });
});
