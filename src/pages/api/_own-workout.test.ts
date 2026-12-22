import type { APIContext } from "astro";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_USER, sessionCookie } from "@/lib/services/testing/fake-session";
import {
  createFakeFetch,
  createFakeSupabase,
  failure,
  networkFailure,
  rows,
  singleRow,
  type FakeRoutes,
} from "@/lib/services/testing/fake-supabase";
import { onRequest } from "@/middleware";
import { POST } from "@/pages/api/own-workout";

// The underscore in this file's name keeps Astro from turning it into a route.

vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "fake-key" }));

// Approved wording (context/changes/week-reshaping/plan.md), written out so that a change to it fails here.
const SAVE_UNCONFIRMED = "We couldn't confirm that your workout was saved. Check it below and try again.";
const REMOVAL_UNCONFIRMED = "We couldn't confirm that your workout was removed. Check below and try again.";
const NOT_PROCESSED = "We couldn't process that, so nothing was changed. Try again.";
const OUTSIDE_WINDOW = "You can only log workouts for today and the last 6 days, so nothing was changed.";
const SIGNED_OUT = "You're signed out, so nothing was changed. Sign in, then try again.";
const AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so nothing was changed. Wait a moment, then open your dashboard again.";

// 16 December 2026 is a Wednesday.
const NOW = new Date("2026-12-16T08:00:00.000Z");
const TODAY = "2026-12-16";
const YESTERDAY = "2026-12-15";

const PROFILE = "GET profiles";
const SAVE = "POST own_workouts";
const REMOVE = "DELETE own_workouts";
const READABLE: FakeRoutes = { [PROFILE]: [singleRow({ timezone: "Europe/Warsaw" })] };

type Answer = NonNullable<FakeRoutes[string]>[number];

const workout = (local_date = TODAY) => ({ local_date, type: "strength", intensity: "moderate" });
const saveForm = (changes: Record<string, string> = {}) =>
  new URLSearchParams({ action: "save", ...workout(), ...changes });
const removeForm = (local_date = TODAY) => new URLSearchParams({ action: "remove", local_date });

// Both actions, with the answer that confirms each for a given day.
const ACTIONS = [
  {
    action: "save",
    form: (date: string) => saveForm({ local_date: date }),
    route: SAVE,
    confirmed: (date: string) => singleRow(workout(date)),
    unconfirmed: SAVE_UNCONFIRMED,
  },
  {
    action: "remove",
    form: removeForm,
    route: REMOVE,
    confirmed: (date: string) => rows([{ local_date: date }]),
    unconfirmed: REMOVAL_UNCONFIRMED,
  },
];

const workoutRequest = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("http://localhost:4321/api/own-workout", { method: "POST", body, headers });

const redirect = (location: string) => new Response(null, { status: 302, headers: { Location: location } });

function destination(response: Response) {
  expect(response.status).toBe(302);
  const url = new URL(response.headers.get("Location") ?? "", "http://localhost:4321");
  return {
    path: url.pathname,
    error: url.searchParams.get("error"),
    day: url.searchParams.get("day") ?? undefined,
    // The link must not skip the message, which is at the top of the page.
    hash: url.hash || undefined,
  };
}

beforeEach(() => {
  // Only the clock: timers keep running.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

// The endpoint on its own, for a signed-in person.
async function submit(routes: FakeRoutes, body: BodyInit, headers: HeadersInit = {}) {
  const { client, requests, unexpected } = createFakeSupabase(routes);
  const locals = { supabase: client, user: FAKE_USER, authCheckFailed: false };
  const request = workoutRequest(body, headers);
  const response = await POST({ request, locals, redirect } as unknown as APIContext);
  expect(unexpected).toEqual([]);
  return { ...destination(response), requests, sent: requests.map((sent) => sent.route) };
}

describe("a change that the database confirms", () => {
  it("saves the whole workout in the person's own row, replacing an earlier entry for that day", async () => {
    const { path, error, requests, sent } = await submit({ ...READABLE, [SAVE]: [singleRow(workout())] }, saveForm());
    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
    expect(sent).toEqual([PROFILE, SAVE]);

    const [profileRead, save] = requests;
    expect(profileRead.url.searchParams.get("id")).toBe(`eq.${FAKE_USER.id}`);
    expect(save.body).toEqual({
      user_id: FAKE_USER.id,
      local_date: TODAY,
      type: "strength",
      intensity: "moderate",
      logged_at: NOW.toISOString(),
    });
    expect(save.url.searchParams.get("on_conflict")).toBe("user_id,local_date");
    expect(save.headers.get("Prefer")).toContain("resolution=merge-duplicates");
  });

  it("removes only the person's own entry for that day", async () => {
    const { path, error, requests, sent } = await submit(
      { ...READABLE, [REMOVE]: [rows([{ local_date: YESTERDAY }])] },
      removeForm(YESTERDAY),
    );
    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
    expect(sent).toEqual([PROFILE, REMOVE]);
    expect(requests[1].url.searchParams.getAll("user_id")).toEqual([`eq.${FAKE_USER.id}`]);
    expect(requests[1].url.searchParams.getAll("local_date")).toEqual([`eq.${YESTERDAY}`]);
  });

  it("accepts the removal of an entry that is already gone", async () => {
    const { path, error } = await submit({ ...READABLE, [REMOVE]: [rows([])] }, removeForm());
    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
  });
});

describe.each(ACTIONS)("the log window: $action", ({ form, route, confirmed }) => {
  it.each([
    ["today", TODAY],
    ["6 days ago", "2026-12-10"],
  ])("accepts %s", async (_, date) => {
    const result = await submit({ ...READABLE, [route]: [confirmed(date)] }, form(date));
    expect(result).toMatchObject({ path: "/dashboard", error: null, sent: [PROFILE, route] });
  });

  it.each([
    ["tomorrow", "2026-12-17"],
    ["7 days ago", "2026-12-09"],
  ])("refuses %s and writes nothing", async (_, date) => {
    const result = await submit(READABLE, form(date));
    expect(result).toMatchObject({ path: "/dashboard", error: OUTSIDE_WINDOW, day: date, sent: [PROFILE] });
  });

  it.each([
    // 23:30 UTC on Tuesday is already Wednesday in Warsaw, and still Tuesday in New York.
    ["Europe/Warsaw", "2026-12-16", "2026-12-09"],
    ["America/New_York", "2026-12-09", "2026-12-16"],
    // Without a stored zone, the app uses Europe/Warsaw.
    [null, "2026-12-16", "2026-12-09"],
  ])("follows the stored time zone %s", async (timezone, inside, outside) => {
    vi.setSystemTime(new Date("2026-12-15T23:30:00Z"));
    const routes = { [PROFILE]: [singleRow({ timezone })] };

    const accepted = await submit({ ...routes, [route]: [confirmed(inside)] }, form(inside));
    expect(accepted).toMatchObject({ error: null, sent: [PROFILE, route] });

    const refused = await submit(routes, form(outside));
    expect(refused).toMatchObject({ error: OUTSIDE_WINDOW, sent: [PROFILE] });
  });
});

describe("a write that is not confirmed", () => {
  const log = vi.spyOn(console, "error");
  beforeEach(() => {
    log.mockReset();
  });
  afterAll(() => {
    log.mockRestore();
  });

  // What the client gets from fetch when the 5-second limit passes.
  const timeout = (): never => {
    throw new DOMException("This operation was aborted", "AbortError");
  };

  describe.each(ACTIONS)("$action", ({ action, form, route, unconfirmed }) => {
    it.each<[string, Answer]>([
      ["a database error", failure()],
      ["a network failure", networkFailure],
      ["a timeout", timeout],
      ["an empty 200", { status: 200, body: null }],
      ["an empty 404", { status: 404, body: null }],
    ])("%s is never reported as success, and shows only the approved message", async (_, answer) => {
      const { path, error, day, hash, sent } = await submit({ ...READABLE, [route]: [answer] }, form(YESTERDAY));
      // Back on the day the person chose, so that trying again is for the same day.
      expect({ path, error, day, hash }).toEqual({ path: "/dashboard", error: unconfirmed, day: YESTERDAY });
      expect(sent).toEqual([PROFILE, route]);
      expect(log).toHaveBeenCalledTimes(1);
    });

    it("logs the status and error code, but never the database's text", async () => {
      const refusal = { code: "42501", message: "private message", details: "private details", hint: null };
      await submit({ ...READABLE, [route]: [{ status: 403, body: refusal }] }, form(TODAY));
      expect(log.mock.calls).toEqual([[`[own-workout] ${action} not confirmed: status 403, code "42501"`]]);
    });
  });

  it.each<[string, Answer]>([
    ["no returned row", singleRow(null)],
    ["a row for another day", singleRow(workout(YESTERDAY))],
    ["a row with another type", singleRow({ ...workout(), type: "cardio" })],
    ["a row with another intensity", singleRow({ ...workout(), intensity: "light" })],
  ])("a save answered with %s is not reported as saved", async (_, answer) => {
    const { path, error } = await submit({ ...READABLE, [SAVE]: [answer] }, saveForm());
    expect({ path, error }).toEqual({ path: "/dashboard", error: SAVE_UNCONFIRMED });
  });
});

describe("a submission that is refused writes nothing", () => {
  it.each<[string, BodyInit, HeadersInit]>([
    ["an unknown action", saveForm({ action: "delete" }), {}],
    ["an unknown type", saveForm({ type: "yoga" }), {}],
    ["an unknown intensity", saveForm({ intensity: "hard" }), {}],
    ["an invalid date", saveForm({ local_date: "2026-02-30" }), {}],
    ["an invalid date for a removal", removeForm("2026-02-30"), {}],
    ["a body that is not a form", "{}", { "Content-Type": "application/json" }],
  ])("%s", async (_, body, headers) => {
    const result = await submit({}, body, headers);
    expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, day: undefined, sent: [] });
  });

  describe.each(ACTIONS)("a profile that cannot be read: $action", ({ form }) => {
    it.each<[string, Answer]>([
      ["a failure", failure()],
      ["a network failure", networkFailure],
      ["a missing row", singleRow(null)],
      ["an empty reply", { status: 200, body: null }],
    ])("%s", async (_, answer) => {
      const result = await submit({ [PROFILE]: [answer] }, form(YESTERDAY));
      expect(result).toMatchObject({ path: "/dashboard", error: NOT_PROCESSED, day: YESTERDAY, sent: [PROFILE] });
    });
  });
});

describe("a submission without a signed-in person", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("explains a missing Supabase configuration on the sign-in page", async () => {
    const locals = { supabase: null, user: null, authCheckFailed: false };
    const response = await POST({ request: workoutRequest(saveForm()), locals, redirect } as unknown as APIContext);
    expect(destination(response)).toEqual({ path: "/auth/signin", error: "Supabase is not configured" });
  });

  // The real middleware, then the real endpoint. Any database request would be unexpected.
  async function submitThroughMiddleware(routes: FakeRoutes, headers: HeadersInit) {
    const { fetch, requests, unexpected } = createFakeFetch(routes);
    vi.stubGlobal("fetch", fetch);
    const request = workoutRequest(saveForm(), headers);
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
