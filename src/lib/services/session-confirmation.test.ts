import { describe, expect, it } from "vitest";
import { slotToCatalogue, type Slot } from "@/lib/services/coaching-week";
import {
  askableDate,
  calendarDates,
  isLoggable,
  parseSessionAnswer,
  pastSessions,
  proposalOrigin,
  selectedDate,
  type PastSessionsInput,
  type ProposedDay,
} from "@/lib/services/session-confirmation";
import type { TodayWeek } from "@/types";

// Expected values come from D1-D5 and the marks table in context/changes/session-confirmation/plan.md.

// 14 December 2026 is a Monday.
const LAST_SATURDAY = "2026-12-12";
const MONDAY = "2026-12-14";
const TUESDAY = "2026-12-15";
const WEDNESDAY = "2026-12-16";

const WEEK: TodayWeek = {
  mon: { kind: "session", slot: "S-I" },
  tue: { kind: "session", slot: "C-I" },
  wed: { kind: "session", slot: "C-M" },
  thu: { kind: "session", slot: "S-M" },
  fri: { kind: "session", slot: "C-M" },
  sat: null,
  sun: null,
};

// Last week's plan differs from this week's on the weekend, so that using the wrong one would fail.
const LAST_WEEK_PLAN: TodayWeek = {
  ...WEEK,
  sat: { kind: "session", slot: "C-L" },
  sun: { kind: "session", slot: "S-M" },
};

const proposed = (local_date: string, slot: Slot, rest_reason: string | null = null): ProposedDay => ({
  local_date,
  ...slotToCatalogue(slot),
  rest_reason,
  origin: "planned",
  moved_from: null,
});
const own = (local_date: string, slot: Slot) => ({ local_date, ...slotToCatalogue(slot) });

// Wednesday, nothing opened yet, and a survey from before this week.
const past = (changes: Partial<PastSessionsInput> = {}) =>
  pastSessions({
    proposals: [],
    answers: [],
    ownWorkouts: [],
    week: WEEK,
    lastWeekPlan: LAST_WEEK_PLAN,
    today: WEDNESDAY,
    surveyDate: "2026-12-01",
    ...changes,
  });

describe("which day is asked about", () => {
  it.each<{ name: string; dates: string[]; today: string; expected: string | null }>([
    { name: "D1: the latest of two earlier days", dates: [MONDAY, TUESDAY], today: WEDNESDAY, expected: TUESDAY },
    { name: "D1: in any order", dates: [TUESDAY, MONDAY], today: WEDNESDAY, expected: TUESDAY },
    { name: "D2: not a day that was not opened", dates: [MONDAY], today: WEDNESDAY, expected: MONDAY },
    { name: "D3: not today", dates: [WEDNESDAY], today: WEDNESDAY, expected: null },
    { name: "D3: an earlier day rather than today", dates: [MONDAY, WEDNESDAY], today: WEDNESDAY, expected: MONDAY },
    { name: "a later day never counts", dates: ["2026-12-17"], today: WEDNESDAY, expected: null },
    { name: "D4: 6 days ago", dates: ["2026-12-10"], today: WEDNESDAY, expected: "2026-12-10" },
    { name: "D4: not 7 days ago", dates: ["2026-12-09"], today: WEDNESDAY, expected: null },
    { name: "D4: across Sunday to Monday", dates: [LAST_SATURDAY], today: MONDAY, expected: LAST_SATURDAY },
    { name: "nothing stored", dates: [], today: WEDNESDAY, expected: null },
  ])("$name", ({ dates, today, expected }) => {
    expect(askableDate(dates, [], today)).toBe(expected);
  });

  it.each<{ name: string; logged: string[]; expected: string | null }>([
    { name: "not the latest day when it has an own workout, nor an older one", logged: [TUESDAY], expected: null },
    { name: "the latest day when only an older day has an own workout", logged: [MONDAY], expected: TUESDAY },
    { name: "the latest day when only today has an own workout", logged: [WEDNESDAY], expected: TUESDAY },
  ])("$name", ({ logged, expected }) => {
    expect(askableDate([MONDAY, TUESDAY], logged, WEDNESDAY)).toBe(expected);
  });
});

describe("the previous session", () => {
  const proposals = [proposed(MONDAY, "S-I"), proposed(TUESDAY, "C-I")];

  it("is unanswered until there is an answer", () => {
    expect(past({ proposals }).previous).toEqual({ date: TUESDAY, weekday: "tue", slot: "C-I", happened: null });
  });

  it.each([true, false])(
    "D1, D5: stays the latest day once it is answered %s, and no older day follows",
    (happened) => {
      const { previous } = past({ proposals, answers: [{ local_date: TUESDAY, happened }] });
      expect(previous).toEqual({ date: TUESDAY, weekday: "tue", slot: "C-I", happened });
    },
  );

  it("D4: can belong to the week before, which has no marks", () => {
    const result = past({ proposals: [proposed(LAST_SATURDAY, "S-M")], today: MONDAY });
    expect(result).toEqual({
      previous: { date: LAST_SATURDAY, weekday: "sat", slot: "S-M", happened: null },
      marks: {},
      lastWeek: [
        { date: LAST_SATURDAY, weekday: "sat", slot: "S-M", mark: null },
        { date: "2026-12-13", weekday: "sun", slot: "S-M", mark: "no_session" },
      ],
      entries: [],
    });
  });

  it("is empty when that day has an own workout, even if it was answered", () => {
    const answers = [{ local_date: TUESDAY, happened: true }];
    expect(past({ proposals, answers, ownWorkouts: [own(TUESDAY, "C-L")] }).previous).toBeNull();
  });

  it("D3: is empty when only today is stored", () => {
    expect(past({ proposals: [proposed(WEDNESDAY, "C-M")] }).previous).toBeNull();
  });
});

describe("proposalOrigin", () => {
  it.each([
    ["planned", null, { origin: "planned" }],
    ["one_off", null, { origin: "one_off" }],
    ["moved", "2026-12-18", { origin: "moved", movedFrom: "2026-12-18" }],
    // The database refuses both of these.
    ["moved", null, { origin: "one_off" }],
    ["unknown", null, { origin: "planned" }],
  ])("reads %s with source day %s", (origin, moved_from, expected) => {
    expect(proposalOrigin({ origin, moved_from })).toEqual(expected);
  });
});

describe("marks in the week strip", () => {
  // Stored slots differ from the template, so that showing the template's slot would fail.
  const monday = proposed(MONDAY, "C-L");
  const tuesday = proposed(TUESDAY, "S-L");

  it("stored and answered yes: Done", () => {
    const { marks } = past({ proposals: [monday], answers: [{ local_date: MONDAY, happened: true }] });
    expect(marks.mon).toEqual({ slot: "C-L", mark: "done" });
  });

  it("stored and answered no: No session", () => {
    const { marks } = past({ proposals: [monday], answers: [{ local_date: MONDAY, happened: false }] });
    expect(marks.mon).toEqual({ slot: "C-L", mark: "no_session" });
  });

  it("stored, unanswered and still asked about: no mark", () => {
    expect(past({ proposals: [monday] }).marks.mon).toEqual({ slot: "C-L", mark: null });
  });

  it("stored, unanswered and replaced by a newer day: No session", () => {
    const { marks } = past({ proposals: [monday, tuesday] });
    expect(marks.mon).toEqual({ slot: "C-L", mark: "no_session" });
    expect(marks.tue).toEqual({ slot: "S-L", mark: null });
  });

  it("not opened, a training day after the survey: No session", () => {
    expect(past({ surveyDate: MONDAY }).marks.tue).toEqual({ slot: "C-I", mark: "no_session" });
  });

  it("not opened, a training day on the survey date itself: No session", () => {
    expect(past({ surveyDate: TUESDAY }).marks.tue).toEqual({ slot: "C-I", mark: "no_session" });
  });

  it("not opened, a training day before the survey: no mark", () => {
    expect(past({ surveyDate: TUESDAY }).marks.mon).toEqual({ slot: "S-I", mark: null });
  });

  it("not opened, not a training day: Rest without a mark", () => {
    expect(past({ week: { ...WEEK, tue: null } }).marks.tue).toEqual({ slot: null, mark: null });
  });

  it("a survey edit that makes a stored training day a rest day keeps the stored slot and answer", () => {
    const { marks } = past({
      proposals: [monday],
      answers: [{ local_date: MONDAY, happened: true }],
      week: { ...WEEK, mon: null },
      surveyDate: WEDNESDAY,
    });
    expect(marks.mon).toEqual({ slot: "C-L", mark: "done" });
  });

  // "What each day of the strip shows" in context/changes/week-reshaping/plan.md.
  it.each([
    ["an opened day", [monday], []],
    ["a day answered no", [monday], [{ local_date: MONDAY, happened: false }]],
    ["a day that was not opened", [], []],
  ])("an own workout on %s: the logged slot, Done", (_, proposals, answers) => {
    const { marks } = past({ proposals, answers, ownWorkouts: [own(MONDAY, "S-M")] });
    expect(marks.mon).toEqual({ slot: "S-M", mark: "done" });
  });

  it("an own workout today: the logged slot, Done", () => {
    expect(past({ ownWorkouts: [own(WEDNESDAY, "S-L")] }).marks.wed).toEqual({ slot: "S-L", mark: "done" });
  });

  const rest = proposed(MONDAY, "C-L", "off_plan_run_long");

  it.each([
    ["not answered", []],
    ["answered no", [{ local_date: MONDAY, happened: false }]],
  ])("advised rest, %s: Rest without a mark", (_, answers) => {
    expect(past({ proposals: [rest], answers }).marks.mon).toEqual({ slot: null, mark: null });
  });

  it("advised rest, but the light session was done: Done", () => {
    const { marks } = past({ proposals: [rest], answers: [{ local_date: MONDAY, happened: true }] });
    expect(marks.mon).toEqual({ slot: "C-L", mark: "done" });
  });

  // Wednesday was unplanned and Friday's session was moved to it, so the plan has no session on Friday.
  describe("a chosen path on a past day", () => {
    const chosen: ProposedDay = { ...proposed(WEDNESDAY, "S-M"), origin: "moved", moved_from: "2026-12-18" };
    const marksWith = (changes: Partial<PastSessionsInput>) =>
      past({ proposals: [chosen], week: { ...WEEK, wed: null, fri: null }, today: "2026-12-19", ...changes }).marks;

    it.each([
      ["answered yes", [{ local_date: WEDNESDAY, happened: true }], "done"],
      ["answered no", [{ local_date: WEDNESDAY, happened: false }], "no_session"],
      ["still asked about", [], null],
    ])("%s: its own slot with the usual mark", (_, answers, mark) => {
      expect(marksWith({ answers }).wed).toEqual({ slot: "S-M", mark });
    });

    it("unanswered and replaced by a newer day: No session", () => {
      const thursday = proposed("2026-12-17", "C-M");
      expect(marksWith({ proposals: [chosen, thursday] }).wed).toEqual({ slot: "S-M", mark: "no_session" });
    });

    it("D9: the released day shows Rest without a mark", () => {
      expect(marksWith({}).fri).toEqual({ slot: null, mark: null });
    });
  });

  it("covers only the days before today, back to Monday", () => {
    expect(Object.keys(past().marks)).toEqual(["mon", "tue"]);
    expect(Object.keys(past({ today: "2026-12-20" }).marks)).toEqual(["mon", "tue", "wed", "thu", "fri", "sat"]);
  });
});

// S-09, the owner's decisions in context/changes/clickable-week-calendar/plan.md (Addendum): Mon-Sun, plus the two
// days before today when they fall in last week.
describe("the calendar's days", () => {
  it.each([
    ["Monday: last Saturday and Sunday, then this week", MONDAY, "2026-12-12", 9],
    ["Tuesday: last Sunday, then this week", TUESDAY, "2026-12-13", 8],
    ["Wednesday: this week only", WEDNESDAY, MONDAY, 7],
    ["Sunday: this week only", "2026-12-20", MONDAY, 7],
  ])("%s", (_, today, first, length) => {
    const dates = calendarDates(today);
    expect(dates).toHaveLength(length);
    expect(dates[0]).toBe(first);
    expect(dates.at(-1)).toBe("2026-12-20");
    // One day after another, without a gap.
    for (const [index, date] of dates.entries()) {
      expect(date).toBe(new Date(Date.parse(`${first}T00:00:00Z`) + index * 86_400_000).toISOString().slice(0, 10));
    }
  });

  it.each(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"])(
    "every day shown up to today %s can be logged",
    (today) => {
      for (const date of calendarDates(today).filter((date) => date <= today)) {
        expect(isLoggable(date, today)).toBe(true);
      }
    },
  );
});

describe("the selected day", () => {
  it.each<{ name: string; day: string | null; today: string; expected: string }>([
    { name: "today", day: WEDNESDAY, today: WEDNESDAY, expected: WEDNESDAY },
    { name: "an earlier day of this week", day: MONDAY, today: WEDNESDAY, expected: MONDAY },
    { name: "six days back, on a Sunday", day: MONDAY, today: "2026-12-20", expected: MONDAY },
    {
      name: "not six days back, which is last week on a Wednesday",
      day: "2026-12-10",
      today: WEDNESDAY,
      expected: WEDNESDAY,
    },
    { name: "not seven days back", day: "2026-12-13", today: "2026-12-20", expected: "2026-12-20" },
    { name: "two days back in last week, on a Monday", day: LAST_SATURDAY, today: MONDAY, expected: LAST_SATURDAY },
    { name: "not three days back in last week, on a Monday", day: "2026-12-11", today: MONDAY, expected: MONDAY },
    { name: "not two days back in last week, on a Tuesday", day: LAST_SATURDAY, today: TUESDAY, expected: TUESDAY },
    { name: "a later day of this week", day: "2026-12-17", today: WEDNESDAY, expected: "2026-12-17" },
    { name: "this Sunday", day: "2026-12-20", today: WEDNESDAY, expected: "2026-12-20" },
    { name: "not next week's Monday", day: "2026-12-21", today: WEDNESDAY, expected: WEDNESDAY },
    { name: "no parameter", day: null, today: WEDNESDAY, expected: WEDNESDAY },
    { name: "an empty parameter", day: "", today: WEDNESDAY, expected: WEDNESDAY },
    { name: "a time after the date", day: `${MONDAY}T00:00:00Z`, today: WEDNESDAY, expected: WEDNESDAY },
    { name: "a space before the date", day: ` ${MONDAY}`, today: WEDNESDAY, expected: WEDNESDAY },
    { name: "another date format", day: "14-12-2026", today: WEDNESDAY, expected: WEDNESDAY },
    { name: "markup", day: "<b>x</b>", today: WEDNESDAY, expected: WEDNESDAY },
  ])("$name", ({ day, today, expected }) => {
    expect(selectedDate(day, today)).toBe(expected);
  });
});

describe("last week's days in the calendar", () => {
  const SUNDAY = "2026-12-13";

  it("on a Monday: Saturday and Sunday, by the strip's rules", () => {
    const { lastWeek } = past({
      today: MONDAY,
      proposals: [proposed(LAST_SATURDAY, "S-L")],
      answers: [{ local_date: LAST_SATURDAY, happened: true }],
    });
    expect(lastWeek).toEqual([
      { date: LAST_SATURDAY, weekday: "sat", slot: "S-L", mark: "done" },
      // Never opened: last week's plan, not this week's rest.
      { date: SUNDAY, weekday: "sun", slot: "S-M", mark: "no_session" },
    ]);
  });

  it("on a Tuesday: Sunday only, with its own workout", () => {
    const { lastWeek } = past({ today: TUESDAY, ownWorkouts: [own(SUNDAY, "C-I")] });
    expect(lastWeek).toEqual([{ date: SUNDAY, weekday: "sun", slot: "C-I", mark: "done" }]);
  });

  it("a day before the survey has no mark", () => {
    const { lastWeek } = past({ today: TUESDAY, surveyDate: MONDAY });
    expect(lastWeek).toEqual([{ date: SUNDAY, weekday: "sun", slot: "S-M", mark: null }]);
  });

  it("a rest day of last week's plan: Rest without a mark", () => {
    const { lastWeek } = past({ today: TUESDAY, lastWeekPlan: { ...LAST_WEEK_PLAN, sun: null } });
    expect(lastWeek).toEqual([{ date: SUNDAY, weekday: "sun", slot: null, mark: null }]);
  });

  it("none from Wednesday on", () => {
    expect(past().lastWeek).toEqual([]);
    expect(past({ today: "2026-12-20" }).lastWeek).toEqual([]);
  });
});

describe("logged workouts that can be removed", () => {
  it("D2: today and the 6 days before it, newest first", () => {
    const ownWorkouts = [own("2026-12-09", "C-L"), own("2026-12-10", "S-M"), own(WEDNESDAY, "C-I"), own(MONDAY, "S-L")];
    expect(past({ ownWorkouts }).entries).toEqual([
      { date: WEDNESDAY, weekday: "wed", slot: "C-I" },
      { date: MONDAY, weekday: "mon", slot: "S-L" },
      { date: "2026-12-10", weekday: "thu", slot: "S-M" },
    ]);
  });
});

describe("parseSessionAnswer", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };

  it.each([
    ["true", true],
    ["false", false],
  ])("accepts %s", (happened, expected) => {
    expect(parseSessionAnswer(form({ local_date: TUESDAY, happened }))).toEqual({
      local_date: TUESDAY,
      happened: expected,
    });
  });

  it.each(["", "yesterday", "15-12-2026", "2026-13-01", "2026-02-30", `${TUESDAY}T00:00:00Z`])(
    "refuses the date %j",
    (local_date) => {
      expect(parseSessionAnswer(form({ local_date, happened: "true" }))).toBeNull();
    },
  );

  it.each(["", "yes", "TRUE", "1"])("refuses the answer %j", (happened) => {
    expect(parseSessionAnswer(form({ local_date: TUESDAY, happened }))).toBeNull();
  });

  it("refuses a missing field", () => {
    expect(parseSessionAnswer(form({ happened: "true" }))).toBeNull();
    expect(parseSessionAnswer(form({ local_date: TUESDAY }))).toBeNull();
  });
});
