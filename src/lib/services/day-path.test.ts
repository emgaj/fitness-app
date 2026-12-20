import { describe, expect, it } from "vitest";
import { parseDayPathChange } from "@/lib/services/day-path";

// Expected values come from the endpoint contract in context/changes/unplanned-day-paths/plan.md. What the service
// accepts and stores is tested through the endpoint: src/pages/api/_day-path.test.ts.

const WEDNESDAY = "2026-12-16";
const THURSDAY = "2026-12-17";

const MOVE = { action: "move", local_date: WEDNESDAY, slot: "S-M", moved_from: THURSDAY };
const ONE_OFF = { action: "one_off", local_date: WEDNESDAY, slot: "C-L" };
const UNDO = { action: "undo", local_date: WEDNESDAY };

function parse(fields: Record<string, string | Blob>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return parseDayPathChange(form);
}

describe("parseDayPathChange", () => {
  it.each([MOVE, ONE_OFF, UNDO])("accepts a complete $action", (fields) => {
    expect(parse(fields)).toEqual(fields);
  });

  it.each(["C-L", "C-M", "C-I", "S-L", "S-M", "S-I"])("accepts the slot %s", (slot) => {
    expect(parse({ ...ONE_OFF, slot })).toEqual({ ...ONE_OFF, slot });
  });

  it.each([
    ["action", "rest"],
    ["action", ""],
    ["local_date", "2026-02-30"],
    ["local_date", "16-12-2026"],
    ["local_date", ""],
    ["slot", "X-M"],
    ["slot", "S-H"],
    ["slot", "s-m"],
    ["slot", "S-M "],
    ["slot", ""],
    ["moved_from", "2026-02-30"],
    ["moved_from", "thu"],
    ["moved_from", ""],
  ])("refuses %s = %j", (name, value) => {
    expect(parse({ ...MOVE, [name]: value })).toBeNull();
  });

  it.each([MOVE, ONE_OFF, UNDO])("refuses a $action with any of its fields missing", (fields) => {
    for (const name of Object.keys(fields)) {
      const incomplete = Object.fromEntries(Object.entries(fields).filter(([key]) => key !== name));
      expect(parse(incomplete), `without ${name}`).toBeNull();
    }
  });

  it.each([
    ["a source day for an extra session", { ...ONE_OFF, moved_from: THURSDAY }],
    ["a source day for an undo", { ...UNDO, moved_from: THURSDAY }],
    ["a slot for an undo", { ...UNDO, slot: "S-M" }],
    ["an invalid date for an undo", { ...UNDO, local_date: "2026-02-30" }],
  ])("refuses %s", (_, fields) => {
    expect(parse(fields)).toBeNull();
  });

  it.each(["action", "local_date", "slot", "moved_from"])("refuses a file as %s", (name) => {
    expect(parse({ ...MOVE, [name]: new Blob(["S-M"]) })).toBeNull();
  });
});
