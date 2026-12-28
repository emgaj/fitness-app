import type { APIContext } from "astro";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tables } from "@/db/database.types";
import { slotToCatalogue, type Slot } from "@/lib/services/coaching-week";
import { FAKE_USER, sessionCookie } from "@/lib/services/testing/fake-session";
import {
  createFakeFetch,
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
import type { DayProposalRow } from "@/lib/services/todays-pick";
import { onRequest } from "@/middleware";
import { POST } from "@/pages/api/day-path";

// The underscore in this file's name keeps Astro from turning it into a route.

vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "fake-key" }));

// Approved wording (context/changes/unplanned-day-paths/plan.md), written out so that a change to it fails here.
const OFFER_CHANGED = "Your options for today have changed, so nothing was saved. Choose again below.";
const UNCONFIRMED = "We couldn't confirm that your choice was saved. Check it below and try again.";
const NOT_PROCESSED = "We couldn't process that, so nothing was changed. Try again.";
const SIGNED_OUT = "You're signed out, so nothing was changed. Sign in, then try again.";
const AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so nothing was changed. Wait a moment, then open your dashboard again.";

// 16 December 2026 is a Wednesday.
const TODAY = "2026-12-16";
const YESTERDAY = "2026-12-15";
const THURSDAY = "2026-12-17";
const FRIDAY = "2026-12-18";
const SATURDAY = "2026-12-19";
const at = (date: string) => new Date(`${date}T08:00:00.000Z`);
const NOW = at(TODAY);

// Wednesday is not a training day. T1-T4 in the spec give S-I, C-I, -, S-M, C-M, C-M. With nothing recorded this week,
// strength is missing, so U4 offers Thursday's S-M. Nothing was done yesterday, so U5 offers C-M.
const profile: Partial<Tables<"profiles">> = {
  goal: "weight_loss",
  activity_last_month: "5_plus",
  cardio_experience: "regular_6m_plus",
  strength_experience: "regular_6m_plus",
  training_days: ["mon", "tue", "thu", "fri", "sat"],
  intense_days: ["mon", "tue"],
  session_minutes: "45",
  impact_allowed: false,
  preferred_trainers: ["no_preference"],
  timezone: "Europe/Warsaw",
  survey_completed_at: "2026-12-01T08:00:00+00:00",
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
  video("a-retired", "S-M", { is_active: false }),
  video("a-high-impact", "S-M", { high_impact: true }),
  ...(["C-L", "C-I", "C-M", "S-I", "S-M"] as const).flatMap((slot) =>
    [1, 2, 3, 4].map((n) => video(`${slot}-${n}`, slot)),
  ),
];

const plannedRow = (local_date: string, slot: Slot, pick = `${slot}-4`): DayProposalRow => ({
  local_date,
  ...slotToCatalogue(slot),
  rest_reason: null,
  origin: "planned",
  moved_from: null,
  pick_video_id: pick,
  alt_1_video_id: null,
  alt_2_video_id: null,
  generated_at: `${local_date}T06:00:00+00:00`,
});
const movedRow = (slot: Slot, moved_from: string, date = TODAY): DayProposalRow => ({
  ...plannedRow(date, slot),
  origin: "moved",
  moved_from,
});
const oneOffRow = (slot: Slot): DayProposalRow => ({ ...plannedRow(TODAY, slot), origin: "one_off" });

const own = (local_date: string, slot: Slot) => ({ local_date, ...slotToCatalogue(slot) });

const PROFILE = "GET profiles";
const PROPOSALS = "GET day_proposals";
const ANSWERS = "GET session_confirmations";
const WORKOUTS = "GET own_workouts";
const VIDEOS = "GET videos";
const CREATE = "POST day_proposals";
const UPDATE = "PATCH day_proposals";
const REMOVE = "DELETE day_proposals";

type Answer = NonNullable<FakeRoutes[string]>[number];

const isWrite = ({ method }: RecordedRequest) => method !== "GET";

// The read-back when no other tab interferes: the row this request wrote.
const writtenRow = (requests: readonly RecordedRequest[]) => singleRow(requests.findLast(isWrite)?.body as object);

// Without the catalogue and without a write, so a refusal that needs either fails the test.
const READABLE: FakeRoutes = {
  [PROFILE]: [singleRow(profile)],
  [PROPOSALS]: [rows([])],
  [ANSWERS]: [rows([])],
  [WORKOUTS]: [rows([])],
};
const READS = [PROFILE, PROPOSALS, ANSWERS, WORKOUTS];

const CHOOSABLE: FakeRoutes = {
  ...READABLE,
  [PROPOSALS]: [rows([]), writtenRow],
  [VIDEOS]: [rows(CATALOGUE)],
  [CREATE]: [inserted],
};
const CREATED = [...READS, VIDEOS, CREATE, PROPOSALS];

const LEFTOVER = plannedRow(TODAY, "C-M");
const UPDATABLE: FakeRoutes = {
  ...CHOOSABLE,
  [PROPOSALS]: [rows([LEFTOVER]), writtenRow],
  [CREATE]: [],
  [UPDATE]: [updated],
};

const moveForm = (changes: Record<string, string> = {}) =>
  new URLSearchParams({ action: "move", local_date: TODAY, slot: "S-M", moved_from: THURSDAY, ...changes });
const oneOffForm = (changes: Record<string, string> = {}) =>
  new URLSearchParams({ action: "one_off", local_date: TODAY, slot: "C-M", ...changes });
const undoForm = (local_date = TODAY) => new URLSearchParams({ action: "undo", local_date });

const CHOICES = [
  { action: "move", form: moveForm },
  { action: "one_off", form: oneOffForm },
];

const pathRequest = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("http://localhost:4321/api/day-path", { method: "POST", body, headers });

const redirect = (location: string) => new Response(null, { status: 302, headers: { Location: location } });

function destination(response: Response) {
  expect(response.status).toBe(302);
  const url = new URL(response.headers.get("Location") ?? "", "http://localhost:4321");
  return { path: url.pathname, error: url.searchParams.get("error") };
}

const log = vi.spyOn(console, "error");
beforeEach(() => {
  log.mockReset();
  // Only the clock: timers keep running.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});
afterAll(() => {
  log.mockRestore();
});

// The endpoint on its own, for a signed-in person.
async function submit(routes: FakeRoutes, body: BodyInit, headers: HeadersInit = {}) {
  const { client, requests, unexpected } = createFakeSupabase(routes);
  const locals = { supabase: client, user: FAKE_USER, authCheckFailed: false };
  const request = pathRequest(body, headers);
  const response = await POST({ request, locals, redirect } as unknown as APIContext);
  expect(unexpected).toEqual([]);
  return {
    ...destination(response),
    requests,
    sent: requests.map(({ route }) => route),
    writes: requests.filter(isWrite),
  };
}

const DONE = { path: "/dashboard", error: null };

describe("a choice that the database confirms", () => {
  it("moves the offered session to today, in the person's own row", async () => {
    const { path, error, requests, sent, writes } = await submit(CHOOSABLE, moveForm());
    expect({ path, error }).toEqual(DONE);
    expect(sent).toEqual(CREATED);

    expect(writes).toHaveLength(1);
    const [insert] = writes;
    expect(insert.body).toEqual({
      user_id: FAKE_USER.id,
      local_date: TODAY,
      type: "strength",
      intensity: "moderate",
      rest_reason: null,
      origin: "moved",
      moved_from: THURSDAY,
      pick_video_id: "S-M-1",
      alt_1_video_id: "S-M-2",
      alt_2_video_id: "S-M-3",
      generated_at: NOW.toISOString(),
    });
    expect(insert.url.searchParams.get("on_conflict")).toBe("user_id,local_date");
    // A path that another tab stored first is never overwritten.
    expect(insert.headers.get("Prefer")).toContain("resolution=ignore-duplicates");

    expect(requests[0].url.searchParams.get("id")).toBe(`eq.${FAKE_USER.id}`);
    for (const index of [1, 2, 3, 6]) {
      expect(requests[index].url.searchParams.get("user_id")).toBe(`eq.${FAKE_USER.id}`);
    }
    expect(requests[6].url.searchParams.get("local_date")).toBe(`eq.${TODAY}`);
  });

  it("stores the offered extra session without a source day", async () => {
    const { path, error, sent, writes } = await submit(CHOOSABLE, oneOffForm());
    expect({ path, error }).toEqual(DONE);
    expect(sent).toEqual(CREATED);
    expect(writes.map(({ body }) => body)).toEqual([
      {
        user_id: FAKE_USER.id,
        local_date: TODAY,
        type: "cardio",
        intensity: "moderate",
        rest_reason: null,
        origin: "one_off",
        moved_from: null,
        pick_video_id: "C-M-1",
        alt_1_video_id: "C-M-2",
        alt_2_video_id: "C-M-3",
        generated_at: NOW.toISOString(),
      },
    ]);
  });

  // U7: the app advises rest in a full week, but never closes the extra session.
  it("stores the extra session in a full week of four training days", async () => {
    vi.setSystemTime(at(SATURDAY));
    const fourDays = singleRow({ ...profile, training_days: ["mon", "tue", "thu", "fri"] });
    const followed = rows([
      plannedRow("2026-12-14", "S-I"),
      plannedRow(YESTERDAY, "C-I"),
      plannedRow(THURSDAY, "S-M"),
      plannedRow(FRIDAY, "C-M"),
    ]);
    const { path, error, sent, writes } = await submit(
      { ...CHOOSABLE, [PROFILE]: [fourDays], [PROPOSALS]: [followed, writtenRow] },
      oneOffForm({ local_date: SATURDAY, slot: "C-L" }),
    );
    expect({ path, error }).toEqual(DONE);
    expect(sent).toEqual(CREATED);
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({
      local_date: SATURDAY,
      type: "cardio",
      intensity: "light",
      origin: "one_off",
      moved_from: null,
    });
  });

  it("stores the extra session in a full week of three training days", async () => {
    vi.setSystemTime(at(SATURDAY));
    const threeDays = singleRow({ ...profile, training_days: ["mon", "tue", "thu"], intense_days: ["tue"] });
    const followed = rows([plannedRow("2026-12-14", "S-M"), plannedRow(YESTERDAY, "C-I"), plannedRow(THURSDAY, "S-M")]);
    const { path, error, sent, writes } = await submit(
      { ...CHOOSABLE, [PROFILE]: [threeDays], [PROPOSALS]: [followed, writtenRow] },
      oneOffForm({ local_date: SATURDAY, slot: "C-M" }),
    );
    expect({ path, error }).toEqual(DONE);
    expect(sent).toEqual(CREATED);
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({
      local_date: SATURDAY,
      type: "cardio",
      intensity: "moderate",
      origin: "one_off",
      moved_from: null,
    });
  });

  it("updates a planned row left for today, and only the row it read", async () => {
    const { path, error, sent, writes } = await submit(UPDATABLE, moveForm());
    expect({ path, error }).toEqual(DONE);
    expect(sent).toEqual([...READS, VIDEOS, UPDATE, PROPOSALS]);
    expect(Object.fromEntries(writes[0].url.searchParams)).toEqual({
      user_id: `eq.${FAKE_USER.id}`,
      local_date: `eq.${TODAY}`,
      generated_at: `eq.${LEFTOVER.generated_at}`,
    });
    expect(writes[0].body).toEqual({
      type: "strength",
      intensity: "moderate",
      rest_reason: null,
      origin: "moved",
      moved_from: THURSDAY,
      pick_video_id: "S-M-1",
      alt_1_video_id: "S-M-2",
      alt_2_video_id: "S-M-3",
      generated_at: NOW.toISOString(),
    });
  });

  it("ranks the videos as the dashboard does: not yesterday's pick, and recent ones last", async () => {
    // Yesterday was declined, so it leaves the offer as it is.
    const history = [plannedRow("2026-12-08", "C-M", "C-M-2"), plannedRow(YESTERDAY, "C-M", "C-M-1")];
    const { error, writes } = await submit(
      {
        ...CHOOSABLE,
        [PROPOSALS]: [rows(history), writtenRow],
        [ANSWERS]: [rows([{ local_date: YESTERDAY, happened: false }])],
      },
      oneOffForm(),
    );
    expect(error).toBeNull();
    expect(writes[0].body).toMatchObject({
      pick_video_id: "C-M-3",
      alt_1_video_id: "C-M-4",
      alt_2_video_id: "C-M-2",
    });
  });

  it("accepts a choice on a training day that an earlier move released", async () => {
    vi.setSystemTime(at(THURSDAY));
    // H1 rules out Saturday's strength the day after strength, so Friday's session is offered.
    const { error, writes } = await submit(
      { ...CHOOSABLE, [PROPOSALS]: [rows([movedRow("S-M", THURSDAY)]), writtenRow] },
      moveForm({ local_date: THURSDAY, slot: "C-M", moved_from: FRIDAY }),
    );
    expect(error).toBeNull();
    expect(writes[0].body).toMatchObject({ local_date: THURSDAY, origin: "moved", moved_from: FRIDAY });
  });

  it("accepts a path that another tab chose at the same moment, with that tab's videos", async () => {
    const result = await submit(
      { ...CHOOSABLE, [PROPOSALS]: [rows([]), singleRow(movedRow("S-M", THURSDAY))] },
      moveForm(),
    );
    expect(result).toMatchObject({ ...DONE, sent: CREATED });
  });
});

describe("pressing the same button twice", () => {
  it.each([
    ["move", moveForm(), movedRow("S-M", THURSDAY)],
    ["one_off", oneOffForm(), oneOffRow("C-M")],
  ])("%s succeeds without a second write", async (_, form, stored) => {
    const result = await submit({ ...READABLE, [PROPOSALS]: [rows([stored])] }, form);
    expect(result).toMatchObject({ ...DONE, sent: READS });
  });

  it("succeeds even when the offer would differ now", async () => {
    // U5: after a workout yesterday, the extra session on offer is C-L.
    const result = await submit(
      { ...READABLE, [PROPOSALS]: [rows([oneOffRow("C-M")])], [WORKOUTS]: [rows([own(YESTERDAY, "C-M")])] },
      oneOffForm(),
    );
    expect(result).toMatchObject({ ...DONE, sent: READS });
  });
});

describe("a choice that the dashboard does not offer now writes nothing", () => {
  it.each<[string, URLSearchParams]>([
    ["a move with another slot", moveForm({ slot: "S-I" })],
    ["a move from another day", moveForm({ moved_from: FRIDAY })],
    ["another later session", moveForm({ slot: "C-M", moved_from: FRIDAY })],
    ["an extra session with another intensity", oneOffForm({ slot: "C-I" })],
    ["an extra session with another type", oneOffForm({ slot: "S-M" })],
  ])("%s", async (_, form) => {
    const result = await submit(READABLE, form);
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
  });

  it("a move when no later session is left", async () => {
    vi.setSystemTime(at("2026-12-20"));
    const form = moveForm({ local_date: "2026-12-20", moved_from: "2026-12-21", slot: "S-I" });
    const result = await submit(READABLE, form);
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
  });

  // Each fact alone makes the offered choice invalid.
  describe.each(CHOICES)("$action", ({ form }) => {
    it.each([
      ["yesterday", YESTERDAY],
      ["tomorrow", THURSDAY],
    ])("for %s", async (_, date) => {
      const result = await submit(READABLE, form({ local_date: date }));
      expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: [PROFILE] });
    });

    it("with an unfinished survey", async () => {
      const unfinished = singleRow({ ...profile, survey_completed_at: null });
      const result = await submit({ [PROFILE]: [unfinished] }, form());
      expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: [PROFILE] });
    });

    it("on a planned day", async () => {
      const training_days = ["mon", "tue", "wed", "thu", "fri"];
      const result = await submit({ ...READABLE, [PROFILE]: [singleRow({ ...profile, training_days })] }, form());
      expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
    });

    it("after a workout logged today", async () => {
      const result = await submit({ ...READABLE, [WORKOUTS]: [rows([own(TODAY, "C-M")])] }, form());
      expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
    });
  });

  it("the stored choice again, after a workout logged today replaced it", async () => {
    const result = await submit(
      {
        ...READABLE,
        [PROPOSALS]: [rows([movedRow("S-M", THURSDAY)])],
        [WORKOUTS]: [rows([own(TODAY, "C-M")])],
      },
      moveForm(),
    );
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
  });

  it("the stored choice again, after today became a training day", async () => {
    const training_days = ["mon", "tue", "wed", "thu", "fri"];
    const result = await submit(
      {
        ...READABLE,
        [PROFILE]: [singleRow({ ...profile, training_days })],
        [PROPOSALS]: [rows([oneOffRow("C-M")])],
      },
      oneOffForm(),
    );
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
  });

  it.each<[string, DayProposalRow, URLSearchParams]>([
    ["another path", oneOffRow("C-M"), moveForm()],
    ["the same slot from another path", movedRow("C-M", FRIDAY), oneOffForm()],
    ["the same slot from another day", movedRow("S-M", SATURDAY), moveForm()],
    ["another slot for the same path", oneOffRow("C-L"), oneOffForm()],
  ])("when today already holds %s", async (_, stored, form) => {
    const result = await submit({ ...READABLE, [PROPOSALS]: [rows([stored])] }, form);
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: READS });
  });
});

describe("another tab changed today's row first", () => {
  it.each<[string, DayProposalRow]>([
    ["another path", oneOffRow("C-M")],
    ["a move from another day", movedRow("S-M", SATURDAY)],
    ["a planned row", plannedRow(TODAY, "S-M")],
  ])("%s is stored, so this choice was not saved", async (_, stored) => {
    const result = await submit({ ...CHOOSABLE, [PROPOSALS]: [rows([]), singleRow(stored)] }, moveForm());
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: CREATED });
    expect(log).not.toHaveBeenCalled();
  });

  it("an update that no longer finds the row it read was not saved", async () => {
    const routes = { ...UPDATABLE, [PROPOSALS]: [rows([LEFTOVER]), singleRow(oneOffRow("C-M"))] };
    const { path, error } = await submit(routes, moveForm());
    expect({ path, error }).toEqual({ path: "/dashboard", error: OFFER_CHANGED });
  });
});

describe("undo", () => {
  const READ_ZONE: FakeRoutes = { [PROFILE]: [singleRow({ timezone: "Europe/Warsaw" })] };

  it("removes only the person's own chosen row for today", async () => {
    const { path, error, requests, sent } = await submit(
      { ...READ_ZONE, [REMOVE]: [rows([{ local_date: TODAY }])] },
      undoForm(),
    );
    expect({ path, error }).toEqual(DONE);
    expect(sent).toEqual([PROFILE, REMOVE]);
    expect(requests[0].url.searchParams.get("id")).toBe(`eq.${FAKE_USER.id}`);
    expect(Object.fromEntries(requests[1].url.searchParams)).toEqual({
      user_id: `eq.${FAKE_USER.id}`,
      local_date: `eq.${TODAY}`,
      origin: "neq.planned",
      select: "local_date",
    });
  });

  it("succeeds when no chosen row is left", async () => {
    const result = await submit({ ...READ_ZONE, [REMOVE]: [rows([])] }, undoForm());
    expect(result).toMatchObject(DONE);
  });

  it.each([
    ["yesterday", YESTERDAY],
    ["tomorrow", THURSDAY],
  ])("is refused for %s", async (_, date) => {
    const result = await submit(READ_ZONE, undoForm(date));
    expect(result).toMatchObject({ path: "/dashboard", error: OFFER_CHANGED, sent: [PROFILE] });
  });
});

it.each([
  // 23:30 UTC on Tuesday is already Wednesday in Warsaw, and still Tuesday in New York.
  ["Europe/Warsaw", true],
  ["America/New_York", false],
  // Without a stored zone, the app uses Europe/Warsaw.
  [null, true],
])("today follows the stored time zone %s", async (timezone, isToday) => {
  vi.setSystemTime(new Date("2026-12-15T23:30:00Z"));
  const zone = { [PROFILE]: [singleRow({ ...profile, timezone })] };
  const error = isToday ? null : OFFER_CHANGED;

  const chosen = await submit({ ...CHOOSABLE, ...zone }, moveForm());
  expect(chosen).toMatchObject({ error, sent: isToday ? CREATED : [PROFILE] });

  const undone = await submit({ ...zone, [REMOVE]: [rows([{ local_date: TODAY }])] }, undoForm());
  expect(undone).toMatchObject({ error, sent: isToday ? [PROFILE, REMOVE] : [PROFILE] });
});

describe("a write that is not confirmed", () => {
  // What the client gets from fetch when the 5-second limit passes.
  const timeout = (): never => {
    throw new DOMException("This operation was aborted", "AbortError");
  };
  const refusal = {
    status: 403,
    body: { code: "42501", message: "private message", details: "private details", hint: null },
  };

  // The request that fails is always the last one.
  const FAILING = [
    {
      name: "the insert of a move",
      action: "move",
      form: moveForm(),
      sent: [...READS, VIDEOS, CREATE],
      routes: (answer: Answer): FakeRoutes => ({ ...CHOOSABLE, [CREATE]: [answer] }),
    },
    {
      name: "the update for an extra session",
      action: "one_off",
      form: oneOffForm(),
      sent: [...READS, VIDEOS, UPDATE],
      routes: (answer: Answer): FakeRoutes => ({ ...UPDATABLE, [UPDATE]: [answer] }),
    },
    {
      name: "the read-back",
      action: "move",
      form: moveForm(),
      sent: CREATED,
      routes: (answer: Answer): FakeRoutes => ({ ...CHOOSABLE, [PROPOSALS]: [rows([]), answer] }),
    },
    {
      name: "the undo",
      action: "undo",
      form: undoForm(),
      sent: [PROFILE, REMOVE],
      routes: (answer: Answer): FakeRoutes => ({ ...READABLE, [REMOVE]: [answer] }),
    },
  ];

  describe.each(FAILING)("$name", ({ action, form, sent, routes }) => {
    it.each<[string, Answer]>([
      ["a database error", failure()],
      ["a network failure", networkFailure],
      ["a timeout", timeout],
    ])("%s is never reported as success, and shows only the approved message", async (_, answer) => {
      const result = await submit(routes(answer), form);
      expect(result).toMatchObject({ path: "/dashboard", error: UNCONFIRMED, sent });
      expect(log).toHaveBeenCalledTimes(1);
    });

    it("logs the status and error code, but never the database's text or the session", async () => {
      await submit(routes(refusal), form);
      expect(log.mock.calls).toEqual([[`[day-path] ${action} not confirmed: status 403, code "42501"`]]);
    });
  });

  // Only a reply that must hold rows can be empty: the insert and the update return none, and the read-back decides.
  it.each(FAILING.slice(2))("an empty reply to $name proves nothing", async ({ form, sent, routes }) => {
    for (const status of [200, 404]) {
      const result = await submit(routes({ status, body: null }), form);
      expect(result).toMatchObject({ path: "/dashboard", error: UNCONFIRMED, sent });
    }
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("a read-back without a row is not a save", async () => {
    const result = await submit({ ...CHOOSABLE, [PROPOSALS]: [rows([]), singleRow(null)] }, moveForm());
    expect(result).toMatchObject({ path: "/dashboard", error: UNCONFIRMED, sent: CREATED });
  });
});

describe("a submission that cannot be processed writes nothing", () => {
  it.each<[string, BodyInit, HeadersInit]>([
    ["an unknown action", new URLSearchParams({ action: "rest", local_date: TODAY }), {}],
    ["an unknown slot", moveForm({ slot: "S-H" }), {}],
    ["an invalid date", moveForm({ local_date: "2026-02-30" }), {}],
    ["a move without a source day", new URLSearchParams({ action: "move", local_date: TODAY, slot: "S-M" }), {}],
    ["an extra session with a source day", oneOffForm({ moved_from: THURSDAY }), {}],
    ["a body that is not a form", "{}", { "Content-Type": "application/json" }],
  ])("%s", async (_, body, headers) => {
    const result = await submit({}, body, headers);
    expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, sent: [] });
  });

  const failedReads: [string, Answer][] = [
    ["a failure", failure()],
    ["a network failure", networkFailure],
    ["an empty reply", { status: 200, body: null }],
  ];

  describe.each([...CHOICES, { action: "undo", form: () => undoForm() }])("an unreadable profile: $action", (c) => {
    it.each<[string, Answer]>([...failedReads, ["a missing row", singleRow(null)]])("%s", async (_, answer) => {
      const result = await submit({ [PROFILE]: [answer] }, c.form());
      expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, sent: [PROFILE] });
    });
  });

  describe.each(READS.slice(1))("%s", (route) => {
    it.each(failedReads)("%s", async (_, answer) => {
      const result = await submit({ ...READABLE, [route]: [answer] }, moveForm());
      expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, sent: READS });
    });
  });

  it.each<[string, Answer]>([
    ...failedReads,
    ["no video for the slot", rows(CATALOGUE.filter(({ type }) => type === "cardio"))],
  ])("the catalogue: %s", async (_, answer) => {
    const result = await submit({ ...READABLE, [VIDEOS]: [answer] }, moveForm());
    expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, sent: [...READS, VIDEOS] });
  });

  it("a stored survey that the rules cannot use", async () => {
    const broken = singleRow({ ...profile, intense_days: ["mon"] });
    const result = await submit({ ...READABLE, [PROFILE]: [broken] }, moveForm());
    expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, sent: READS });
  });
});

describe("a submission without a signed-in person", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("explains a missing Supabase configuration on the sign-in page", async () => {
    const locals = { supabase: null, user: null, authCheckFailed: false };
    const response = await POST({ request: pathRequest(moveForm()), locals, redirect } as unknown as APIContext);
    expect(destination(response)).toEqual({ path: "/auth/signin", error: "Supabase is not configured" });
  });

  // The real middleware, then the real endpoint. Any database request would be unexpected.
  async function submitThroughMiddleware(routes: FakeRoutes, headers: HeadersInit) {
    const { fetch, requests, unexpected } = createFakeFetch(routes);
    vi.stubGlobal("fetch", fetch);
    const request = pathRequest(moveForm(), headers);
    const context = {
      request,
      url: new URL(request.url),
      cookies: { set: vi.fn() },
      locals: {},
      redirect,
    } as unknown as APIContext;

    const response = await onRequest(context, async () => POST(context));
    if (!response) throw new Error("the middleware returned no response");
    expect(unexpected).toEqual([]);
    return { ...destination(response), sent: requests.map((sent) => sent.route) };
  }

  const authAnswer = (status: number) => ({ status, body: { message: "fake failure" } });

  it.each<[string, Answer]>([
    ["a 500", authAnswer(500)],
    ["a 429", authAnswer(429)],
    ["a network failure", networkFailure],
  ])("explains an outage: %s from the sign-in check", async (_, answer) => {
    const signedIn = { Cookie: sessionCookie(3600) };
    const result = await submitThroughMiddleware({ "GET /auth/v1/user": [answer] }, signedIn);
    expect(result).toEqual({ path: "/auth/signin", error: AUTH_CHECK_FAILED, sent: ["GET /auth/v1/user"] });
  });

  it("tells a person whose session was rejected that they are signed out", async () => {
    const signedIn = { Cookie: sessionCookie(3600) };
    const result = await submitThroughMiddleware({ "GET /auth/v1/user": [authAnswer(401)] }, signedIn);
    expect(result).toEqual({ path: "/auth/signin", error: SIGNED_OUT, sent: ["GET /auth/v1/user"] });
  });

  it("tells a person without a session that they are signed out", async () => {
    const result = await submitThroughMiddleware({}, {});
    expect(result).toEqual({ path: "/auth/signin", error: SIGNED_OUT, sent: [] });
  });
});
