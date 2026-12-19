import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  catalogueToSlot,
  slotToCatalogue,
  weekTemplate,
  type Slot,
  type WeekSlot,
  type WeekTemplateAnswers,
} from "@/lib/services/coaching-week";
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

// T6/T7: every 5-day training choice x every pair of intense days, ungated (regular profile, B = 2, no caps).
describe("weekTemplate T7 over all 210 choices", () => {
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
