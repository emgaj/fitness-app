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
import { POST } from "@/pages/api/session-confirmation";

// The underscore in this file's name keeps Astro from turning it into a route.

vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "fake-key" }));

// Approved wording (context/changes/session-confirmation/plan.md), written out so that a change to it fails here.
const SAVE_UNCONFIRMED = "We couldn't confirm that your answer was saved. Check it below and try again.";
const NOT_ASKABLE = "That session can't be updated anymore, so your answer was not saved.";
const NOT_PROCESSED = "We couldn't process your answer, so it was not saved. Try again.";
const SIGNED_OUT = "You're signed out, so your answer was not saved. Sign in, then answer again.";
const AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so your answer was not saved. Wait a moment, then open your dashboard again.";

// 16 December 2026 is a Wednesday. Monday and Tuesday have a proposal, so Tuesday is the day being asked about.
const NOW = new Date("2026-12-16T08:00:00.000Z");
const MONDAY = "2026-12-14";
const TUESDAY = "2026-12-15";
const WEDNESDAY = "2026-12-16";

const proposals = (...dates: string[]) =>
  rows(dates.map((local_date) => ({ local_date, type: "cardio", intensity: "moderate" })));
const stored = (local_date: string, happened: boolean) => singleRow({ local_date, happened });

const READABLE: FakeRoutes = {
  "GET profiles": [singleRow({ timezone: "Europe/Warsaw" })],
  "GET day_proposals": [proposals(MONDAY, TUESDAY)],
  "GET own_workouts": [rows([])],
};
const READS = ["GET profiles", "GET day_proposals", "GET own_workouts"];
const SAVE = "POST session_confirmations";

const answerForm = (local_date = TUESDAY, happened = "true") => new URLSearchParams({ local_date, happened });

const answerRequest = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("http://localhost:4321/api/session-confirmation", { method: "POST", body, headers });

const redirect = (location: string) => new Response(null, { status: 302, headers: { Location: location } });

function destination(response: Response) {
  expect(response.status).toBe(302);
  const url = new URL(response.headers.get("Location") ?? "", "http://localhost:4321");
  return { path: url.pathname, error: url.searchParams.get("error") };
}

beforeEach(() => {
  // Only the clock: timers keep running.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

// The endpoint on its own, for a signed-in person.
async function submit(routes: FakeRoutes, body: BodyInit = answerForm(), headers: HeadersInit = {}) {
  const { client, requests, unexpected } = createFakeSupabase(routes);
  const locals = { supabase: client, user: FAKE_USER, authCheckFailed: false };
  const request = answerRequest(body, headers);
  const response = await POST({ request, locals, redirect } as unknown as APIContext);
  expect(unexpected).toEqual([]);
  return { ...destination(response), requests, sent: requests.map((sent) => sent.route) };
}

describe("an answer for the day being asked about", () => {
  // A first answer and a changed one are the same request: the upsert replaces the row on a conflict.
  it.each([
    ["a first answer", "true", true],
    ["a changed answer", "false", false],
  ])("%s is stored in the person's own row, then the dashboard opens", async (_, happened, expected) => {
    const { path, error, requests, sent } = await submit(
      { ...READABLE, [SAVE]: [stored(TUESDAY, expected)] },
      answerForm(TUESDAY, happened),
    );
    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
    expect(sent).toEqual([...READS, SAVE]);

    const [profileRead, proposalsRead, workoutsRead, save] = requests;
    expect(profileRead.url.searchParams.get("id")).toBe(`eq.${FAKE_USER.id}`);
    expect(proposalsRead.url.searchParams.get("user_id")).toBe(`eq.${FAKE_USER.id}`);
    expect(proposalsRead.url.searchParams.getAll("local_date")).toEqual(["gte.2026-12-10", `lt.${WEDNESDAY}`]);

    expect(workoutsRead.url.searchParams.get("user_id")).toBe(`eq.${FAKE_USER.id}`);
    expect(workoutsRead.url.searchParams.getAll("local_date")).toEqual(["gte.2026-12-10", `lt.${WEDNESDAY}`]);

    expect(save.body).toEqual({
      user_id: FAKE_USER.id,
      local_date: TUESDAY,
      happened: expected,
      answered_at: NOW.toISOString(),
    });
    expect(save.url.searchParams.get("on_conflict")).toBe("user_id,local_date");
    expect(save.headers.get("Prefer")).toContain("resolution=merge-duplicates");
  });

  it.each([
    // 23:30 UTC on Tuesday is already Wednesday in Warsaw, and still Tuesday in New York.
    ["Europe/Warsaw", TUESDAY],
    ["America/New_York", MONDAY],
    // Without a stored zone, the app uses Europe/Warsaw.
    [null, TUESDAY],
  ])("the stored time zone %s makes %s the day that can be answered", async (timezone, askable) => {
    vi.setSystemTime(new Date("2026-12-15T23:30:00Z"));
    const routes = { ...READABLE, "GET profiles": [singleRow({ timezone })] };

    const accepted = await submit({ ...routes, [SAVE]: [stored(askable, true)] }, answerForm(askable));
    expect(accepted).toMatchObject({ path: "/dashboard", error: null, sent: [...READS, SAVE] });

    const refused = await submit(routes, answerForm(askable === TUESDAY ? MONDAY : TUESDAY));
    expect(refused).toMatchObject({ path: "/dashboard", error: NOT_ASKABLE, sent: READS });
  });
});

describe("a save that fails", () => {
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

  it.each<[string, NonNullable<FakeRoutes[string]>[number]]>([
    ["a database error", failure()],
    ["a network failure", networkFailure],
    ["a timeout", timeout],
    ["an empty 200", { status: 200, body: null }],
    ["an empty 404", { status: 404, body: null }],
    ["no returned row", singleRow(null)],
    ["a row with another answer", stored(TUESDAY, false)],
    ["a row for another day", stored(MONDAY, true)],
  ])("%s is never reported as saved, and shows only the approved message", async (_, answer) => {
    const { path, error, sent } = await submit({ ...READABLE, [SAVE]: [answer] });
    expect({ path, error }).toEqual({ path: "/dashboard", error: SAVE_UNCONFIRMED });
    expect(sent).toEqual([...READS, SAVE]);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("logs the status and error code, but never the database's text", async () => {
    const refusal = { code: "23503", message: "private message", details: "private details", hint: null };
    await submit({ ...READABLE, [SAVE]: [{ status: 409, body: refusal }] });
    expect(log.mock.calls).toEqual([['[session-confirmation] save not confirmed: status 409, code "23503"']]);
  });
});

describe("a submission that is refused writes nothing", () => {
  it.each([
    ["an older day with a proposal", MONDAY],
    ["today", WEDNESDAY],
    ["a future day", "2026-12-17"],
    ["a date without a proposal", "2026-12-13"],
  ])("%s", async (_, date) => {
    const routes = { ...READABLE, "GET day_proposals": [proposals(MONDAY, TUESDAY, WEDNESDAY)] };
    const { path, error, sent } = await submit(routes, answerForm(date));
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_ASKABLE });
    expect(sent).toEqual(READS);
  });

  // D3 of week-reshaping: the workout is that day's session, and no older day is asked about instead.
  it.each([
    ["the day being asked about, when it has an own workout", TUESDAY],
    ["an older day, when the latest one has an own workout", MONDAY],
  ])("%s", async (_, date) => {
    const routes = { ...READABLE, "GET own_workouts": [rows([{ local_date: TUESDAY }])] };
    const { path, error, sent } = await submit(routes, answerForm(date));
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_ASKABLE });
    expect(sent).toEqual(READS);
  });

  it("any day when there is no proposal", async () => {
    const { path, error, sent } = await submit({ ...READABLE, "GET day_proposals": [proposals()] });
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_ASKABLE });
    expect(sent).toEqual(READS);
  });

  it.each<[string, BodyInit, HeadersInit]>([
    ["an invalid date", answerForm("2026-02-30"), {}],
    ["an invalid answer", answerForm(TUESDAY, "maybe"), {}],
    ["a missing date", new URLSearchParams({ happened: "true" }), {}],
    ["a missing answer", new URLSearchParams({ local_date: TUESDAY }), {}],
    ["a body that is not a form", "{}", { "Content-Type": "application/json" }],
  ])("%s", async (_, body, headers) => {
    const { path, error, sent } = await submit({}, body, headers);
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_PROCESSED });
    expect(sent).toEqual([]);
  });

  it.each([
    ["a failure", failure()],
    ["a network failure", networkFailure],
    ["a missing row", singleRow(null)],
    ["an empty reply", { status: 200, body: null }],
  ])("a profile that cannot be read: %s", async (_, answer) => {
    const { path, error, sent } = await submit({ "GET profiles": [answer] });
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_PROCESSED });
    expect(sent).toEqual(["GET profiles"]);
  });

  it.each([
    ["a failure", failure()],
    ["a network failure", networkFailure],
    ["an empty reply", { status: 200, body: null }],
  ])("proposals that cannot be read: %s", async (_, answer) => {
    const { path, error, sent } = await submit({ ...READABLE, "GET day_proposals": [answer] });
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_PROCESSED });
    expect(sent).toEqual(["GET profiles", "GET day_proposals"]);
  });

  it.each([
    ["a failure", failure()],
    ["a network failure", networkFailure],
    ["an empty reply", { status: 200, body: null }],
  ])("own workouts that cannot be read: %s", async (_, answer) => {
    const { path, error, sent } = await submit({ ...READABLE, "GET own_workouts": [answer] });
    expect({ path, error }).toEqual({ path: "/dashboard", error: NOT_PROCESSED });
    expect(sent).toEqual(READS);
  });
});

describe("a submission without a signed-in person", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("explains a missing Supabase configuration on the sign-in page", async () => {
    const locals = { supabase: null, user: null, authCheckFailed: false };
    const response = await POST({ request: answerRequest(answerForm()), locals, redirect } as unknown as APIContext);
    expect(destination(response)).toEqual({ path: "/auth/signin", error: "Supabase is not configured" });
  });

  // The real middleware, then the real endpoint. Any database request would be unexpected.
  async function submitThroughMiddleware(routes: FakeRoutes, headers: HeadersInit) {
    const { fetch, requests, unexpected } = createFakeFetch(routes);
    vi.stubGlobal("fetch", fetch);
    const request = answerRequest(answerForm(), headers);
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

  it.each<[string, NonNullable<FakeRoutes[string]>[number]]>([
    ["a 500", authAnswer(500)],
    ["a 429", authAnswer(429)],
    ["a network failure", networkFailure],
  ])("explains an outage: %s from the sign-in check", async (_, answer) => {
    const signedIn = { Cookie: sessionCookie(3600) };
    const { path, error, sent } = await submitThroughMiddleware({ "GET /auth/v1/user": [answer] }, signedIn);
    expect({ path, error }).toEqual({ path: "/auth/signin", error: AUTH_CHECK_FAILED });
    expect(sent).toEqual(["GET /auth/v1/user"]);
  });

  it("tells a person whose session was rejected that they are signed out", async () => {
    const signedIn = { Cookie: sessionCookie(3600) };
    const { path, error, sent } = await submitThroughMiddleware({ "GET /auth/v1/user": [authAnswer(401)] }, signedIn);
    expect({ path, error }).toEqual({ path: "/auth/signin", error: SIGNED_OUT });
    expect(sent).toEqual(["GET /auth/v1/user"]);
  });

  it("tells a person without a session that they are signed out", async () => {
    const { path, error, sent } = await submitThroughMiddleware({}, {});
    expect({ path, error }).toEqual({ path: "/auth/signin", error: SIGNED_OUT });
    expect(sent).toEqual([]);
  });
});
