import { describe, expect, it } from "vitest";
import type { Tables } from "@/db/database.types";
import { slotToCatalogue, type RestReason, type Slot } from "@/lib/services/coaching-week";
import {
  createFakeSupabase,
  failure,
  inserted,
  networkFailure,
  rows,
  singleRow,
  updated,
  type FakeRoutes,
  type RecordedRequest,
} from "@/lib/services/testing/fake-supabase";
import { getToday, type DayProposalRow } from "@/lib/services/todays-pick";
import type { TodayResult } from "@/types";

const USER_ID = "user-1";

// 16 December 2026 is a Wednesday.
const TODAY = "2026-12-16";
const YESTERDAY = "2026-12-15";
const NOW = new Date(`${TODAY}T08:00:00.000Z`);

// The answers of case WE-1 in coaching-week-fixtures.json, and the week the spec expects for them.
const profile: Partial<Tables<"profiles">> = {
  goal: "weight_loss",
  activity_last_month: "5_plus",
  cardio_experience: "regular_6m_plus",
  strength_experience: "regular_6m_plus",
  training_days: ["mon", "tue", "wed", "thu", "fri"],
  intense_days: ["mon", "tue"],
  session_minutes: "45",
  impact_allowed: false,
  preferred_trainers: ["no_preference"],
  timezone: "Europe/Warsaw",
  survey_completed_at: "2026-12-01T08:00:00+00:00",
};
const WEEK = {
  mon: { kind: "session", slot: "S-I" },
  tue: { kind: "session", slot: "C-I" },
  wed: { kind: "session", slot: "C-M" },
  thu: { kind: "session", slot: "S-M" },
  fri: { kind: "session", slot: "C-M" },
  sat: null,
  sun: null,
};

const video = (id: string, slot: Slot, overrides: Partial<Tables<"videos">> = {}) => ({
  id,
  trainer_id: "trainer-a",
  title: `Video ${id}`,
  url: `https://example.com/${id}`,
  duration_minutes: 30,
  ...slotToCatalogue(slot),
  high_impact: false,
  is_active: true,
  trainers: { display_name: "Trainer A" },
  ...overrides,
});

const CATALOGUE = [
  // Both would rank first by id if the service proposed them.
  video("a-retired", "C-M", { is_active: false }),
  video("a-high-impact", "C-M", { high_impact: true }),
  ...(["C-L", "C-I", "C-M", "S-I", "S-M"] as const).flatMap((slot) =>
    [1, 2, 3, 4].map((n) => video(`${slot}-${n}`, slot)),
  ),
];

const dayRow = (
  local_date: string,
  slot: Slot,
  [pick, alt1 = null, alt2 = null]: [string, (string | null)?, (string | null)?],
  rest_reason: RestReason | null = null,
): DayProposalRow => ({
  local_date,
  ...slotToCatalogue(slot),
  rest_reason,
  pick_video_id: pick,
  alt_1_video_id: alt1,
  alt_2_video_id: alt2,
  generated_at: `${local_date}T06:00:00+00:00`,
});

const isWrite = (request: RecordedRequest) => request.method !== "GET";

// The read-back when no other tab interferes: the row this request wrote.
const writtenRow = (requests: readonly RecordedRequest[]) => singleRow(requests.findLast(isWrite)?.body as object);

// A first open of the day: no row yet.
const CREATE: FakeRoutes = {
  "GET profiles": [singleRow(profile)],
  "GET videos": [rows(CATALOGUE)],
  "GET day_proposals": [rows([]), writtenRow],
  "GET session_confirmations": [rows([])],
  "GET own_workouts": [rows([])],
  "POST day_proposals": [inserted],
};

// The survey was saved after today's row was generated (Q10).
const STALE_ROW = dayRow(TODAY, "C-M", ["C-M-4", "C-M-3", "C-M-2"]);
const REBUILD: FakeRoutes = {
  "GET profiles": [singleRow({ ...profile, survey_completed_at: `${TODAY}T07:00:00+00:00` })],
  "GET videos": [rows(CATALOGUE)],
  "GET day_proposals": [rows([STALE_ROW]), writtenRow],
  "GET session_confirmations": [rows([])],
  "GET own_workouts": [rows([])],
  "PATCH day_proposals": [updated],
};

// A rest day, 19 December 2026. The catalogue is not read.
const SATURDAY = new Date("2026-12-19T08:00:00Z");
const REST: FakeRoutes = {
  "GET profiles": [singleRow(profile)],
  "GET day_proposals": [rows([])],
  "GET session_confirmations": [rows([])],
  "GET own_workouts": [rows([])],
};
const REST_READS = ["GET profiles", "GET day_proposals", "GET session_confirmations", "GET own_workouts"];

async function open(routes: FakeRoutes, now = NOW) {
  const { client, requests, unexpected } = createFakeSupabase(routes);
  const result = await getToday(client, USER_ID, now);
  expect(unexpected).toEqual([]);
  return { result, requests, sent: requests.map(({ route }) => route), writes: requests.filter(isWrite) };
}

function trainingDay(result: TodayResult) {
  if (result.kind !== "training_day") throw new Error(`expected a training day, got ${result.kind}`);
  return { ...result, ids: [result.pick, ...result.alternatives].map(({ id }) => id) };
}

const READS = ["GET profiles", "GET videos", "GET day_proposals", "GET session_confirmations", "GET own_workouts"];

describe("risk #1: every failure is an explicit error", () => {
  // `sent` shows that the request under test was reached, and that nothing followed it.
  it.each<{ name: string; routes: FakeRoutes; sent: string[] }>([
    {
      name: "the profile read fails",
      routes: { "GET profiles": [failure()] },
      sent: ["GET profiles"],
    },
    {
      name: "the profile row is missing",
      routes: { "GET profiles": [singleRow(null)] },
      sent: ["GET profiles"],
    },
    {
      name: "the videos read fails",
      routes: { ...CREATE, "GET videos": [failure()] },
      sent: READS,
    },
    {
      name: "the history read fails",
      routes: { ...CREATE, "GET day_proposals": [failure()] },
      sent: READS,
    },
    {
      name: "no video matches the slot",
      routes: { ...CREATE, "GET videos": [rows(CATALOGUE.filter(({ type }) => type === "strength"))] },
      sent: READS,
    },
    {
      name: "the insert fails",
      routes: { ...CREATE, "POST day_proposals": [failure()] },
      sent: [...READS, "POST day_proposals"],
    },
    {
      name: "the update fails",
      routes: { ...REBUILD, "PATCH day_proposals": [failure()] },
      sent: [...READS, "PATCH day_proposals"],
    },
    {
      name: "the read-back fails",
      routes: { ...CREATE, "GET day_proposals": [rows([]), failure()] },
      sent: [...READS, "POST day_proposals", "GET day_proposals"],
    },
  ])("$name", async ({ routes, sent }) => {
    const opened = await open(routes);
    expect(opened.result).toEqual({ kind: "error" });
    expect(opened.sent).toEqual(sent);
  });
});

describe("risk #1: no data does not mean a rest day", () => {
  it.each<{ name: string; routes: FakeRoutes; kind: TodayResult["kind"] }>([
    { name: "empty profile", routes: { "GET profiles": [singleRow(null)] }, kind: "error" },
    { name: "empty catalogue", routes: { ...CREATE, "GET videos": [rows([])] }, kind: "error" },
    { name: "empty history", routes: CREATE, kind: "training_day" },
    { name: "failed profile read", routes: { "GET profiles": [failure()] }, kind: "error" },
    { name: "failed catalogue read", routes: { ...CREATE, "GET videos": [failure()] }, kind: "error" },
    { name: "failed history read", routes: { ...CREATE, "GET day_proposals": [failure()] }, kind: "error" },
  ])("$name gives $kind", async ({ routes, kind }) => {
    const { result } = await open(routes);
    expect(result.kind).toBe(kind);
  });
});

describe("days without a proposal", () => {
  it("asks for the survey when it is unfinished, and reads nothing else", async () => {
    const { result, sent } = await open({ "GET profiles": [singleRow({ ...profile, survey_completed_at: null })] });
    expect(result).toEqual({ kind: "survey_incomplete" });
    expect(sent).toEqual(["GET profiles"]);
  });

  it("Q7: names the next planned day on a rest day, even while the catalogue is failing", async () => {
    const { result, sent } = await open({ ...REST, "GET videos": [failure()] }, SATURDAY);
    expect(result).toEqual({
      kind: "rest_day",
      date: "2026-12-19",
      next: { weekday: "mon", slot: "S-I" },
      week: WEEK,
      // Nothing was opened this week, and the survey is older than the week.
      past: {
        kind: "loaded",
        previous: null,
        marks: {
          mon: { slot: "S-I", mark: "no_session" },
          tue: { slot: "C-I", mark: "no_session" },
          wed: { slot: "C-M", mark: "no_session" },
          thu: { slot: "S-M", mark: "no_session" },
          fri: { slot: "C-M", mark: "no_session" },
        },
        entries: [],
      },
    });
    // No catalogue request, and nothing written.
    expect(sent).toEqual(REST_READS);
  });
});

describe("risk #4: create, keep and rebuild", () => {
  it("Q1: reads this person's profile and recent rows, then saves today's proposals", async () => {
    const { result, requests, sent, writes } = await open(CREATE);

    expect(trainingDay(result)).toMatchObject({
      date: TODAY,
      slot: "C-M",
      week: WEEK,
      ids: ["C-M-1", "C-M-2", "C-M-3"],
    });
    expect(sent).toEqual([...READS, "POST day_proposals", "GET day_proposals"]);

    const [profileRead, , historyRead, , , insert, readBack] = requests;
    expect(profileRead.url.searchParams.get("id")).toBe(`eq.${USER_ID}`);
    expect(historyRead.url.searchParams.get("user_id")).toBe(`eq.${USER_ID}`);
    // 28 days back, up to and including today.
    expect(historyRead.url.searchParams.getAll("local_date")).toEqual(["gte.2026-11-18", `lte.${TODAY}`]);

    expect(writes).toEqual([insert]);
    expect(insert.body).toEqual({
      user_id: USER_ID,
      local_date: TODAY,
      type: "cardio",
      intensity: "moderate",
      rest_reason: null,
      pick_video_id: "C-M-1",
      alt_1_video_id: "C-M-2",
      alt_2_video_id: "C-M-3",
      generated_at: NOW.toISOString(),
    });
    // A second tab that already created the row wins.
    expect(insert.headers.get("Prefer")).toContain("resolution=ignore-duplicates");
    expect(insert.url.searchParams.get("on_conflict")).toBe("user_id,local_date");

    expect(readBack.url.searchParams.get("user_id")).toBe(`eq.${USER_ID}`);
    expect(readBack.url.searchParams.get("local_date")).toBe(`eq.${TODAY}`);
  });

  it("Q1: keeps a fresh row and writes nothing", async () => {
    // Not the order a new ranking would give.
    const stored = dayRow(TODAY, "C-M", ["C-M-4", "C-M-1", "C-M-3"]);
    const { result, sent } = await open({ ...CREATE, "GET day_proposals": [rows([stored])] });
    expect(trainingDay(result).ids).toEqual(["C-M-4", "C-M-1", "C-M-3"]);
    expect(sent).toEqual(READS);
  });

  it("Q10: rebuilds only the row it read", async () => {
    const { result, writes } = await open(REBUILD);
    expect(trainingDay(result).ids).toEqual(["C-M-1", "C-M-2", "C-M-3"]);

    expect(writes).toHaveLength(1);
    const [update] = writes;
    expect(update.route).toBe("PATCH day_proposals");
    expect(Object.fromEntries(update.url.searchParams)).toEqual({
      user_id: `eq.${USER_ID}`,
      local_date: `eq.${TODAY}`,
      generated_at: `eq.${STALE_ROW.generated_at}`,
    });
    expect(update.body).toEqual({
      type: "cardio",
      intensity: "moderate",
      rest_reason: null,
      pick_video_id: "C-M-1",
      alt_1_video_id: "C-M-2",
      alt_2_video_id: "C-M-3",
      generated_at: NOW.toISOString(),
    });
  });

  it("Q5: never repeats yesterday's pick, but may offer yesterday's alternatives", async () => {
    const yesterday = dayRow(YESTERDAY, "C-M", ["C-M-1", "C-M-2", "C-M-3"]);
    const { result } = await open({
      ...CREATE,
      "GET day_proposals": [rows([yesterday]), writtenRow],
      // The stored session differs from the plan, so it must not count as done here (P8).
      "GET session_confirmations": [rows([answered(YESTERDAY, false)])],
    });
    // C-M-4 was never proposed, so it ranks first (Q6).
    expect(trainingDay(result).ids).toEqual(["C-M-4", "C-M-2", "C-M-3"]);
  });

  it.each<[string, Slot]>([
    ["2026-12-14", "S-I"],
    ["2026-12-15", "C-I"],
    ["2026-12-16", "C-M"],
    ["2026-12-17", "S-M"],
    ["2026-12-18", "C-M"],
  ])("on %s every proposed video matches the label %s", async (date, slot) => {
    const { result } = await open(CREATE, new Date(`${date}T08:00:00Z`));
    const day = trainingDay(result);
    expect(day.slot).toBe(slot);
    expect(day.ids).toHaveLength(3);
    for (const id of day.ids) {
      expect(CATALOGUE.find((candidate) => candidate.id === id)).toMatchObject(slotToCatalogue(slot));
    }
  });

  it("Q2: uses the local date of the stored time zone", async () => {
    // Already Thursday in Warsaw, still Wednesday in New York.
    const now = new Date("2026-12-16T23:30:00Z");
    const openIn = async (timezone: string) => {
      const { result, writes } = await open({ ...CREATE, "GET profiles": [singleRow({ ...profile, timezone })] }, now);
      expect(writes[0].body).toMatchObject({ local_date: trainingDay(result).date });
      return trainingDay(result);
    };
    expect(await openIn("Europe/Warsaw")).toMatchObject({ date: "2026-12-17", slot: "S-M" });
    expect(await openIn("America/New_York")).toMatchObject({ date: "2026-12-16", slot: "C-M" });
  });
});

describe("risk #4: another tab stored today's row first", () => {
  it("shows the stored videos when the slot is the same", async () => {
    const stored = dayRow(TODAY, "C-M", ["C-M-4", "C-M-2"]);
    const { result } = await open({ ...CREATE, "GET day_proposals": [rows([]), singleRow(stored)] });
    expect(trainingDay(result)).toMatchObject({ slot: "C-M", ids: ["C-M-4", "C-M-2"] });
  });

  it("returns an error when the stored row advises rest and this request does not", async () => {
    const stored = dayRow(TODAY, "C-M", ["C-M-1"], "off_plan_run_long");
    const { result, requests } = await open({ ...CREATE, "GET day_proposals": [rows([]), singleRow(stored)] });
    expect(result).toEqual({ kind: "error" });
    expect(requests.at(-1)?.url.searchParams.get("select")?.split(",")).toContain("rest_reason");
  });

  it.each<[string, Slot]>([
    ["type", "S-M"],
    ["intensity", "C-I"],
  ])("returns an error when the stored %s is different, so the label never contradicts the videos", async (_, slot) => {
    const stored = dayRow(TODAY, slot, [`${slot}-1`, `${slot}-2`, `${slot}-3`]);
    const { result, requests } = await open({ ...CREATE, "GET day_proposals": [rows([]), singleRow(stored)] });
    expect(result).toEqual({ kind: "error" });
    // The fake returns whole rows, so check that the read-back asks for the slot.
    const columns = requests.at(-1)?.url.searchParams.get("select")?.split(",");
    expect(columns).toEqual(expect.arrayContaining(["type", "intensity"]));
  });
});

describe("S-03: past sessions", () => {
  const pastOf = (result: TodayResult) => {
    if (!("past" in result)) throw new Error(`no past in ${result.kind}`);
    return result.past;
  };

  it("gives the previous session and the marks on a training day", async () => {
    const { result, requests } = await open({
      ...CREATE,
      "GET day_proposals": [
        rows([
          // Outside the 6 days, but inside the 28-day history.
          dayRow("2026-12-08", "S-M", ["S-M-1"]),
          dayRow("2026-12-14", "S-I", ["S-I-1"]),
          dayRow(YESTERDAY, "C-I", ["C-I-1"]),
        ]),
        writtenRow,
      ],
      "GET session_confirmations": [rows([{ local_date: "2026-12-14", happened: true }])],
    });
    expect(trainingDay(result).ids).toEqual(["C-M-1", "C-M-2", "C-M-3"]);
    expect(pastOf(result)).toEqual({
      kind: "loaded",
      previous: { date: YESTERDAY, weekday: "tue", slot: "C-I", happened: null },
      marks: { mon: { slot: "S-I", mark: "done" }, tue: { slot: "C-I", mark: null } },
      entries: [],
    });

    const answersRead = requests[3];
    expect(answersRead.route).toBe("GET session_confirmations");
    expect(answersRead.url.searchParams.get("user_id")).toBe(`eq.${USER_ID}`);
    expect(answersRead.url.searchParams.getAll("local_date")).toEqual([`lte.${TODAY}`]);
    expect(answersRead.url.searchParams.get("order")).toBe("local_date.desc");
  });

  it("gives the previous session and the marks on a rest day, from this person's rows only", async () => {
    const { result, requests, sent } = await open(
      {
        ...REST,
        "GET day_proposals": [rows([dayRow("2026-12-18", "C-M", ["C-M-1"])])],
        "GET session_confirmations": [rows([{ local_date: "2026-12-18", happened: false }])],
      },
      SATURDAY,
    );
    expect(pastOf(result)).toMatchObject({
      kind: "loaded",
      previous: { date: "2026-12-18", weekday: "fri", slot: "C-M", happened: false },
      marks: { fri: { slot: "C-M", mark: "no_session" } },
    });
    expect(sent).toEqual(REST_READS);
    for (const { url } of requests.slice(1)) {
      expect(url.searchParams.get("user_id")).toBe(`eq.${USER_ID}`);
      expect(url.searchParams.getAll("local_date")).toContain("lte.2026-12-19");
    }
  });

  it("uses the local date of the survey in the stored time zone", async () => {
    // Already Tuesday in Warsaw, still Monday in UTC.
    const surveyed = { ...profile, survey_completed_at: "2026-12-14T23:30:00+00:00" };
    const { result } = await open({ ...CREATE, "GET profiles": [singleRow(surveyed)] });
    expect(pastOf(result)).toEqual({
      kind: "loaded",
      previous: null,
      marks: { mon: { slot: "S-I", mark: null }, tue: { slot: "C-I", mark: "no_session" } },
      entries: [],
    });
  });
});

// The rules come from context/foundation/coaching-week-spec.md, the decisions from
// context/changes/week-reshaping/plan.md.

const own = (local_date: string, slot: Slot) => ({ local_date, ...slotToCatalogue(slot) });
const answered = (local_date: string, happened: boolean) => ({ local_date, happened });
const at = (date: string) => new Date(`${date}T08:00:00Z`);

describe("the week is reshaped by what was recorded", () => {
  // Base week: S-M, C-M, S-I, C-I, C-M.
  const intenseWedThu = { ...profile, intense_days: ["wed", "thu"] } as typeof profile;
  const OPEN: FakeRoutes = { ...CREATE, "GET profiles": [singleRow(intenseWedThu)] };
  const originalRow = dayRow(TODAY, "S-I", ["S-I-1", "S-I-2", "S-I-3"]);
  const reshapedRow = dayRow(TODAY, "C-I", ["C-I-1", "C-I-2", "C-I-3"]);
  const strengthYesterday = { "GET own_workouts": [rows([own(YESTERDAY, "S-M")])] };

  it("M3: strength logged yesterday turns today's strength into cardio and rebuilds the row", async () => {
    const { result, writes } = await open({
      ...OPEN,
      ...strengthYesterday,
      "GET day_proposals": [rows([originalRow]), writtenRow],
      "PATCH day_proposals": [updated],
    });
    expect(trainingDay(result)).toMatchObject({
      slot: "C-I",
      adjusted: true,
      ids: ["C-I-1", "C-I-2", "C-I-3"],
      week: { wed: { slot: "C-I" }, thu: { slot: "C-M" }, fri: { slot: "S-M" }, sat: null, sun: null },
      past: { previous: null, marks: { tue: { slot: "S-M", mark: "done" } } },
    });
    expect(writes.map(({ route }) => route)).toEqual(["PATCH day_proposals"]);
    expect(writes[0].body).toMatchObject({ type: "cardio", intensity: "intense", rest_reason: null });
  });

  it("a reload keeps the reshaped row", async () => {
    const { result, writes } = await open({
      ...OPEN,
      ...strengthYesterday,
      "GET day_proposals": [rows([reshapedRow])],
    });
    expect(trainingDay(result)).toMatchObject({ slot: "C-I", adjusted: true });
    expect(writes).toEqual([]);
  });

  it("removing the entry brings the original session back", async () => {
    const { result, writes } = await open({
      ...OPEN,
      "GET day_proposals": [rows([reshapedRow]), writtenRow],
      "PATCH day_proposals": [updated],
    });
    expect(trainingDay(result)).toMatchObject({ slot: "S-I", adjusted: false });
    expect(writes[0].body).toMatchObject({ type: "strength", intensity: "intense" });
  });

  it.each([
    ["yes", [answered(YESTERDAY, true)]],
    ["no", [answered(YESTERDAY, false)]],
    ["nothing", []],
  ])("P1, P8: in a followed week, the answer %s for yesterday changes nothing today", async (_, answers) => {
    const { result, writes } = await open({
      ...OPEN,
      "GET day_proposals": [rows([dayRow(YESTERDAY, "C-M", ["C-M-1"]), originalRow])],
      "GET session_confirmations": [rows(answers)],
    });
    expect(trainingDay(result)).toMatchObject({ slot: "S-I", adjusted: false });
    expect(writes).toEqual([]);
  });

  it.each([
    ["not answered yet", []],
    ["yes", [answered("2026-12-17", true)]],
  ])("P8: strength shown yesterday (%s) is not followed by strength after a late entry", async (_, answers) => {
    const { result } = await open(
      {
        ...CREATE,
        "GET day_proposals": [rows([dayRow("2026-12-17", "S-M", ["S-M-1"])]), writtenRow],
        "GET session_confirmations": [rows(answers)],
        "GET own_workouts": [rows([own(TODAY, "S-L")])],
      },
      at("2026-12-18"),
    );
    expect(trainingDay(result)).toMatchObject({ slot: "C-M", week: { thu: { slot: "C-M" }, fri: { slot: "C-M" } } });
  });

  it("the strip shows the reshaped session for past days that were never opened", async () => {
    const { result } = await open({ ...OPEN, ...strengthYesterday }, at("2026-12-18"));
    expect(trainingDay(result).past).toMatchObject({
      marks: { wed: { slot: "C-I", mark: "no_session" }, thu: { slot: "C-M", mark: "no_session" } },
    });
  });

  it("P7: Sunday's own workout changes Monday", async () => {
    const { result } = await open(
      { ...CREATE, "GET own_workouts": [rows([own("2026-12-13", "S-M")])] },
      at("2026-12-14"),
    );
    expect(trainingDay(result)).toMatchObject({ slot: "C-I", adjusted: true });
  });

  it("a survey edited mid-week keeps the sessions already done in the balance", async () => {
    // Tuesday's strength was the plan before the edit. The new plan has strength today.
    const { result } = await open({
      ...OPEN,
      "GET profiles": [singleRow({ ...intenseWedThu, survey_completed_at: `${TODAY}T07:00:00+00:00` })],
      "GET day_proposals": [rows([dayRow(YESTERDAY, "S-M", ["S-M-1"])]), writtenRow],
      "GET session_confirmations": [rows([answered(YESTERDAY, true)])],
    });
    expect(trainingDay(result)).toMatchObject({ slot: "C-I", adjusted: true });
  });

  it.each([
    // The intense budget is 0 in weeks 1 and 2 and 1 in week 3, and cardio keeps it (G4, G5).
    ["yes", true, "C-I"],
    ["no", false, "C-M"],
  ])("D7: a late %s for last week sets the week number at once", async (_, happened, slot) => {
    const occasional = {
      ...profile,
      activity_last_month: "1_2",
      cardio_experience: "occasional",
      strength_experience: "occasional",
    };
    const { result } = await open(
      {
        ...CREATE,
        "GET profiles": [singleRow(occasional)],
        "GET day_proposals": [rows([dayRow("2026-12-11", "C-M", ["C-M-1"])]), writtenRow],
        // The older answer has no proposal in the 28-day history, but still counts as a week.
        "GET session_confirmations": [rows([answered("2026-12-11", happened), answered("2026-11-03", true)])],
      },
      at(YESTERDAY),
    );
    expect(trainingDay(result)).toMatchObject({ slot, adjusted: false });
  });
});

describe("a workout logged for today", () => {
  const LOGGED: FakeRoutes = { ...CREATE, "GET own_workouts": [rows([own(TODAY, "S-M")])] };

  it("replaces the videos, writes nothing and changes the days after it", async () => {
    const { result, sent } = await open(LOGGED);
    expect(result).toMatchObject({
      kind: "logged",
      date: TODAY,
      slot: "S-M",
      // M3: Thursday's strength would follow today's.
      next: { weekday: "thu", slot: "C-M" },
      // Today's own answer does not change (P5).
      week: { wed: { slot: "C-M" }, thu: { slot: "C-M" } },
      past: {
        kind: "loaded",
        marks: { wed: { slot: "S-M", mark: "done" } },
        entries: [{ date: TODAY, weekday: "wed", slot: "S-M" }],
      },
    });
    expect(sent).toEqual(READS);
  });

  it("needs no catalogue", async () => {
    const { result } = await open({ ...LOGGED, "GET videos": [failure()] });
    expect(result).toMatchObject({ kind: "logged", slot: "S-M" });
  });

  it("applies on a day that is not a training day", async () => {
    const { result } = await open({ ...REST, "GET own_workouts": [rows([own("2026-12-19", "C-L")])] }, SATURDAY);
    expect(result).toMatchObject({ kind: "logged", slot: "C-L", next: { weekday: "mon", slot: "S-I" } });
  });

  it("P7: on a Sunday, the next session comes from next week's plan", async () => {
    const { result } = await open(
      { ...REST, "GET own_workouts": [rows([own("2026-12-20", "S-M")])] },
      at("2026-12-20"),
    );
    expect(result).toMatchObject({ kind: "logged", next: { weekday: "mon", slot: "C-I" } });
  });

  it.each([
    // One earlier week makes next week the third, which allows one intense session: Monday's cardio (G4, G5).
    ["2026-12-08", "C-I"],
    // No earlier week: next week is only the second.
    [null, "C-M"],
  ])("plans next week with its own week number: earlier session %s", async (earlier, slot) => {
    const beginner = {
      ...profile,
      activity_last_month: "1_2",
      cardio_experience: "occasional",
      strength_experience: "occasional",
      training_days: ["mon", "wed", "thu", "fri", "sun"],
      intense_days: ["mon", "sun"],
    };
    const { result } = await open(
      {
        ...CREATE,
        "GET profiles": [singleRow(beginner)],
        "GET own_workouts": [rows([own("2026-12-20", "S-M")])],
        "GET session_confirmations": [rows(earlier === null ? [] : [answered(earlier, true)])],
      },
      at("2026-12-20"),
    );
    expect(result).toMatchObject({ kind: "logged", next: { weekday: "mon", slot } });
  });
});

describe("advised rest", () => {
  // Saturday and Sunday are not training days, so both workouts are off the plan.
  const weekend = (slot: Slot) => rows([own("2026-12-13", "C-M"), own("2026-12-12", slot)]);
  const monday = dayRow("2026-12-14", "C-M", ["C-M-1"]);
  const INTENSE: FakeRoutes = {
    ...CREATE,
    "GET day_proposals": [rows([monday]), writtenRow],
    "GET session_confirmations": [rows([answered("2026-12-14", true)])],
    "GET own_workouts": [weekend("S-I")],
  };

  it("M1: gives the reason and light videos, and stores both", async () => {
    const { result, writes } = await open(INTENSE, at(YESTERDAY));
    expect(result).toMatchObject({
      kind: "advised_rest",
      date: YESTERDAY,
      reason: "off_plan_run_intense",
      videos: [{ id: "C-L-1" }, { id: "C-L-2" }, { id: "C-L-3" }],
      week: { tue: null },
    });
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({
      local_date: YESTERDAY,
      type: "cardio",
      intensity: "light",
      rest_reason: "off_plan_run_intense",
    });
  });

  it("a reload keeps the stored row and its reason", async () => {
    const stored = dayRow(YESTERDAY, "C-L", ["C-L-4", "C-L-2"], "off_plan_run_intense");
    const { result, writes } = await open({ ...INTENSE, "GET day_proposals": [rows([monday, stored])] }, at(YESTERDAY));
    expect(result).toMatchObject({
      kind: "advised_rest",
      reason: "off_plan_run_intense",
      videos: [{ id: "C-L-4" }, { id: "C-L-2" }],
    });
    expect(writes).toEqual([]);
  });

  it("D9: a no on Monday breaks the run, so there is no rest", async () => {
    const { result } = await open(
      { ...INTENSE, "GET session_confirmations": [rows([answered("2026-12-14", false)])] },
      at(YESTERDAY),
    );
    expect(result.kind).toBe("training_day");
  });

  it("M2: four days without an intense session give the other reason", async () => {
    const { result } = await open({
      ...CREATE,
      "GET day_proposals": [rows([monday, dayRow(YESTERDAY, "C-L", ["C-L-1"])]), writtenRow],
      "GET session_confirmations": [rows([answered("2026-12-14", true), answered(YESTERDAY, true)])],
      "GET own_workouts": [weekend("C-L")],
    });
    expect(result).toMatchObject({ kind: "advised_rest", reason: "off_plan_run_long" });
  });
});

describe("D8: past sessions that cannot be read", () => {
  const failedReads = [
    ["a 500", failure()],
    ["a network failure", networkFailure],
    ["an empty reply", { status: 200, body: null }],
  ] as const;
  const unavailable = { week: null, past: { kind: "unavailable" } };
  // Not the slot the template gives for today, so showing the template would fail.
  const stored = dayRow(TODAY, "S-M", ["S-M-4", "S-M-1"]);

  describe.each(["GET session_confirmations", "GET own_workouts"])("%s fails on a training day", (route) => {
    const withRow = (row: DayProposalRow | null): FakeRoutes => ({
      ...CREATE,
      "GET day_proposals": [rows(row ? [row] : [])],
      [route]: [failure()],
    });

    it.each(failedReads)("%s: shows the stored videos and writes nothing", async (_, answer) => {
      const { result, sent } = await open({ ...withRow(stored), [route]: [answer] });
      expect(trainingDay(result)).toMatchObject({
        slot: "S-M",
        adjusted: false,
        ids: ["S-M-4", "S-M-1"],
        ...unavailable,
      });
      expect(sent).toEqual(READS);
    });

    it("shows a stored rest with its reason", async () => {
      const { result, sent } = await open(withRow(dayRow(TODAY, "C-L", ["C-L-1"], "off_plan_run_long")));
      expect(result).toMatchObject({
        kind: "advised_rest",
        reason: "off_plan_run_long",
        videos: [{ id: "C-L-1" }],
        ...unavailable,
      });
      expect(sent).toEqual(READS);
    });

    it.each<[string, DayProposalRow | null]>([
      ["there is no row for today", null],
      ["a stored video was retired", dayRow(TODAY, "C-M", ["a-retired"])],
      ["a stored video belongs to another slot", dayRow(TODAY, "C-M", ["S-M-1"])],
    ])("is an error when %s", async (_, row) => {
      const { result, sent } = await open(withRow(row));
      expect(result).toEqual({ kind: "error" });
      expect(sent).toEqual(READS);
    });

    it("is an error when the survey is newer than the row", async () => {
      const surveyed = { ...profile, survey_completed_at: `${TODAY}T07:00:00+00:00` };
      const { result, sent } = await open({ ...withRow(stored), "GET profiles": [singleRow(surveyed)] });
      expect(result).toEqual({ kind: "error" });
      expect(sent).toEqual(READS);
    });
  });

  it.each(failedReads)("%s for the proposals is an error on a training day", async (_, answer) => {
    const { result, sent } = await open({ ...CREATE, "GET day_proposals": [answer] });
    expect(result).toEqual({ kind: "error" });
    expect(sent).toEqual(READS);
  });

  describe.each(["GET day_proposals", "GET session_confirmations"])("%s fails after a workout today", (route) => {
    it("still shows the workout, without the next session", async () => {
      const { result, sent } = await open({
        ...CREATE,
        "GET own_workouts": [rows([own(TODAY, "S-M")])],
        [route]: [failure()],
      });
      expect(result).toEqual({ kind: "logged", date: TODAY, slot: "S-M", next: null, ...unavailable });
      expect(sent).toEqual(READS);
    });
  });

  describe.each(REST_READS.slice(1))("%s fails on a rest day", (route) => {
    it.each(failedReads)("%s: still a rest day, without the week and the next session", async (_, answer) => {
      const { result, sent } = await open({ ...REST, [route]: [answer] }, SATURDAY);
      expect(result).toEqual({ kind: "rest_day", date: "2026-12-19", next: null, ...unavailable });
      expect(sent).toEqual(REST_READS);
    });
  });
});
