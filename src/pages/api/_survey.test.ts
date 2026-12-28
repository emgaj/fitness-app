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
import { POST } from "@/pages/api/survey";

// The underscore in this file's name keeps Astro from turning it into a route.

vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "fake-key" }));

// Approved wording (context/changes/testing-survey-integrity/plan.md), written out so that a change to it fails here.
const SAVE_UNCONFIRMED = "We couldn't confirm that your survey was saved. Check your answers below and save again.";
const AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so your survey was not saved. Wait a moment, then open your survey again.";
const SIGNED_OUT = "You're signed out, so your survey was not saved. Sign in, then fill it in again.";

const TRAINERS = rows([
  { id: "caroline_girvan", display_name: "Caroline Girvan" },
  { id: "codziennie_fit", display_name: "CodziennieFit" },
]);

const validForm = () =>
  new URLSearchParams([
    ["goal", "weight_loss"],
    ["activity_last_month", "3_4"],
    ["cardio_experience", "occasional"],
    ["strength_experience", "regular_6m_plus"],
    ["training_days", "mon"],
    ["training_days", "tue"],
    ["training_days", "thu"],
    ["training_days", "fri"],
    ["training_days", "sun"],
    ["intense_days", "tue"],
    ["intense_days", "fri"],
    ["session_minutes", "45"],
    ["impact_allowed", "false"],
    ["preferred_trainers", "codziennie_fit"],
    ["timezone", "Asia/Tokyo"],
  ]);

const surveyRequest = (body: BodyInit, headers: HeadersInit = {}) =>
  new Request("http://localhost:4321/api/survey", { method: "POST", body, headers });

const redirect = (location: string) => new Response(null, { status: 302, headers: { Location: location } });

function destination(response: Response) {
  expect(response.status).toBe(302);
  const url = new URL(response.headers.get("Location") ?? "", "http://localhost:4321");
  return { path: url.pathname, error: url.searchParams.get("error") };
}

// The endpoint on its own, for a signed-in person.
async function submit(routes: FakeRoutes, request = surveyRequest(validForm())) {
  const { client, requests, unexpected } = createFakeSupabase(routes);
  const locals = { supabase: client, user: FAKE_USER, authCheckFailed: false };
  const response = await POST({ request, locals, redirect } as unknown as APIContext);
  expect(unexpected).toEqual([]);
  return { ...destination(response), requests, sent: requests.map((sent) => sent.route) };
}

describe("a valid submission", () => {
  it("stores exactly the submitted answers in the person's own row, then opens the dashboard", async () => {
    const startedAt = Date.now();
    const { path, error, requests, sent } = await submit({
      "GET trainers": [TRAINERS],
      "PATCH profiles": [singleRow({ id: FAKE_USER.id })],
    });

    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
    expect(sent).toEqual(["GET trainers", "PATCH profiles"]);
    expect(requests[1].url.searchParams.get("id")).toBe(`eq.${FAKE_USER.id}`);

    const { survey_completed_at: completedAt, ...answers } = requests[1].body as Record<string, unknown>;
    expect(answers).toEqual({
      goal: "weight_loss",
      activity_last_month: "3_4",
      cardio_experience: "occasional",
      strength_experience: "regular_6m_plus",
      training_days: ["mon", "tue", "thu", "fri", "sun"],
      intense_days: ["tue", "fri"],
      session_minutes: "45",
      impact_allowed: false,
      preferred_trainers: ["codziennie_fit"],
      timezone: "Asia/Tokyo",
      survey_version: 1,
    });
    expect(Date.parse(completedAt as string)).toBeGreaterThanOrEqual(startedAt);
    expect(Date.parse(completedAt as string)).toBeLessThanOrEqual(Date.now());
  });

  it("stores four training days", async () => {
    const form = validForm();
    form.delete("training_days", "sun");
    const { path, error, requests } = await submit(
      { "GET trainers": [TRAINERS], "PATCH profiles": [singleRow({ id: FAKE_USER.id })] },
      surveyRequest(form),
    );
    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
    expect(requests[1].body).toMatchObject({
      training_days: ["mon", "tue", "thu", "fri"],
      intense_days: ["tue", "fri"],
    });
  });

  it("stores three training days with one intense day", async () => {
    const form = validForm();
    for (const day of ["fri", "sun"]) form.delete("training_days", day);
    form.delete("intense_days", "fri");
    const { path, error, requests } = await submit(
      { "GET trainers": [TRAINERS], "PATCH profiles": [singleRow({ id: FAKE_USER.id })] },
      surveyRequest(form),
    );
    expect({ path, error }).toEqual({ path: "/dashboard", error: null });
    expect(requests[1].body).toMatchObject({ training_days: ["mon", "tue", "thu"], intense_days: ["tue"] });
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
  ])("%s is never reported as saved, and shows only the approved message", async (_, answer) => {
    const { path, error, sent } = await submit({ "GET trainers": [TRAINERS], "PATCH profiles": [answer] });
    expect({ path, error }).toEqual({ path: "/survey", error: SAVE_UNCONFIRMED });
    expect(sent).toEqual(["GET trainers", "PATCH profiles"]);
  });

  it("logs the status and error code, but never the database's text, which can hold survey answers", async () => {
    const refusal = { code: "23514", message: "private message", details: "private details", hint: null };
    await submit({ "GET trainers": [TRAINERS], "PATCH profiles": [{ status: 400, body: refusal }] });
    expect(log.mock.calls).toEqual([['[survey] save not confirmed: status 400, code "23514"']]);
  });

  it("says that the survey was not saved when the person has no profile row", async () => {
    const { path, error } = await submit({ "GET trainers": [TRAINERS], "PATCH profiles": [singleRow(null)] });
    expect({ path, error }).toEqual({
      path: "/survey",
      error: "Your profile could not be found, so the survey was not saved.",
    });
  });
});

describe("a submission that is refused writes nothing", () => {
  it("an invalid answer", async () => {
    const form = validForm();
    form.set("session_minutes", "90");
    const { path, error, sent } = await submit({ "GET trainers": [TRAINERS] }, surveyRequest(form));
    expect({ path, error }).toEqual({ path: "/survey", error: "Choose how long each session can be." });
    expect(sent).toEqual(["GET trainers"]);
  });

  it("a body that is not a form", async () => {
    const request = surveyRequest("{}", { "Content-Type": "application/json" });
    const { path, error, sent } = await submit({}, request);
    expect({ path, error }).toEqual({ path: "/survey", error: "Survey submission could not be read." });
    expect(sent).toEqual([]);
  });

  it.each([
    ["a failure", failure()],
    ["an empty reply", { status: 200, body: null }],
  ])("a trainer list that cannot be read: %s", async (_, answer) => {
    const { path, error, sent } = await submit({ "GET trainers": [answer] });
    expect({ path, error }).toEqual({
      path: "/survey",
      error: "We could not check the trainer list, so the survey was not saved. Please try again.",
    });
    expect(sent).toEqual(["GET trainers"]);
  });
});

describe("a submission without a signed-in person", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // The real middleware, then the real endpoint. Any database request would be unexpected.
  async function submitThroughMiddleware(routes: FakeRoutes, headers: HeadersInit) {
    const { fetch, requests, unexpected } = createFakeFetch(routes);
    vi.stubGlobal("fetch", fetch);
    const request = surveyRequest(validForm(), headers);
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

  const signedIn = { Cookie: sessionCookie(3600) };
  const authAnswer = (status: number) => ({ status, body: { message: "fake failure" } });

  it.each<[string, NonNullable<FakeRoutes[string]>[number]]>([
    ["a 500", authAnswer(500)],
    ["a 429", authAnswer(429)],
    ["a network failure", networkFailure],
  ])("explains an outage: %s from the sign-in check", async (_, answer) => {
    const { path, error, sent } = await submitThroughMiddleware({ "GET /auth/v1/user": [answer] }, signedIn);
    expect({ path, error }).toEqual({ path: "/auth/signin", error: AUTH_CHECK_FAILED });
    expect(sent).toEqual(["GET /auth/v1/user"]);
  });

  it("tells a person whose session was rejected that they are signed out", async () => {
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
