import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  catalogueToSlot,
  dayPaths,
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
  origin: RecordedSession["origin"];
  moved_from?: string;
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

const casesOf = (kind: string) => (fixtures.cases as unknown as PlanCase[]).filter((c) => c.kind === kind);
const recomputeCases = casesOf("recompute");
const plannedDayCases = casesOf("planned_day");
const unplannedDayCases = casesOf("unplanned_day");

function toSession({ date, type, intensity, origin, moved_from }: HistoryEntry): RecordedSession {
  const slot: Slot = `${type}-${intensity}`;
  if (origin !== "moved") return { date, slot, origin };
  if (moved_from === undefined) throw new Error(`the session moved to ${date} has no moved_from`);
  return { date, slot, origin, movedFrom: moved_from };
}

const inputOf = ({ input }: PlanCase) => ({
  answers: input.answers,
  w: input.progression_week,
  sessions: input.history.map(toSession),
  declined: input.declined ?? [],
});
const planFor = (c: PlanCase) => weekPlan({ ...inputOf(c), weekOf: c.input.today });

const cdist = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
const successor = (index: number) => (index + 1) % 7;

describe("fixtures", () => {
  it.each([
    [5, 43],
    [4, 10],
    [3, 13],
  ])("hold every case of %i training days", (length, count) => {
    expect(fixtures.cases.filter((c) => c.input.answers.training_days.length === length)).toHaveLength(count);
  });
});

describe("weekTemplate fixtures", () => {
  it("finds template cases, so the suite cannot pass vacuously", () => {
    expect(templateCases.length).toBeGreaterThan(0);
  });

  it.each(templateCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    expect(weekTemplate(c.input.answers, c.input.progression_week)).toEqual(c.expected);
  });
});

describe("weekTemplate rules", () => {
  const regular: WeekTemplateAnswers = {
    activity_last_month: "5_plus",
    cardio_experience: "regular_6m_plus",
    strength_experience: "regular_6m_plus",
    training_days: ["mon", "tue", "wed", "thu", "fri"],
    intense_days: ["mon", "tue"],
  };
  const slot = (value: Slot) => ({ kind: "session", slot: value });

  // Monday is the S-I day and Tuesday the C-I day. The other type is regular, so the budget is always two.
  it.each([
    ["strength", { strength_experience: "none" }, { mon: slot("S-M"), tue: slot("C-I") }],
    ["cardio", { cardio_experience: "none" }, { mon: slot("S-I"), tue: slot("C-M") }],
  ] as const)("G2: without %s experience its intense session is held back through week 4", (_type, profile, held) => {
    expect(weekTemplate({ ...regular, ...profile }, 4)).toMatchObject(held);
    expect(weekTemplate({ ...regular, ...profile }, 5)).toMatchObject({ mon: slot("S-I"), tue: slot("C-I") });
  });

  it("T3: when two placements are equally far apart, the earlier intense strength day wins", () => {
    // S-I on Tuesday with S-M on Saturday, and S-I on Sunday with S-M on Thursday, are both three days apart.
    const week = weekTemplate(
      { ...regular, training_days: ["mon", "tue", "thu", "sat", "sun"], intense_days: ["tue", "sun"] },
      5,
    );
    expect(week).toEqual({
      mon: slot("C-M"),
      tue: slot("S-I"),
      wed: null,
      thu: slot("C-M"),
      fri: null,
      sat: slot("S-M"),
      sun: slot("C-I"),
    });
  });

  it.each<[string, Weekday[]]>([
    ["two", ["mon", "tue"]],
    ["six", ["mon", "tue", "wed", "thu", "fri", "sat"]],
  ])("refuses %s training days, which have no rules here", (_, training_days) => {
    expect(() => weekTemplate({ ...regular, training_days }, 5)).toThrow("expected three to five training days");
  });

  it.each<[string, Weekday[], Weekday[]]>([
    ["three training days with two intense days", ["mon", "tue", "thu"], ["mon", "tue"]],
    ["three training days without an intense day", ["mon", "tue", "thu"], []],
    ["four training days with one intense day", ["mon", "tue", "thu", "fri"], ["mon"]],
    ["five training days with one intense day", ["mon", "tue", "wed", "thu", "fri"], ["mon"]],
  ])("refuses %s", (_, training_days, intense_days) => {
    expect(() => weekTemplate({ ...regular, training_days, intense_days }, 5)).toThrow(/expected [12] intense days/);
  });
});

interface Choice {
  training: Weekday[];
  intense: Weekday[];
}

// Every set of training days of one length x every choice of its intense days: one of three days, else two.
function choicesOf(length: number): Choice[] {
  const choices: Choice[] = [];
  for (let mask = 0; mask < 128; mask++) {
    const training = WEEKDAY_ORDER.filter((_day, index) => (mask >> index) & 1);
    if (training.length !== length) continue;
    for (let i = 0; i < length; i++) {
      if (length === 3) choices.push({ training, intense: [training[i]] });
      else
        for (let j = i + 1; j < length; j++) {
          choices.push({ training, intense: [training[i], training[j]] });
        }
    }
  }
  return choices;
}

const choices = choicesOf(5);
const fourDayChoices = choicesOf(4);
const threeDayChoices = choicesOf(3);
const ungated = ({ training, intense }: Choice) =>
  weekTemplate(
    {
      activity_last_month: "5_plus",
      cardio_experience: "regular_6m_plus",
      strength_experience: "regular_6m_plus",
      training_days: training,
      intense_days: intense,
    },
    1,
  );

// T6-T8, T10: every choice, ungated (regular profile, B = 2, no caps).
describe("weekTemplate T7 over all 210 choices of five and of four days", () => {
  it("enumerates 210 choices", () => {
    expect(choices).toHaveLength(210);
    expect(fourDayChoices).toHaveLength(210);
  });

  it("T10: 21 four-day weeks need light strength, and no five-day week does", () => {
    const withLight = (all: Choice[]) =>
      all.filter((choice) => Object.values(ungated(choice)).some((answer) => answer?.slot === "S-L"));
    expect(withLight(fourDayChoices)).toHaveLength(21);
    expect(withLight(choices)).toHaveLength(0);
  });

  it.each(
    [...choices, ...fourDayChoices].map((c) => [`${c.training.join("/")} intense ${c.intense.join("/")}`, c] as const),
  )("%s", (_name, { training, intense }) => {
    const week = ungated({ training, intense });
    const slots: { day: number; slot: Slot }[] = [];
    for (const [day, weekday] of WEEKDAY_ORDER.entries()) {
      const answer = week[weekday];
      expect(answer !== null).toBe(training.includes(weekday));
      if (answer) slots.push({ day, slot: answer.slot });
    }
    const intenseIndexes = intense.map((weekday) => WEEKDAY_ORDER.indexOf(weekday));
    const dayOf = (slot: Slot) => slots.find((s) => s.slot === slot)?.day;

    const light = dayOf("S-L");
    // Composition: one S-I, one C-I, one S-M and two C-M (T1), or one C-M in a four-day week (T8). There S-L may
    // take the place of S-M (T10).
    expect(slots.map((s) => s.slot).sort()).toEqual([
      "C-I",
      "C-M",
      ...(training.length === 5 ? ["C-M"] : []),
      "S-I",
      light === undefined ? "S-M" : "S-L",
    ]);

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
    // S-L nowhere else (T10).
    if (light !== undefined) expect(light).toBe(successor(cardioDay));

    // Every I on an intense day.
    for (const s of slots) {
      if (s.slot.endsWith("I")) expect(intenseIndexes).toContain(s.day);
    }
  });
});

// T7, T9, T10: every choice of three days, ungated.
describe("weekTemplate T7 over all 105 choices of three days", () => {
  const slotsOf = (choice: Choice) => {
    const week = ungated(choice);
    return WEEKDAY_ORDER.flatMap((weekday, day) => {
      const answer = week[weekday];
      return answer ? [{ day, weekday, slot: answer.slot }] : [];
    });
  };

  it("T9: 42 weeks hold intense cardio, 56 intense strength, and 7 need light strength", () => {
    const counts: Record<string, number> = {};
    for (const choice of threeDayChoices) {
      const composition = slotsOf(choice)
        .map(({ slot }) => slot)
        .sort()
        .join(" ");
      counts[composition] = (counts[composition] ?? 0) + 1;
    }
    expect(counts).toEqual({ "C-I S-M S-M": 42, "C-M S-I S-M": 56, "C-I S-L S-M": 7 });
  });

  it.each(threeDayChoices.map((c) => [`${c.training.join("/")} intense ${c.intense.join()}`, c] as const))(
    "%s",
    (_name, choice) => {
      const slots = slotsOf(choice);
      expect(slots.map(({ weekday }) => weekday)).toEqual(choice.training);
      // I on the intense day only.
      expect(slots.filter(({ slot }) => slot.endsWith("I")).map(({ weekday }) => weekday)).toEqual(choice.intense);

      // No two strength sessions cyclically adjacent (H1 across Sun -> Mon).
      const strength = slots.filter(({ slot }) => slot.startsWith("S"));
      expect(strength).toHaveLength(2);
      expect(cdist(strength[0].day, strength[1].day)).toBeGreaterThanOrEqual(2);

      // Strength is light on the day after C-I, and nowhere else (T10).
      const cardioDay = slots.find(({ slot }) => slot === "C-I")?.day;
      for (const { day, slot } of strength) {
        expect(slot === "S-L").toBe(cardioDay !== undefined && day === successor(cardioDay));
      }
    },
  );
});

// P9: no rule fires on a week that is followed, or that is only partly recorded.
describe("weekPlan P9 over all choices of each length and six progression weeks", () => {
  const MONDAY = "2026-10-05";
  const profiles = [
    { activity_last_month: "5_plus", cardio_experience: "regular_6m_plus", strength_experience: "regular_6m_plus" },
    { activity_last_month: "0", cardio_experience: "none", strength_experience: "none" },
    { activity_last_month: "0", cardio_experience: "none", strength_experience: "occasional" },
    { activity_last_month: "0", cardio_experience: "occasional", strength_experience: "none" },
  ] as const;

  it.each(profiles.map((p) => [Object.values(p).join("/"), p] as const))("%s", (_name, profile) => {
    for (const { training, intense } of [...choices, ...fourDayChoices, ...threeDayChoices]) {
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
        // Last week and the first two sessions of this one.
        expect(plan(followed.slice(0, training.length + 2))).toEqual(template);
      }
    }
  });
});

describe("weekPlan fixtures", () => {
  it("finds cases of both kinds, so the suite cannot pass vacuously", () => {
    expect(plannedDayCases.length).toBeGreaterThan(0);
    expect(recomputeCases.length).toBeGreaterThan(0);
  });

  it.each(plannedDayCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    expect(planFor(c)[weekdayOf(c.input.today)]).toEqual(c.expected);
  });

  // A fixture gives null for the days up to the deviation. They keep what the plan said before it (P5).
  // A released day is null for good (P6).
  it.each(recomputeCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const expected = c.expected as WeekAnswers;
    const released = c.input.history.flatMap((entry) => (entry.moved_from ? [weekdayOf(entry.moved_from)] : []));
    const before = (weekday: Weekday) => (released.includes(weekday) ? null : (c.input.plan?.[weekday] ?? null));
    const merged = Object.fromEntries(WEEKDAY_ORDER.map((weekday) => [weekday, expected[weekday] ?? before(weekday)]));
    expect(planFor(c)).toEqual(merged);
  });
});

describe("dayPaths fixtures", () => {
  it("finds unplanned-day cases, so the suite cannot pass vacuously", () => {
    expect(unplannedDayCases.length).toBeGreaterThan(0);
  });

  // A fixture names only the highlighted path.
  it.each(unplannedDayCases.map((c) => [c.id, c] as const))("%s", (_id, c) => {
    const { highlight, move, oneOffSlot } = dayPaths({ ...inputOf(c), today: c.input.today });
    const answer =
      highlight.path === "rest"
        ? { highlight: "rest", reason: highlight.reason }
        : highlight.path === "move"
          ? { highlight: "move", move_from: move.kind === "available" ? move.from : null }
          : { highlight: "one_off", one_off_slot: oneOffSlot };
    expect(answer).toEqual(c.expected);
  });

  // The fixtures store the plan the recommendation is based on. Days before today keep what they asked for.
  it.each(unplannedDayCases.map((c) => [c.id, c] as const))("%s: the plan for the days after today", (_id, c) => {
    const after = WEEKDAY_ORDER.slice(WEEKDAY_ORDER.indexOf(weekdayOf(c.input.today)) + 1);
    const plan = planFor(c);
    expect(after.map((weekday) => plan[weekday])).toEqual(after.map((weekday) => c.input.plan?.[weekday]));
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
  const session = (
    offset: number,
    slot: Slot,
    origin: Exclude<RecordedSession["origin"], "moved"> = "planned",
  ): RecordedSession => ({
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

  // The new days apply at once, and what was done counts (context/changes/four-day-week/plan.md).
  describe("a change of training days in a started week", () => {
    const started = [session(0, "S-I"), session(1, "C-I")];
    const comingDays = ({ wed, thu, fri }: ReturnType<typeof plan>) => ({ wed, thu, fri });

    it.each<[string, RecordedSession[], Weekday[], object]>([
      [
        "five to four, without the Wednesday just done",
        [...started, session(2, "C-M")],
        ["mon", "tue", "thu", "fri"],
        { wed: null, thu: slot("S-M"), fri: slot("C-M") },
      ],
      [
        "five to four, without the coming Friday",
        [...started, session(2, "C-M")],
        ["mon", "tue", "wed", "thu"],
        { wed: slot("C-M"), thu: slot("S-M"), fri: null },
      ],
      [
        "four to five, with a new Wednesday",
        started,
        ["mon", "tue", "wed", "thu", "fri"],
        { wed: slot("C-M"), thu: slot("S-M"), fri: slot("C-M") },
      ],
    ])("%s", (_, sessions, training_days, expected) => {
      expect(comingDays(plan(sessions, [], { training_days }))).toEqual(expected);
    });

    const threeDays = {
      training_days: ["mon", "wed", "fri"],
      intense_days: ["wed"],
    } satisfies Partial<WeekTemplateAnswers>;

    it("five to three: the day after intense cardio is not intense cardio again (H2)", () => {
      const week = plan(started, [], threeDays);
      expect(week).toMatchObject({ tue: null, wed: slot("C-M"), thu: null, fri: slot("S-M") });
    });

    it("three to five: the coming days follow the five-day week", () => {
      const week = plan([session(0, "S-M")]);
      expect(week).toMatchObject({ tue: slot("C-I"), wed: slot("C-M"), thu: slot("S-M"), fri: slot("C-M") });
    });
  });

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

  it("M5: three days in a row that include strength are not a cardio streak", () => {
    const week = plan([session(-2, "S-M", "own"), session(-1, "C-M", "own"), session(0, "C-M", "own")]);
    expect(week.tue).toEqual(slot("C-I"));
  });

  it("M9: one intense day off the plan does not lower today", () => {
    // Monday's strength becomes cardio after Sunday's (M3) and keeps its intensity.
    expect(plan([session(-1, "S-I", "own")]).mon).toEqual(slot("C-I"));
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

// Mon C-M, Tue S-I, Thu C-M, Fri S-M, Sat C-I; Wednesday and Sunday are unplanned (WE-4).
describe("unplanned days", () => {
  const [MON, TUE, WED, THU, FRI, SAT, SUN] = [0, 1, 2, 3, 4, 5, 6].map((offset) => shiftDate("2026-10-05", offset));
  const answers: WeekTemplateAnswers = {
    activity_last_month: "5_plus",
    cardio_experience: "regular_6m_plus",
    strength_experience: "regular_6m_plus",
    training_days: ["mon", "tue", "thu", "fri", "sat"],
    intense_days: ["tue", "sat"],
  };
  const done = (date: string, slot: Slot): RecordedSession => ({ date, slot, origin: "planned" });
  const own = (date: string, slot: Slot): RecordedSession => ({ date, slot, origin: "own" });
  const moved = (date: string, slot: Slot, movedFrom: string): RecordedSession => ({
    date,
    slot,
    origin: "moved",
    movedFrom,
  });
  const plan = (sessions: RecordedSession[], profile: Partial<WeekTemplateAnswers> = {}) =>
    weekPlan({ answers: { ...answers, ...profile }, w: 5, sessions, declined: [], weekOf: MON });
  const paths = (today: string, sessions: RecordedSession[], profile: Partial<WeekTemplateAnswers> = {}, w = 5) =>
    dayPaths({ answers: { ...answers, ...profile }, w, sessions, declined: [], today });
  const slot = (value: Slot) => ({ kind: "session", slot: value });

  it("M5: a cardio streak stays cardio once the week has two strength sessions", () => {
    const strength = [own(MON, "S-M"), own(MON, "S-L")];
    const streak = [own(WED, "C-M"), done(THU, "C-M"), done(FRI, "C-M")];
    expect(plan([...strength, ...streak]).sat).toEqual(slot("C-I"));
  });

  it("M6: the last day stays cardio after strength yesterday, even with one strength session in the week", () => {
    expect(plan([own(FRI, "S-L")]).sat).toEqual(slot("C-I"));
  });

  it("M11: cardio keeps its intensity although a later day has intense cardio too", () => {
    const week = plan([own(MON, "S-I")]);
    // Tuesday's S-I becomes cardio after Monday's strength (M3). M11 lowers only strength.
    expect(week.tue).toEqual(slot("C-I"));
    // That spends the budget of two (M10).
    expect(week.sat).toEqual(slot("C-M"));
  });

  it("D9: a moved session is off the plan, so the run it extends lowers the next day (M9)", () => {
    expect(plan([done(TUE, "S-I"), moved(WED, "C-I", SAT)]).thu).toEqual(slot("C-L"));
  });

  it("U2: a beginner rests the day after a session in weeks 1 and 2 only", () => {
    const beginner = { activity_last_month: "0" } satisfies Partial<WeekTemplateAnswers>;
    const highlight = (sessions: RecordedSession[], w: number) => paths(WED, sessions, beginner, w).highlight;
    const rest = { path: "rest", reason: "gate_week_recovery" };
    expect(highlight([done(TUE, "C-M")], 1)).toEqual(rest);
    expect(highlight([done(TUE, "C-M")], 2)).toEqual(rest);
    expect(highlight([done(TUE, "C-M")], 3)).toEqual({ path: "move" });
    // Monday's session is not yesterday's.
    expect(highlight([done(MON, "C-M")], 2)).toEqual({ path: "move" });
  });

  it("U8: with four training days, a session still ahead takes up room", () => {
    // Saturday's strength cannot move to the day after Thursday's.
    const fourDays = {
      training_days: ["mon", "tue", "wed", "sat"],
      intense_days: ["mon", "tue"],
    } satisfies Partial<WeekTemplateAnswers>;
    const highlight = (sessions: RecordedSession[]) => paths(FRI, sessions, fourDays).highlight;
    const twoDone = [done(TUE, "C-I"), own(THU, "S-L")];
    expect(highlight(twoDone)).toEqual({ path: "one_off" });
    // Three done and one ahead fill the week, although only three are done.
    expect(highlight([own(MON, "C-M"), ...twoDone])).toEqual({ path: "rest", reason: "weekly_cap" });
  });

  it("U5, U6: with five training days, the week is full at six sessions, not at five", () => {
    const five = [done(MON, "C-M"), done(TUE, "S-I"), own(WED, "C-L"), done(FRI, "S-M"), done(SAT, "C-M")];
    expect(paths(SUN, five).highlight).toEqual({ path: "one_off" });
    expect(paths(SUN, [...five, own(MON, "C-L")]).highlight).toEqual({ path: "rest", reason: "weekly_cap" });
  });

  it("U7: the move stays on offer while rest is highlighted", () => {
    expect(paths(WED, [done(MON, "C-M"), done(TUE, "S-I")])).toEqual({
      highlight: { path: "rest", reason: "after_intense" },
      // Strength is illegal after Tuesday's strength, so the nearest cardio is offered.
      move: { kind: "available", from: THU, slot: "C-M" },
      oneOffSlot: "C-L",
    });
  });

  it("U7: the one-off beside a highlighted move has the U5 slot", () => {
    const week = paths(WED, [done(MON, "C-M")]);
    expect(week.highlight).toEqual({ path: "move" });
    expect(week.oneOffSlot).toBe("C-M");
    expect(paths(WED, [done(TUE, "C-M")]).oneOffSlot).toBe("C-L");
  });

  it("U4: strength comes first while the week has fewer than two, then cardio", () => {
    expect(paths(WED, [done(MON, "S-M")]).move).toEqual({ kind: "available", from: FRI, slot: "S-M" });
    // Friday would be strength by the template, but with two done it is cardio too (M4). The nearest wins.
    expect(paths(WED, [own(MON, "S-M"), own(MON, "S-L")]).move).toEqual({ kind: "available", from: THU, slot: "C-M" });
  });

  it("none_left: nothing can be moved to a Sunday", () => {
    expect(paths(SUN, [done(FRI, "S-M")])).toEqual({
      highlight: { path: "one_off" },
      move: { kind: "unavailable", reason: "none_left" },
      oneOffSlot: "C-M",
    });
  });

  // Mon S-I, Tue C-M, Wed C-M, Thu S-M, Sat C-I. On the unplanned Friday only Saturday is left.
  const beforeSaturday = {
    training_days: ["mon", "tue", "wed", "thu", "sat"],
    intense_days: ["mon", "sat"],
  } satisfies Partial<WeekTemplateAnswers>;

  it("none_legal: the only session left is strength, after strength yesterday (H1)", () => {
    // Mon S-I, Tue C-I, Wed C-M, Thu S-M, Sat C-M.
    const strengthLast = { ...beforeSaturday, intense_days: ["mon", "tue"] } satisfies Partial<WeekTemplateAnswers>;
    expect(plan([], strengthLast).thu).toEqual(slot("S-M"));
    // Thursday light strength is the week's first, so Saturday must hold the second (M6).
    expect(plan([own(THU, "S-L")], strengthLast).sat).toEqual(slot("S-M"));
    expect(paths(FRI, [own(THU, "S-L")], strengthLast)).toEqual({
      highlight: { path: "one_off" },
      move: { kind: "unavailable", reason: "none_legal" },
      oneOffSlot: "C-L",
    });
  });

  it("H2: an intense session is not offered the day after one of the same type", () => {
    const sessions = [done(MON, "S-I"), done(WED, "S-M"), own(THU, "C-I")];
    // The budget of two is spent as well, so Saturday is already moderate and stays on offer.
    expect(paths(FRI, sessions, beforeSaturday).move).toEqual({ kind: "available", from: SAT, slot: "C-M" });
    // With one of the two left, Saturday keeps C-I, which H2 rules out today.
    expect(paths(FRI, [own(MON, "S-M"), own(WED, "S-M"), own(THU, "C-I")], beforeSaturday)).toEqual({
      highlight: { path: "rest", reason: "after_intense" },
      move: { kind: "unavailable", reason: "none_legal" },
      oneOffSlot: "C-L",
    });
  });

  // Two strength sessions are done, so Saturday stays cardio, and one of the two intense sessions is left (H3).
  it.each<[string, RecordedSession[]]>([
    ["a day off", [done(MON, "S-I"), own(WED, "S-M")]],
    ["moderate cardio", [done(MON, "S-I"), own(WED, "S-M"), own(THU, "C-M")]],
    ["intense strength", [own(MON, "S-M"), own(THU, "S-I")]],
  ])("H2: intense cardio can be moved to the day after %s", (_yesterday, sessions) => {
    expect(paths(FRI, sessions, beforeSaturday).move).toEqual({ kind: "available", from: SAT, slot: "C-I" });
  });

  it("ignores a session dated today, such as a path already chosen", () => {
    const before = [done(MON, "C-M")];
    expect(paths(WED, [...before, moved(WED, "S-M", FRI)])).toEqual(paths(WED, before));
  });

  it("P6: a released day has no answer and offers the paths like any unplanned day", () => {
    const sessions = [done(MON, "C-M"), moved(WED, "S-M", FRI), done(THU, "C-M")];
    expect(plan(sessions).fri).toBeNull();
    // Saturday is the week's last chance for a second strength session (M6).
    expect(paths(FRI, sessions)).toEqual({
      highlight: { path: "move" },
      move: { kind: "available", from: SAT, slot: "S-I" },
      oneOffSlot: "C-L",
    });
  });

  it("P6: an own workout on a released day is off the plan", () => {
    // Tue S-I, Wed C-I, Thu C-M, Fri S-M, Sat C-M. The empty Tuesday and Wednesday keep the move out of the run.
    const profile = {
      training_days: ["tue", "wed", "thu", "fri", "sat"],
      intense_days: ["tue", "wed"],
    } satisfies Partial<WeekTemplateAnswers>;
    const sessions = [moved(MON, "S-M", FRI), own(THU, "C-I"), own(FRI, "C-M")];
    // M6 makes Saturday strength, and the run of two days with an intense session lowers it (M9).
    expect(plan(sessions, profile).sat).toEqual(slot("S-L"));
  });

  it("P6: a released day no longer counts as room for strength", () => {
    // Mon S-I, Tue C-M, Thu C-I, Fri C-M, Sat S-M. Monday and Tuesday were missed.
    const profile = { intense_days: ["mon", "thu"] } satisfies Partial<WeekTemplateAnswers>;
    const week = plan([moved(WED, "S-M", SAT)], profile);
    expect(week.sat).toBeNull();
    // Friday has to hold the second strength session (M6), light after the intense Thursday (M7).
    expect(week.fri).toEqual(slot("S-L"));
  });

  it("P6: a move releases its source day even if its own weekday is a training day by now", () => {
    const week = plan([moved(THU, "C-M", SAT)]);
    expect(week.thu).toEqual(slot("C-M"));
    expect(week.sat).toBeNull();
  });

  it("P6: the source day is planned again once the moved session is not recorded", () => {
    const before = [done(MON, "C-M")];
    expect(plan([...before, moved(WED, "S-M", FRI)]).fri).toBeNull();
    expect(plan(before).fri).toEqual(slot("S-M"));
    // An own workout replaces the move on that day and reshapes the week by itself: with no strength so far, Thursday
    // takes it (M6), so Friday is cardio (M3).
    const replaced = plan([...before, own(WED, "C-M")]);
    expect(replaced.thu).toEqual(slot("S-M"));
    expect(replaced.fri).toEqual(slot("C-M"));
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
    const complete = [...plannedDayCases, ...recomputeCases].filter((c) => c.input.history_complete);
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
