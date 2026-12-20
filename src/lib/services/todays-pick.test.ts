import { describe, expect, it } from "vitest";
import { FALLBACK_TIMEZONE, localDate, previousDate, weekdayOf } from "@/lib/services/local-date";
import { readTimezone } from "@/lib/services/survey";
import {
  proposalHistory,
  rankVideos,
  todayRowAction,
  type DayProposalRow,
  type RankVideosInput,
  type TodayRowActionInput,
} from "@/lib/services/todays-pick";
import type { CatalogueVideo } from "@/types";

const video = (id: string, overrides: Partial<CatalogueVideo> = {}): CatalogueVideo => ({
  id,
  trainer_id: "trainer-a",
  title: `Video ${id}`,
  url: `https://example.com/${id}`,
  duration_minutes: 30,
  type: "cardio",
  intensity: "moderate",
  high_impact: false,
  ...overrides,
});

const rank = (overrides: Partial<RankVideosInput>) =>
  rankVideos({
    slot: "C-M",
    videos: [],
    impactAllowed: true,
    sessionMinutes: "45",
    preferredTrainers: ["no_preference"],
    excludeVideoId: null,
    lastProposedOn: new Map(),
    ...overrides,
  }).map((v) => v.id);

const row = (local_date: string, pick: string, alt1: string | null, alt2: string | null): DayProposalRow => ({
  local_date,
  type: "cardio",
  intensity: "moderate",
  rest_reason: null,
  origin: "planned",
  moved_from: null,
  pick_video_id: pick,
  alt_1_video_id: alt1,
  alt_2_video_id: alt2,
  generated_at: `${local_date}T06:00:00+00:00`,
});

const TODAY = "2026-12-17";
const YESTERDAY = "2026-12-16";

describe("Q5: no repeat of yesterday's pick", () => {
  const videos = ["v1", "v2", "v3", "v4", "v5"].map((id) => video(id));

  it("excludes yesterday's pick from all three proposals in the same slot", () => {
    const history = proposalHistory([row(YESTERDAY, "v1", "v2", "v3")], TODAY);
    expect(history.excludeVideoId).toBe("v1");

    const ranked = rank({ videos: [videos[0]], ...history });
    expect(ranked).toEqual([]);

    const topThree = rank({ videos, ...history }).slice(0, 3);
    expect(topThree).not.toContain("v1");
  });

  it("lets yesterday's alternatives reappear", () => {
    const history = proposalHistory([row(YESTERDAY, "v1", "v2", "v3")], TODAY);
    // Only v1-v3 exist in the slot, so the alternatives are the only candidates left.
    expect(rank({ videos: videos.slice(0, 3), ...history })).toEqual(["v2", "v3"]);
  });

  it("excludes nothing when there is no row for yesterday", () => {
    const history = proposalHistory([row("2026-12-15", "v1", "v2", "v3")], TODAY);
    expect(history.excludeVideoId).toBeNull();
    expect(rank({ videos, ...history })).toContain("v1");
  });

  it("ignores today's own row when reading the history", () => {
    const history = proposalHistory([row(TODAY, "v1", "v2", "v3")], TODAY);
    expect(history.excludeVideoId).toBeNull();
    expect(history.lastProposedOn.size).toBe(0);
  });
});

describe("Q6: ranking", () => {
  it("ranks a video that fits session_minutes above one that doesn't", () => {
    const videos = [video("a-long", { duration_minutes: 40 }), video("b-short", { duration_minutes: 30 })];
    expect(rank({ videos, sessionMinutes: "30" })).toEqual(["b-short", "a-long"]);
  });

  it("treats fit as a yes/no bucket: length does not order videos that don't fit", () => {
    const videos = [
      video("a", { duration_minutes: 45 }),
      video("b", { duration_minutes: 25 }),
      video("c", { duration_minutes: 35 }),
    ];
    expect(rank({ videos, sessionMinutes: "20" })).toEqual(["a", "b", "c"]);
  });

  it("rotates videos that don't fit, so a short-session person's picks vary", () => {
    const videos = [
      video("a", { duration_minutes: 25 }),
      video("b", { duration_minutes: 45 }),
      video("c", { duration_minutes: 35 }),
    ];
    const lastProposedOn = new Map([["a", "2026-12-15"]]);
    expect(rank({ videos, sessionMinutes: "20", lastProposedOn })).toEqual(["b", "c", "a"]);
  });

  it("treats every video as fitting for 60_plus", () => {
    const videos = [video("b", { duration_minutes: 90 }), video("a", { duration_minutes: 20 })];
    // Both fit, so duration plays no part and the id decides.
    expect(rank({ videos, sessionMinutes: "60_plus" })).toEqual(["a", "b"]);
  });

  it("uses a preferred trainer to break a tie only after fit", () => {
    const videos = [
      video("a", { trainer_id: "other", duration_minutes: 30 }),
      video("b", { trainer_id: "liked", duration_minutes: 30 }),
      video("c", { trainer_id: "liked", duration_minutes: 50 }),
    ];
    expect(rank({ videos, sessionMinutes: "30", preferredTrainers: ["liked"] })).toEqual(["b", "a", "c"]);
  });

  it("treats no_preference as no preference", () => {
    const videos = [video("b", { trainer_id: "no_preference" }), video("a", { trainer_id: "other" })];
    expect(rank({ videos, preferredTrainers: ["no_preference"] })).toEqual(["a", "b"]);
  });

  it("ranks never proposed above proposed, and older above newer", () => {
    const videos = [video("a"), video("b"), video("c")];
    const history = proposalHistory([row("2026-12-10", "x", "a", null), row("2026-12-05", "b", null, null)], TODAY);
    expect(rank({ videos, ...history })).toEqual(["c", "b", "a"]);
    expect(rank({ videos: videos.toReversed(), ...history })).toEqual(["c", "b", "a"]);
  });

  it("counts the latest date a video was proposed on", () => {
    const rows = [row("2026-12-01", "a", null, null), row("2026-12-12", "y", "z", "a")];
    expect(proposalHistory(rows, TODAY).lastProposedOn.get("a")).toBe("2026-12-12");
    // The database may return the rows in any order.
    expect(proposalHistory(rows.toReversed(), TODAY).lastProposedOn.get("a")).toBe("2026-12-12");
  });

  it("breaks the final tie by video id", () => {
    const videos = [video("c"), video("a"), video("b")];
    expect(rank({ videos })).toEqual(["a", "b", "c"]);
  });

  it("excludes high_impact videos when impact is not allowed", () => {
    const videos = [video("a", { high_impact: true }), video("b")];
    expect(rank({ videos, impactAllowed: false })).toEqual(["b"]);
    expect(rank({ videos, impactAllowed: true })).toEqual(["a", "b"]);
  });

  it("keeps only videos matching the slot", () => {
    const videos = [video("a", { type: "strength" }), video("b", { intensity: "intense" }), video("c")];
    expect(rank({ videos })).toEqual(["c"]);
  });

  it("is deterministic for the same input", () => {
    const videos = [video("c"), video("a", { duration_minutes: 50 }), video("b")];
    expect(rank({ videos, sessionMinutes: "30" })).toEqual(
      rank({ videos: [...videos].reverse(), sessionMinutes: "30" }),
    );
  });
});

describe("today's row: create, rebuild or keep", () => {
  type StoredVideo = CatalogueVideo & { is_active: boolean };
  const stored = (id: string, overrides: Partial<StoredVideo> = {}): StoredVideo => ({
    ...video(id),
    is_active: true,
    ...overrides,
  });
  const catalogue = (...videos: StoredVideo[]) => new Map(videos.map((v) => [v.id, v]));

  // A fresh row: generated after the survey, for today's slot, from three active videos of that slot.
  const GENERATED_AT = "2026-12-17T06:00:00+00:00";
  const freshRow: DayProposalRow = { ...row(TODAY, "v1", "v2", "v3"), generated_at: GENERATED_AT };
  const action = (overrides: Partial<TodayRowActionInput> = {}) =>
    todayRowAction({
      todayRow: freshRow,
      surveyCompletedAt: "2026-12-10T08:00:00+00:00",
      todaySlot: { type: "cardio", intensity: "moderate" },
      restReason: null,
      origin: { origin: "planned" },
      videosById: catalogue(stored("v1"), stored("v2"), stored("v3")),
      ...overrides,
    });

  it("Q1: creates the row when there is none for today", () => {
    expect(action({ todayRow: undefined })).toBe("create");
  });

  it("Q10: rebuilds when the survey was saved after the row was generated", () => {
    expect(action({ surveyCompletedAt: "2026-12-17T06:00:01+00:00" })).toBe("rebuild");
  });

  it("Q10: keeps the row when the survey was saved before it was generated", () => {
    expect(action({ surveyCompletedAt: "2026-12-17T05:59:59+00:00" })).toBe("keep");
  });

  it("Q10: keeps the row when the survey was saved at exactly the same time", () => {
    expect(action({ surveyCompletedAt: GENERATED_AT })).toBe("keep");
  });

  it.each([
    ["2026-12-17T06:00:00Z", "2026-12-17T06:00:00+00:00"],
    ["2026-12-17T06:00:00+00:00", "2026-12-17T06:00:00Z"],
  ])("Q10: compares instants, not text: survey %s, row %s", (surveyCompletedAt, generated_at) => {
    expect(action({ surveyCompletedAt, todayRow: { ...freshRow, generated_at } })).toBe("keep");
  });

  it("F1: rebuilds when the stored type differs from today's slot", () => {
    expect(action({ todayRow: { ...freshRow, type: "strength" } })).toBe("rebuild");
  });

  it("F1: rebuilds when the stored intensity differs from today's slot", () => {
    expect(action({ todayRow: { ...freshRow, intensity: "intense" } })).toBe("rebuild");
  });

  // The slot and the videos can be the same on a light training day and on a day that advises rest.
  it("keeps a row stored for the same rest reason", () => {
    const todayRow = { ...freshRow, rest_reason: "off_plan_run_long" };
    expect(action({ todayRow, restReason: "off_plan_run_long" })).toBe("keep");
  });

  it.each<[string, DayProposalRow["rest_reason"], TodayRowActionInput["restReason"]]>([
    ["rest is advised now", null, "off_plan_run_long"],
    ["rest is no longer advised", "off_plan_run_long", null],
    ["the reason is another one", "off_plan_run_long", "off_plan_run_intense"],
  ])("rebuilds when %s", (_, rest_reason, restReason) => {
    expect(action({ todayRow: { ...freshRow, rest_reason }, restReason })).toBe("rebuild");
  });

  const movedRow: DayProposalRow = { ...freshRow, origin: "moved", moved_from: "2026-12-19" };

  it("keeps a row stored for the same chosen path", () => {
    expect(action({ todayRow: movedRow, origin: { origin: "moved", movedFrom: "2026-12-19" } })).toBe("keep");
  });

  it.each<[string, DayProposalRow, TodayRowActionInput["origin"]]>([
    ["a chosen path no longer stands", movedRow, { origin: "planned" }],
    ["an extra session no longer stands", { ...freshRow, origin: "one_off" }, { origin: "planned" }],
    ["the source day is another one", movedRow, { origin: "moved", movedFrom: "2026-12-18" }],
  ])("rebuilds when %s, although the slot is the same", (_, todayRow, origin) => {
    expect(action({ todayRow, origin })).toBe("rebuild");
  });

  describe.each([
    ["pick", "v1"],
    ["first alternative", "v2"],
    ["second alternative", "v3"],
  ])("a stored video in the %s position", (_position, id) => {
    const others = ["v1", "v2", "v3"].filter((other) => other !== id).map((other) => stored(other));

    it("F6: rebuilds when it was retired", () => {
      expect(action({ videosById: catalogue(...others, stored(id, { is_active: false })) })).toBe("rebuild");
    });

    it("F6: rebuilds when it is missing from the catalogue", () => {
      expect(action({ videosById: catalogue(...others) })).toBe("rebuild");
    });

    it("re-tagging: rebuilds when its type changed", () => {
      expect(action({ videosById: catalogue(...others, stored(id, { type: "strength" })) })).toBe("rebuild");
    });

    it("re-tagging: rebuilds when its intensity changed", () => {
      expect(action({ videosById: catalogue(...others, stored(id, { intensity: "intense" })) })).toBe("rebuild");
    });
  });

  it("Q6: keeps a fresh row whose alternatives are empty", () => {
    expect(action({ todayRow: { ...freshRow, alt_1_video_id: null, alt_2_video_id: null } })).toBe("keep");
  });

  it("Q1: keeps the row when a new matching video is added", () => {
    // "v0" would rank first by id, so a re-ranked row would change.
    expect(action({ videosById: catalogue(stored("v0"), stored("v1"), stored("v2"), stored("v3")) })).toBe("keep");
  });
});

describe("Q2: local date", () => {
  it("follows each zone around midnight", () => {
    // 23:30 UTC on 16 Dec is already 17 Dec in Warsaw (UTC+1) and still 16 Dec in New York (UTC-5).
    const now = new Date("2026-12-16T23:30:00Z");
    expect(localDate(now, "Europe/Warsaw")).toBe("2026-12-17");
    expect(localDate(now, "America/New_York")).toBe("2026-12-16");

    // 04:30 UTC on 17 Dec is 17 Dec in Warsaw and still 16 Dec in New York.
    const early = new Date("2026-12-17T04:30:00Z");
    expect(localDate(early, "Europe/Warsaw")).toBe("2026-12-17");
    expect(localDate(early, "America/New_York")).toBe("2026-12-16");
  });

  it("falls back to Europe/Warsaw for an invalid or missing zone", () => {
    expect(FALLBACK_TIMEZONE).toBe("Europe/Warsaw");
    const now = new Date("2026-12-16T23:30:00Z");
    expect(localDate(now, "Not/AZone")).toBe("2026-12-17");
    expect(localDate(now, null)).toBe("2026-12-17");
  });

  it("names the weekday and the previous date", () => {
    expect(weekdayOf("2026-12-17")).toBe("thu");
    expect(weekdayOf("2026-12-21")).toBe("mon");
    expect(weekdayOf("2026-12-20")).toBe("sun");
    expect(previousDate("2026-03-01")).toBe("2026-02-28");
    expect(previousDate("2027-01-01")).toBe("2026-12-31");
  });
});

describe("survey timezone parsing", () => {
  const form = (timezone?: string) => {
    const data = new FormData();
    if (timezone !== undefined) data.set("timezone", timezone);
    return data;
  };

  it("accepts a valid zone", () => {
    expect(readTimezone(form("America/New_York"))).toBe("America/New_York");
  });

  it("reads an invalid zone as null", () => {
    expect(readTimezone(form("Mars/Olympus_Mons"))).toBeNull();
    expect(readTimezone(form(""))).toBeNull();
  });

  it("reads a missing value as null", () => {
    expect(readTimezone(form())).toBeNull();
  });
});
