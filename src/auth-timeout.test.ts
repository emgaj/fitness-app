import type { APIContext, APIRoute } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FAKE_USER, sessionCookie } from "@/lib/services/testing/fake-session";
import { onRequest } from "@/middleware";
import { POST as signIn } from "@/pages/api/auth/signin";
import { POST as signOut } from "@/pages/api/auth/signout";
import { POST as signUp } from "@/pages/api/auth/signup";
import { POST as saveSurvey } from "@/pages/api/survey";

// Supabase Auth that does not answer, seen through the real middleware, endpoints and client. Time is fake.

vi.mock("astro:env/server", () => ({ SUPABASE_URL: "http://supabase.test", SUPABASE_KEY: "fake-key" }));

// Approved wording, written out so that a change to it fails here.
const PAGE_MESSAGE = "We couldn't check your sign-in. Wait a moment, then open your dashboard again.";
const SURVEY_MESSAGE =
  "We couldn't check your sign-in, so your survey was not saved. Wait a moment, then open your survey again.";
const SIGN_IN_MESSAGE = "We couldn't sign you in. Wait a moment, then try again.";

const LIMIT = 5000;
const VALID = 3600;
const EXPIRED = -60;

type Answer = () => Promise<Response>;
const unreachable: Answer = () => Promise.reject(new TypeError("fetch failed"));
const answer =
  (status: number, body: unknown = { message: "fake failure" }): Answer =>
  () =>
    Promise.resolve(Response.json(body, { status }));
const after =
  (ms: number, next: Answer): Answer =>
  () =>
    new Promise((resolve) => setTimeout(resolve, ms)).then(next);

// Requests without an answer here hang. Like the real fetch, they end only when their signal is aborted.
function stubAuth(answers: Partial<Record<string, Answer>> = {}) {
  const sent: string[] = [];
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    const route = `${init?.method ?? "GET"} ${input.replace("http://supabase.test/auth/v1", "")}`;
    sent.push(route);
    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("This operation was aborted", "AbortError"));
      });
      answers[route]?.().then(resolve, reject);
    });
  });
  return sent;
}

const page: APIRoute = () => new Response("the page");

function open(path: string, endpoint: APIRoute, { expiresIn, form }: { expiresIn?: number; form?: object } = {}) {
  const url = new URL(path, "http://localhost:4321");
  const setCookie = vi.fn();
  const context = {
    request: new Request(url, {
      headers: expiresIn === undefined ? {} : { Cookie: sessionCookie(expiresIn) },
      ...(form && { method: "POST", body: new URLSearchParams({ ...form }) }),
    }),
    url,
    cookies: { set: setCookie },
    locals: {},
    redirect: (location: string) => new Response(null, { status: 302, headers: { Location: location } }),
  } as unknown as APIContext;

  const settled = vi.fn<(result: { path: string | null; error: string | null }) => void>();
  void Promise.resolve(onRequest(context, async () => endpoint(context))).then((response) => {
    const location = response?.headers.get("Location");
    const target = location ? new URL(location, url) : null;
    settled({ path: target?.pathname ?? null, error: target?.searchParams.get("error") ?? null });
  });
  return { settled, setCookie };
}

async function expectAnswerAt(ms: number, settled: ReturnType<typeof open>["settled"]) {
  await vi.advanceTimersByTimeAsync(ms - 1);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toHaveBeenCalledOnce();
  return settled.mock.calls[0][0];
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each<[string, APIRoute, string]>([
  ["/dashboard", page, PAGE_MESSAGE],
  ["/survey", page, PAGE_MESSAGE],
  ["/api/survey", saveSurvey, SURVEY_MESSAGE],
])("the sign-in check on %s", (path, endpoint, message) => {
  const REFRESH = "POST /token?grant_type=refresh_token";

  it.each<[string, number, Partial<Record<string, Answer>>]>([
    ["a valid session, Auth hangs", VALID, {}],
    ["an expired session, Auth hangs", EXPIRED, {}],
    ["an expired session, Auth is unreachable", EXPIRED, { [REFRESH]: unreachable }],
    ["an expired session, Auth answers 503", EXPIRED, { [REFRESH]: answer(503) }],
  ])("ends after 5 seconds and keeps the session: %s", async (_, expiresIn, answers) => {
    const sent = stubAuth(answers);
    const { settled, setCookie } = open(path, endpoint, { expiresIn });

    expect(await expectAnswerAt(LIMIT, settled)).toEqual({ path: "/auth/signin", error: message });
    expect(sent).not.toEqual([]);

    // The client keeps retrying on its own for up to 30 s. A token renewed now could not reach the browser.
    const sentInTime = sent.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sent).toHaveLength(sentInTime);
    expect(setCookie).not.toHaveBeenCalled();
  });
});

describe("the sign-in check elsewhere", () => {
  it("lets a public page load, as signed out", async () => {
    stubAuth();
    const { settled } = open("/", page, { expiresIn: VALID });
    expect(await expectAnswerAt(LIMIT, settled)).toEqual({ path: null, error: null });
  });

  it("stores a session that is renewed slowly but in time", async () => {
    const renewed = {
      access_token: "new-access-token",
      refresh_token: "new-refresh-token",
      token_type: "bearer",
      expires_in: 3600,
      user: FAKE_USER,
    };
    stubAuth({
      "POST /token?grant_type=refresh_token": after(4000, answer(200, renewed)),
      "GET /user": answer(200, FAKE_USER),
    });
    const { settled, setCookie } = open("/dashboard", page, { expiresIn: EXPIRED });
    expect(await expectAnswerAt(4000, settled)).toEqual({ path: null, error: null });
    expect(setCookie).toHaveBeenCalledWith(
      "sb-supabase-auth-token",
      expect.stringMatching(/^base64-/),
      expect.anything(),
    );
  });
});

describe("the sign-in form", () => {
  const ROUTE = "POST /token?grant_type=password";
  const form = { email: "person@example.com", password: "fake-password" };

  it("gives up after 5 seconds with the approved message", async () => {
    const sent = stubAuth();
    const { settled } = open("/api/auth/signin", signIn, { form });
    expect(await expectAnswerAt(LIMIT, settled)).toEqual({ path: "/auth/signin", error: SIGN_IN_MESSAGE });
    expect(sent).toEqual([ROUTE]);
  });

  it.each<[string, Answer, string]>([
    ["a network failure", unreachable, SIGN_IN_MESSAGE],
    ["a 503", answer(503), SIGN_IN_MESSAGE],
    ["a wrong password", answer(400, { message: "Invalid login credentials" }), "Invalid login credentials"],
  ])("explains %s", async (_, response, message) => {
    stubAuth({ [ROUTE]: response });
    const { settled } = open("/api/auth/signin", signIn, { form });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toHaveBeenCalledExactlyOnceWith({ path: "/auth/signin", error: message });
  });
});

describe("sign-out", () => {
  it("gives up after 5 seconds and still removes the session from the browser", async () => {
    stubAuth({ "GET /user": answer(200, FAKE_USER) });
    const { settled, setCookie } = open("/api/auth/signout", signOut, { expiresIn: VALID, form: {} });
    expect(await expectAnswerAt(LIMIT, settled)).toEqual({ path: "/", error: null });
    expect(setCookie).toHaveBeenCalledWith("sb-supabase-auth-token", "", expect.objectContaining({ maxAge: 0 }));
  });

  it("does not wait for the retries of an expired session", async () => {
    stubAuth();
    const { settled } = open("/api/auth/signout", signOut, { expiresIn: EXPIRED, form: {} });
    // The check, then the sign-out itself.
    expect(await expectAnswerAt(LIMIT + LIMIT + 500, settled)).toEqual({ path: "/", error: null });
  });
});

it("a slow sign-up is not cut off, because the account may already exist", async () => {
  const sent = stubAuth({ "POST /signup": after(20_000, answer(200, FAKE_USER)) });
  const { settled } = open("/api/auth/signup", signUp, {
    form: { email: "new@example.com", password: "fake-password" },
  });
  // The client prepares a sign-up with real cryptography, which the fake clock does not control.
  await vi.waitFor(() => {
    expect(sent).toEqual(["POST /signup"]);
  });
  await vi.advanceTimersByTimeAsync(19_000);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(settled).toHaveBeenCalledExactlyOnceWith({ path: "/auth/confirm-email", error: null });
});
