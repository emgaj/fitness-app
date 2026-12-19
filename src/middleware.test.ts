import type { APIContext } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeFetch, networkFailure, type FakeRoutes } from "@/lib/services/testing/fake-supabase";
import { onRequest } from "@/middleware";

// The real middleware and the real Supabase client: only the environment and the HTTP responses are fake.
const env = vi.hoisted((): { SUPABASE_URL?: string; SUPABASE_KEY?: string } => ({
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_KEY: "fake-key",
}));
vi.mock("astro:env/server", () => env);

const APPROVED_MESSAGE = "We couldn't check your sign-in. Wait a moment, then open your dashboard again.";
const NO_STORE = "private, no-cache, no-store, must-revalidate, max-age=0";
const USER = { id: "user-1", aud: "authenticated", email: "person@example.com" };

// The cookie @supabase/ssr stores. The client refreshes the session only once it has expired.
function sessionCookie(expiresIn: number) {
  const session = {
    access_token: "fake-access-token",
    refresh_token: "fake-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user: USER,
  };
  return `sb-supabase-auth-token=base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

const userAnswer = (status: number, body: unknown = { message: "fake failure" }): FakeRoutes => ({
  "GET /auth/v1/user": [{ status, body }],
});

async function visit(path: string, routes: FakeRoutes, { signedIn = true, expiresIn = 3600 } = {}) {
  const fake = createFakeFetch(routes);
  vi.stubGlobal("fetch", fake.fetch);

  const url = new URL(path, "http://localhost:4321");
  const setCookie = vi.fn();
  const locals = {} as App.Locals;
  const context = {
    request: new Request(url, { headers: signedIn ? { Cookie: sessionCookie(expiresIn) } : {} }),
    url,
    cookies: { set: setCookie },
    locals,
    redirect: (location: string) => new Response(null, { status: 302, headers: { Location: location } }),
  } as unknown as APIContext;
  const next = vi.fn(() => Promise.resolve(new Response("the page")));

  const response = await onRequest(context, next);
  if (!response) throw new Error("the middleware returned no response");

  expect(fake.unexpected).toEqual([]);
  expect(response.headers.get("Cache-Control")).toBe(NO_STORE);
  const location = response.headers.get("Location");
  return {
    reachedPage: next.mock.calls.length === 1,
    redirect: location === null ? null : new URL(location, url),
    location,
    authChecks: fake.requests.length,
    setCookie,
    locals,
  };
}

beforeEach(() => {
  env.SUPABASE_URL = "http://supabase.test";
  env.SUPABASE_KEY = "fake-key";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each(["/dashboard", "/survey"])("the sign-in check fails on %s", (path) => {
  it.each<[string, FakeRoutes]>([
    ["500", userAnswer(500)],
    ["503", userAnswer(503)],
    ["429", userAnswer(429)],
    ["a network failure", { "GET /auth/v1/user": [networkFailure] }],
  ])("%s redirects to sign-in with the approved message", async (_, routes) => {
    const { reachedPage, redirect, authChecks, setCookie } = await visit(path, routes);
    expect(authChecks).toBe(1);
    expect(reachedPage).toBe(false);
    expect(redirect?.pathname).toBe("/auth/signin");
    expect(redirect?.searchParams.get("error")).toBe(APPROVED_MESSAGE);
    // The session survives, so the person is signed in again once the service recovers.
    expect(setCookie).not.toHaveBeenCalled();
  });
});

describe.each(["/dashboard", "/survey"])("a person who is signed out on %s", (path) => {
  it.each([401, 403])("%i redirects to the plain sign-in page", async (status) => {
    const { reachedPage, location, authChecks } = await visit(path, userAnswer(status));
    expect(authChecks).toBe(1);
    expect(reachedPage).toBe(false);
    expect(location).toBe("/auth/signin");
  });

  // The client removes a session whose refresh is refused, so telling the person to wait would be wrong.
  it.each([400, 429])("an expired session whose refresh gets a %i redirects to the plain page", async (status) => {
    const refused: FakeRoutes = { "POST /auth/v1/token": [{ status, body: { message: "fake failure" } }] };
    const { reachedPage, location, authChecks, setCookie } = await visit(path, refused, { expiresIn: -60 });
    expect(authChecks).toBe(1);
    expect(setCookie).toHaveBeenCalledWith("sb-supabase-auth-token", "", expect.objectContaining({ maxAge: 0 }));
    expect(reachedPage).toBe(false);
    expect(location).toBe("/auth/signin");
  });

  it("no session redirects to the plain sign-in page without a request", async () => {
    const { reachedPage, location, authChecks } = await visit(path, {}, { signedIn: false });
    expect(authChecks).toBe(0);
    expect(reachedPage).toBe(false);
    expect(location).toBe("/auth/signin");
  });
});

describe("other requests", () => {
  it("lets a signed-in person reach the dashboard", async () => {
    const { reachedPage, locals } = await visit("/dashboard", userAnswer(200, USER));
    expect(reachedPage).toBe(true);
    expect(locals.user).toMatchObject({ id: USER.id });
  });

  it("redirects without a message when Supabase is not configured", async () => {
    const alarm = vi.spyOn(console, "error").mockImplementation(() => undefined);
    env.SUPABASE_URL = undefined;
    env.SUPABASE_KEY = undefined;
    const { reachedPage, location } = await visit("/dashboard", {});
    expect(reachedPage).toBe(false);
    expect(location).toBe("/auth/signin");
    expect(alarm).toHaveBeenCalledOnce();
  });

  it("still loads a public page when the sign-in check fails", async () => {
    const { reachedPage, locals } = await visit("/", userAnswer(500));
    expect(reachedPage).toBe(true);
    expect(locals.user).toBeNull();
  });
});
