import { describe, expect, it } from "vitest";
import { parseOwnWorkoutChange } from "@/lib/services/own-workout";
import { isLoggable } from "@/lib/services/session-confirmation";

// Expected values come from D2 and the endpoint contract in context/changes/week-reshaping/plan.md.

const WEDNESDAY = "2026-12-16";

describe("the log window", () => {
  it.each([
    ["today", "2026-12-16", true],
    ["yesterday", "2026-12-15", true],
    ["6 days ago", "2026-12-10", true],
    ["7 days ago", "2026-12-09", false],
    ["tomorrow", "2026-12-17", false],
  ])("%s", (_, date, expected) => {
    expect(isLoggable(date, WEDNESDAY)).toBe(expected);
  });
});

describe("parseOwnWorkoutChange", () => {
  const VALID = { action: "save", local_date: WEDNESDAY, type: "strength", intensity: "moderate" };
  const parse = (fields: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return parseOwnWorkoutChange(form);
  };
  const without = (name: string) => Object.fromEntries(Object.entries(VALID).filter(([key]) => key !== name));

  it.each(["cardio", "strength"])("accepts the type %s at every intensity", (type) => {
    for (const intensity of ["light", "moderate", "intense"]) {
      expect(parse({ ...VALID, type, intensity })).toEqual({
        action: "save",
        workout: { local_date: WEDNESDAY, type, intensity },
      });
    }
  });

  it("needs only the date for a removal", () => {
    expect(parse({ action: "remove", local_date: WEDNESDAY })).toEqual({ action: "remove", local_date: WEDNESDAY });
  });

  it.each([
    ["action", "delete"],
    ["action", ""],
    ["local_date", "2026-02-30"],
    ["local_date", "16-12-2026"],
    ["local_date", ""],
    ["type", "yoga"],
    ["type", "Cardio"],
    ["intensity", "hard"],
    ["intensity", ""],
  ])("refuses %s = %j", (name, value) => {
    expect(parse({ ...VALID, [name]: value })).toBeNull();
  });

  it.each(["action", "local_date", "type", "intensity"])("refuses a missing %s", (name) => {
    expect(parse(without(name))).toBeNull();
  });

  it("refuses an invalid date for a removal", () => {
    expect(parse({ action: "remove", local_date: "2026-02-30" })).toBeNull();
  });
});
