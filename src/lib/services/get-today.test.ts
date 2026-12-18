import { describe, expect, it } from "vitest";
import type { Tables } from "@/db/database.types";
import { slotToCatalogue, type Slot } from "@/lib/services/coaching-week";
import {
  createFakeSupabase,
  failure,
  inserted,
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
  ...(["C-I", "C-M", "S-I", "S-M"] as const).flatMap((slot) => [1, 2, 3, 4].map((n) => video(`${slot}-${n}`, slot))),
];

const dayRow = (
  local_date: string,
  slot: Slot,
  [pick, alt1 = null, alt2 = null]: [string, (string | null)?, (string | null)?],
): DayProposalRow => ({
  local_date,
  ...slotToCatalogue(slot),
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
  "POST day_proposals": [inserted],
};

// The survey was saved after today's row was generated (Q10).
const STALE_ROW = dayRow(TODAY, "C-M", ["C-M-4", "C-M-3", "C-M-2"]);
const REBUILD: FakeRoutes = {
  "GET profiles": [singleRow({ ...profile, survey_completed_at: `${TODAY}T07:00:00+00:00` })],
  "GET videos": [rows(CATALOGUE)],
  "GET day_proposals": [rows([STALE_ROW]), writtenRow],
  "PATCH day_proposals": [updated],
};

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

const READS = ["GET profiles", "GET videos", "GET day_proposals"];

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
    const saturday = new Date("2026-12-19T08:00:00Z");
    const { result, writes } = await open(
      { "GET profiles": [singleRow(profile)], "GET videos": [failure()] },
      saturday,
    );
    expect(result).toEqual({
      kind: "rest_day",
      date: "2026-12-19",
      next: { weekday: "mon", slot: "S-I" },
      week: WEEK,
    });
    expect(writes).toEqual([]);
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

    const [profileRead, , historyRead, insert, readBack] = requests;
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
      pick_video_id: "C-M-1",
      alt_1_video_id: "C-M-2",
      alt_2_video_id: "C-M-3",
      generated_at: NOW.toISOString(),
    });
  });

  it("Q5: never repeats yesterday's pick, but may offer yesterday's alternatives", async () => {
    const yesterday = dayRow(YESTERDAY, "C-M", ["C-M-1", "C-M-2", "C-M-3"]);
    const { result } = await open({ ...CREATE, "GET day_proposals": [rows([yesterday]), writtenRow] });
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
