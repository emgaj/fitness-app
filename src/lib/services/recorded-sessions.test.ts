import { describe, expect, it } from "vitest";
import { slotToCatalogue, type Slot } from "@/lib/services/coaching-week";
import type { ProposedDay } from "@/lib/services/session-confirmation";
import { recordedHistory, type RecordedHistoryInput } from "@/lib/services/recorded-sessions";

// Expected values come from D3, D7 and D9 in context/changes/week-reshaping/plan.md, and for chosen paths from D1, D2,
// D5 and D6 in context/changes/unplanned-day-paths/plan.md.

const MONDAY = "2026-12-14";
const TUESDAY = "2026-12-15";
const TODAY = "2026-12-16";
const TOMORROW = "2026-12-17";

const on = (local_date: string, slot: Slot): ProposedDay => ({
  local_date,
  ...slotToCatalogue(slot),
  rest_reason: null,
  origin: "planned",
  moved_from: null,
});
const history = (input: Partial<RecordedHistoryInput>) =>
  recordedHistory({ proposals: [], answers: [], ownWorkouts: [], today: TODAY, ...input });

describe("recordedHistory", () => {
  it("a yes is a planned session with the stored proposal's slot", () => {
    expect(history({ proposals: [on(MONDAY, "S-I")], answers: [{ local_date: MONDAY, happened: true }] })).toEqual({
      sessions: [{ date: MONDAY, slot: "S-I", origin: "planned" }],
      declined: [],
      sessionDates: [MONDAY],
    });
  });

  it("a yes without its proposal counts only as a date", () => {
    expect(history({ answers: [{ local_date: "2026-10-05", happened: true }] })).toEqual({
      sessions: [],
      declined: [],
      sessionDates: ["2026-10-05"],
    });
  });

  it("a no is a declined day", () => {
    expect(history({ proposals: [on(MONDAY, "S-I")], answers: [{ local_date: MONDAY, happened: false }] })).toEqual({
      sessions: [],
      declined: [MONDAY],
      sessionDates: [],
    });
  });

  it("P8: the day still being asked about counts as done, but not as a date for the week number", () => {
    expect(history({ proposals: [on(MONDAY, "S-I"), on(TUESDAY, "C-I"), on(TODAY, "C-M")] })).toEqual({
      sessions: [{ date: TUESDAY, slot: "C-I", origin: "planned" }],
      declined: [],
      sessionDates: [],
    });
  });

  it.each([
    ["too old to be asked about", { proposals: [on("2026-12-09", "S-I")] }],
    ["an advised rest", { proposals: [{ ...on(TUESDAY, "C-L"), rest_reason: "off_plan_run_long" }] }],
  ])("an unanswered proposal that is %s gives nothing", (_, input) => {
    expect(history(input)).toEqual({ sessions: [], declined: [], sessionDates: [] });
  });

  it.each([true, false])("an own workout replaces the answer %s for that day", (happened) => {
    expect(
      history({
        proposals: [on(MONDAY, "S-I")],
        answers: [{ local_date: MONDAY, happened }],
        ownWorkouts: [on(MONDAY, "C-L")],
      }),
    ).toEqual({ sessions: [{ date: MONDAY, slot: "C-L", origin: "own" }], declined: [], sessionDates: [MONDAY] });
  });

  it("keeps today and ignores later days", () => {
    expect(
      history({
        proposals: [on(TOMORROW, "S-I")],
        answers: [
          { local_date: TOMORROW, happened: true },
          { local_date: "2026-12-18", happened: false },
        ],
        ownWorkouts: [on(TUESDAY, "C-M"), on(TODAY, "S-L"), on(TOMORROW, "C-I")],
      }),
    ).toEqual({
      sessions: [
        { date: TUESDAY, slot: "C-M", origin: "own" },
        { date: TODAY, slot: "S-L", origin: "own" },
      ],
      declined: [],
      sessionDates: [TUESDAY, TODAY],
    });
  });
});

describe("chosen paths", () => {
  const FRIDAY = "2026-12-18";
  const moved = (date: string): ProposedDay => ({ ...on(date, "S-M"), origin: "moved", moved_from: FRIDAY });
  const oneOff = (date: string): ProposedDay => ({ ...on(date, "S-M"), origin: "one_off" });

  describe.each([
    ["a move", moved, { origin: "moved", movedFrom: FRIDAY }],
    ["an extra session", oneOff, { origin: "one_off" }],
  ])("%s", (_, chosen, origin) => {
    it("keeps its origin when confirmed, and counts for the week number", () => {
      expect(history({ proposals: [chosen(MONDAY)], answers: [{ local_date: MONDAY, happened: true }] })).toEqual({
        sessions: [{ date: MONDAY, slot: "S-M", ...origin }],
        declined: [],
        sessionDates: [MONDAY],
      });
    });

    it("D1: keeps its origin while it is asked about, and does not count for the week number", () => {
      expect(history({ proposals: [chosen(TUESDAY)] })).toEqual({
        sessions: [{ date: TUESDAY, slot: "S-M", ...origin }],
        declined: [],
        sessionDates: [],
      });
    });

    it("D1: counts as done today once it is named, and does not count for the week number", () => {
      const proposals = [chosen(TODAY)];
      expect(history({ proposals })).toEqual({ sessions: [], declined: [], sessionDates: [] });
      expect(history({ proposals, chosenToday: proposals[0] })).toEqual({
        sessions: [{ date: TODAY, slot: "S-M", ...origin }],
        declined: [],
        sessionDates: [],
      });
    });

    it("D2: a no takes it out", () => {
      expect(history({ proposals: [chosen(TUESDAY)], answers: [{ local_date: TUESDAY, happened: false }] })).toEqual({
        sessions: [],
        declined: [TUESDAY],
        sessionDates: [],
      });
    });

    it("D5: it is not recorded once a newer day is asked about", () => {
      expect(history({ proposals: [chosen(MONDAY), on(TUESDAY, "C-I")] }).sessions).toEqual([
        { date: TUESDAY, slot: "C-I", origin: "planned" },
      ]);
    });

    it.each([TUESDAY, TODAY])("D6: an own workout on the same day (%s) replaces it", (date) => {
      const row = chosen(date);
      expect(
        history({ proposals: [row], ownWorkouts: [on(date, "C-L")], chosenToday: date === TODAY ? row : null }),
      ).toEqual({ sessions: [{ date, slot: "C-L", origin: "own" }], declined: [], sessionDates: [date] });
    });
  });

  it("today's chosen session is not counted twice when it is already answered", () => {
    const row = moved(TODAY);
    const answers = [{ local_date: TODAY, happened: true }];
    expect(history({ proposals: [row], answers, chosenToday: row }).sessions).toHaveLength(1);
  });
});
