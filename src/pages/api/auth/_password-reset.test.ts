import type { APIContext, APIRoute } from "astro";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accessToken, FAKE_USER, sessionCookie } from "@/lib/services/testing/fake-session";
import { onRequest } from "@/middleware";
import { POST as requestReset } from "@/pages/api/auth/forgot-password";
import { POST as saveNewPassword } from "@/pages/api/auth/new-password";
import { POST as useLink } from "@/pages/api/auth/reset-link";

// The reset endpoints behind the real middleware, with the real Supabase client. HTTP and time are fake.

const config = vi.hoisted((): { SUPABASE_URL?: string; SUPABASE_KEY: string } => ({
  SUPABASE_URL: "http://supabase.test",
  SUPABASE_KEY: "fake-key",
}));
vi.mock("astro:env/server", () => config);

// Approved wording, written out so that a change to it fails here.
const NOT_SENT = "We couldn't send a link. Wait a moment, then try again.";
const LINK_REJECTED = "This link is invalid, has expired or was already used. Request a new one below.";
const LINK_UNCHECKED = "We couldn't check your link. Wait a moment, then press Continue again.";
const SESSION_UNCHECKED =
  "We couldn't check your reset link, so your password was not changed. Wait a moment, then try again.";
const SAVE_UNCONFIRMED = "We couldn't confirm that your password was changed. Wait a moment, then try again.";
const SAME_PASSWORD = "That's already your password, so nothing was changed. Choose a different one or keep using it.";

const EMAIL = "person@example.com";
const TOKEN = "fake-token-hash";
const PASSWORD = "brand-new-password";

type Answer = () => Promise<Response>;
const answer =
  (status: number, body: unknown = {}): Answer =>
  () =>
    Promise.resolve(Response.json(body, { status }));
const refusal = (status: number, code: string) => answer(status, { code: status, error_code: code, msg: "raw text" });
const unreachable: Answer = () => Promise.reject(new TypeError("fetch failed"));
const hangs: Answer = () => new Promise(() => undefined);

interface Sent {
  route: string;
  body: unknown;
  authorization: string | null;
}

// A request without an answer here is unexpected and fails the test through `sent`.
function stubAuth(answers: Partial<Record<string, Answer>>) {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
    const route = `${init?.method ?? "GET"} ${input.replace("http://supabase.test/auth/v1", "")}`;
    sent.push({
      route,
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null,
      authorization: new Headers(init?.headers).get("Authorization"),
    });
    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(new DOMException("This operation was aborted", "AbortError"));
      });
      (answers[route] ?? answer(500, { msg: `unexpected request: ${route}` }))().then(resolve, reject);
    });
  });
  return sent;
}

interface Result {
  status: number;
  path: string;
  params: Record<string, string>;
  // The part behind the #, only when there is one. A redirect that loses it loses the session from the link.
  hash?: string;
}

function submit(path: string, endpoint: APIRoute, form: Record<string, string>, cookie?: string) {
  const url = new URL(path, "http://localhost:4321");
  const setCookie = vi.fn();
  const waitUntil = vi.fn();
  const context = {
    request: new Request(url, {
      method: "POST",
      headers: cookie ? { Cookie: cookie } : {},
      body: new URLSearchParams(form),
    }),
    url,
    cookies: { set: setCookie },
    locals: { cfContext: { waitUntil } },
    redirect: (location: string) => new Response(null, { status: 302, headers: { Location: location } }),
  } as unknown as APIContext;

  const settled = vi.fn<(result: Result) => void>();
  void Promise.resolve(onRequest(context, async () => endpoint(context))).then((response) => {
    if (!response) throw new Error("no response");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    const target = new URL(response.headers.get("Location") ?? "", url);
    settled({
      status: response.status,
      path: target.pathname,
      params: Object.fromEntries(target.searchParams),
      ...(target.hash && { hash: target.hash }),
    });
  });
  return { settled, setCookie, waitUntil };
}

const redirect = (path: string, params: Record<string, string> = {}): Result => ({ status: 302, path, params });

async function resultOf({ settled }: ReturnType<typeof submit>) {
  await vi.waitFor(() => {
    expect(settled).toHaveBeenCalledOnce();
  });
  return settled.mock.calls[0][0];
}

async function expectAnswerAt(ms: number, { settled }: ReturnType<typeof submit>) {
  await vi.advanceTimersByTimeAsync(ms - 1);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toHaveBeenCalledOnce();
  return settled.mock.calls[0][0];
}

const log = vi.fn<(message: string) => void>();

beforeEach(() => {
  vi.useFakeTimers();
  log.mockReset();
  vi.spyOn(console, "error").mockImplementation(log);
});

afterEach(() => {
  config.SUPABASE_URL = "http://supabase.test";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("asking for a reset email", () => {
  // The email must lead back to this page of the app.
  const ROUTE = `POST /recover?redirect_to=${encodeURIComponent("http://localhost:4321/auth/reset-link")}`;
  const ask = (email = EMAIL, cookie?: string) => submit("/api/auth/forgot-password", requestReset, { email }, cookie);

  // Supabase gives the first answer for every address. The others happen only when the address has an account.
  it.each<[string, Answer, string | null]>([
    ["accepted", answer(200), null],
    ["asked again too soon", refusal(429, "over_email_send_rate_limit"), "status 429, code over_email_send_rate_limit"],
    ["the email could not be sent", refusal(500, "unexpected_failure"), "status 500, code none"],
    ["the server timed out while sending", answer(504), "status 504, code none"],
    ["sending takes longer than the answer", hangs, null],
  ])("gives the same answer, cookies and time: %s", async (_, response, logged) => {
    const sent = stubAuth({ [ROUTE]: response });
    const submission = ask();
    expect(await expectAnswerAt(2000, submission)).toEqual(redirect("/auth/reset-sent"));
    expect(submission.setCookie).not.toHaveBeenCalled();
    expect(sent.map(({ route }) => route)).toEqual([ROUTE]);
    expect(sent[0].body).toMatchObject({ email: EMAIL, code_challenge: null });

    expect(log.mock.calls).toEqual(logged ? [[`[password-reset] request failed: ${logged}`]] : []);
  });

  it.each<[string, Answer]>([
    ["no response", unreachable],
    ["502", answer(502)],
    ["503", answer(503)],
    ["too many requests", refusal(429, "over_request_rate_limit")],
  ])("reports a failure that cannot depend on the address, at the same time: %s", async (_, response) => {
    stubAuth({ [ROUTE]: response });
    const submission = ask();
    expect(await expectAnswerAt(2000, submission)).toEqual(redirect("/auth/forgot-password", { error: NOT_SENT }));
    expect(submission.setCookie).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(EMAIL);
  });

  it("keeps sending after the answer, for as long as it takes", async () => {
    let finish: (response: Response) => void = () => undefined;
    stubAuth({ [ROUTE]: () => new Promise((resolve) => (finish = resolve)) });
    const submission = ask();
    await expectAnswerAt(2000, submission);

    const background = submission.waitUntil.mock.calls[0][0] as Promise<unknown>;
    const done = vi.fn();
    void background.then(done);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(done).not.toHaveBeenCalled();
    finish(Response.json({}));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toHaveBeenCalledOnce();
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ["", "Email is required"],
    ["person", "Enter a valid email address"],
  ])("refuses the address %j without sending anything", async (email, error) => {
    const sent = stubAuth({});
    expect(await resultOf(ask(email))).toEqual(redirect("/auth/forgot-password", { error }));
    expect(sent).toEqual([]);
  });

  it("says so when Supabase is not configured", async () => {
    config.SUPABASE_URL = undefined;
    const sent = stubAuth({});
    expect(await resultOf(ask())).toEqual(redirect("/auth/forgot-password", { error: "Supabase is not configured" }));
    expect(sent).toEqual([]);
  });
});

describe("using the emailed link", () => {
  const ROUTE = "POST /verify";
  const session = {
    access_token: "new-access-token",
    refresh_token: "new-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    user: FAKE_USER,
  };
  const press = (form: Record<string, string> = { token_hash: TOKEN }) => submit("/api/auth/reset-link", useLink, form);
  const retry = redirect("/auth/reset-link", { token_hash: TOKEN, error: LINK_UNCHECKED });

  it("stores the session and opens the new-password page", async () => {
    const sent = stubAuth({ [ROUTE]: answer(200, session) });
    const submission = press();
    expect(await resultOf(submission)).toEqual(redirect("/auth/new-password"));
    expect(sent.map(({ route }) => route)).toEqual([ROUTE]);
    expect(sent[0].body).toMatchObject({ type: "recovery", token_hash: TOKEN });
    expect(submission.setCookie).toHaveBeenCalledWith(
      "sb-supabase-auth-token",
      expect.stringMatching(/^base64-/),
      expect.anything(),
    );
  });

  it.each<[string, Answer, Result, string | null]>([
    [
      "expired, used or invented",
      refusal(403, "otp_expired"),
      redirect("/auth/forgot-password", { error: LINK_REJECTED }),
      null,
    ],
    ["too many attempts", refusal(429, "over_request_rate_limit"), retry, "status 429, code over_request_rate_limit"],
    ["a 500", refusal(500, "unexpected_failure"), retry, "status 500, code none"],
    ["a 503", answer(503), retry, "status 503, code none"],
    ["no response", unreachable, retry, "status 0, code none"],
    ["an answer without a session", answer(200), retry, "status none, code none"],
  ])("explains %s, stores no session and logs only the cause", async (_, response, expected, logged) => {
    stubAuth({ [ROUTE]: response });
    const submission = press();
    expect(await resultOf(submission)).toEqual(expected);
    expect(submission.setCookie).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual(logged ? [[`[password-reset] link check failed: ${logged}`]] : []);
  });

  it("gives up after 5 seconds", async () => {
    stubAuth({ [ROUTE]: hangs });
    expect(await expectAnswerAt(5000, press())).toEqual(retry);
  });

  it.each([{}, { token_hash: "" }])("refuses a link without a token: %j", async (form) => {
    const sent = stubAuth({});
    expect(await resultOf(press(form as Record<string, string>))).toEqual(
      redirect("/auth/forgot-password", { error: LINK_REJECTED }),
    );
    expect(sent).toEqual([]);
  });
});

describe("using Supabase's default link, which brings a finished session", () => {
  const ROUTE = "GET /user";
  const fromLink = () => ({ access_token: accessToken("otp", 60), refresh_token: "fake-refresh-token" });
  const press = (form: Record<string, string> = fromLink()) => submit("/api/auth/reset-link", useLink, form);
  const rejected = redirect("/auth/forgot-password", { error: LINK_REJECTED });
  // Back to the page with the same session, so that Continue can be pressed again.
  const retry = (form: Record<string, string>): Result => ({
    ...redirect("/auth/reset-link", { error: LINK_UNCHECKED }),
    hash: `#${new URLSearchParams(form).toString()}`,
  });

  it("has Supabase check the session, stores it and opens the new-password page", async () => {
    const sent = stubAuth({ [ROUTE]: answer(200, FAKE_USER) });
    const form = fromLink();
    const submission = press(form);
    expect(await resultOf(submission)).toEqual(redirect("/auth/new-password"));
    // Once before the browser's session is touched, and once by the client as it stores the new one.
    const check = { route: ROUTE, body: null, authorization: `Bearer ${form.access_token}` };
    expect(sent).toEqual([check, check]);
    expect(submission.setCookie).toHaveBeenCalledWith(
      "sb-supabase-auth-token",
      expect.stringMatching(/^base64-/),
      expect.anything(),
    );
  });

  it.each<[string, Answer]>([
    ["a forged session", refusal(403, "bad_jwt")],
    ["a session that has ended", refusal(403, "session_not_found")],
  ])("refuses %s and stores no session", async (_, response) => {
    stubAuth({ [ROUTE]: response });
    const submission = press();
    expect(await resultOf(submission)).toEqual(rejected);
    expect(submission.setCookie).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it.each<[string, Answer, string]>([
    ["a 503", answer(503), "status 503, code none"],
    ["no response", unreachable, "status 0, code none"],
  ])("keeps the link's session for another try after %s, and logs only the cause", async (_, response, logged) => {
    stubAuth({ [ROUTE]: response });
    const form = fromLink();
    const submission = press(form);
    expect(await resultOf(submission)).toEqual(retry(form));
    expect(submission.setCookie).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([[`[password-reset] link check failed: ${logged}`]]);
  });

  it("gives up after 5 seconds", async () => {
    stubAuth({ [ROUTE]: hangs });
    const form = fromLink();
    expect(await expectAnswerAt(5000, press(form))).toEqual(retry(form));
  });

  // Without this check, the client would trade the refresh token for whatever session it belongs to.
  it.each([
    ["has expired", -60],
    ["has no expiry", null],
  ])("does not use the refresh token when Supabase refuses the access token, which %s", async (_, expiresIn) => {
    const other = { access_token: accessToken("password", 60), refresh_token: "other", token_type: "bearer" };
    const sent = stubAuth({
      [ROUTE]: refusal(403, "bad_jwt"),
      "POST /token?grant_type=refresh_token": answer(200, { ...other, expires_in: 3600, user: FAKE_USER }),
    });
    const submission = press({ ...fromLink(), access_token: accessToken("otp", 60, expiresIn) });
    expect(await resultOf(submission)).toEqual(rejected);
    expect(sent.map(({ route }) => route)).toEqual([ROUTE]);
    expect(submission.setCookie).not.toHaveBeenCalled();
  });

  it("leaves the person signed in when the link's session has ended", async () => {
    const existing = accessToken("password", 60);
    const form = fromLink();
    const sent: (string | null)[] = [];
    // The middleware's check of the existing session succeeds; only the link's session is refused.
    vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
      const authorization = new Headers(init?.headers).get("Authorization");
      sent.push(authorization);
      return authorization === `Bearer ${existing}` ? answer(200, FAKE_USER)() : refusal(403, "session_not_found")();
    });
    const submission = submit("/api/auth/reset-link", useLink, form, sessionCookie(3600, existing));
    expect(await resultOf(submission)).toEqual(rejected);
    expect(sent).toEqual([`Bearer ${existing}`, `Bearer ${form.access_token}`]);
    expect(submission.setCookie).not.toHaveBeenCalled();
  });

  it("stores nothing when the check answers after the 5 seconds", async () => {
    let finish: (response: Response) => void = () => undefined;
    const sent = stubAuth({ [ROUTE]: () => new Promise((resolve) => (finish = resolve)) });
    const form = fromLink();
    const submission = press(form);
    expect(await expectAnswerAt(5000, submission)).toEqual(retry(form));
    finish(Response.json(FAKE_USER));
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toHaveLength(1);
    expect(submission.setCookie).not.toHaveBeenCalled();
  });

  it("refuses a malformed session", async () => {
    stubAuth({ [ROUTE]: refusal(403, "bad_jwt") });
    const malformed = `header.${accessToken("otp", 60).split(".")[1]}.signature`;
    expect(await resultOf(press({ ...fromLink(), access_token: malformed }))).toEqual(rejected);
  });

  it.each<[string, () => Record<string, string>]>([
    ["signed in with a password", () => ({ ...fromLink(), access_token: accessToken("password", 60) })],
    ["opened over an hour ago", () => ({ ...fromLink(), access_token: accessToken("otp", 3700) })],
    ["without a refresh token", () => ({ ...fromLink(), refresh_token: "" })],
    ["unreadable", () => ({ ...fromLink(), access_token: "nonsense" })],
  ])("refuses a session without asking Supabase: %s", async (_, form) => {
    const sent = stubAuth({});
    expect(await resultOf(press(form()))).toEqual(rejected);
    expect(sent).toEqual([]);
  });
});

describe("saving the new password", () => {
  const CHECK = "GET /user";
  const SAVE = "PUT /user";
  const save = (
    cookie: string | undefined = sessionCookie(3600, accessToken("otp", 60)),
    form: Record<string, string> = { password: PASSWORD, confirmPassword: PASSWORD },
  ) => submit("/api/auth/new-password", saveNewPassword, form, cookie);
  const signedIn = { [CHECK]: answer(200, FAKE_USER) };
  const startOver = redirect("/auth/forgot-password", { error: LINK_REJECTED });
  const tryAgain = (error: string) => redirect("/auth/new-password", { error });

  it("sends the password as the person from the link, then confirms", async () => {
    const sent = stubAuth({ ...signedIn, [SAVE]: answer(200, FAKE_USER) });
    const token = accessToken("otp", 60);
    expect(await resultOf(save(sessionCookie(3600, token)))).toEqual(redirect("/auth/password-changed"));
    expect(sent.map(({ route }) => route)).toEqual([CHECK, SAVE]);
    expect(sent[1].body).toMatchObject({ password: PASSWORD });
    expect(sent[1].authorization).toBe(`Bearer ${token}`);
  });

  it.each<[string, Answer, Result]>([
    ["the same password", refusal(422, "same_password"), tryAgain(SAME_PASSWORD)],
    ["a weak password", refusal(422, "weak_password"), tryAgain("Choose a stronger password.")],
    ["a session that has ended", refusal(403, "session_not_found"), startOver],
  ])("explains %s", async (_, response, expected) => {
    stubAuth({ ...signedIn, [SAVE]: response });
    expect(await resultOf(save())).toEqual(expected);
    expect(log).not.toHaveBeenCalled();
  });

  it.each<[string, Answer, string]>([
    [
      "a setting that asks for more",
      refusal(400, "reauthentication_needed"),
      "status 400, code reauthentication_needed",
    ],
    ["a 500", refusal(500, "unexpected_failure"), "status 500, code none"],
    ["a 503", answer(503), "status 503, code none"],
    ["no response", unreachable, "status 0, code none"],
    ["an empty answer", answer(200), "status none, code none"],
  ])("does not claim an outcome after %s, and logs only the cause", async (_, response, logged) => {
    stubAuth({ ...signedIn, [SAVE]: response });
    expect(await resultOf(save())).toEqual(tryAgain(SAVE_UNCONFIRMED));
    expect(log.mock.calls).toEqual([[`[password-reset] save failed: ${logged}`]]);
  });

  it("gives up after 5 seconds", async () => {
    const sent = stubAuth({ ...signedIn, [SAVE]: hangs });
    expect(await expectAnswerAt(5000, save())).toEqual(tryAgain(SAVE_UNCONFIRMED));
    expect(sent.map(({ route }) => route)).toEqual([CHECK, SAVE]);
  });

  it.each([
    ["signed in with a password", accessToken("password", 60)],
    ["the link was opened over an hour ago", accessToken("otp", 3700)],
  ])("refuses another session: %s", async (_, token) => {
    const sent = stubAuth(signedIn);
    expect(await resultOf(save(sessionCookie(3600, token)))).toEqual(startOver);
    expect(sent.map(({ route }) => route)).toEqual([CHECK]);
  });

  it("refuses a signed-out person", async () => {
    const sent = stubAuth({});
    expect(await resultOf(save(""))).toEqual(startOver);
    expect(sent).toEqual([]);
  });

  it("changes nothing when the sign-in check failed", async () => {
    const sent = stubAuth({ [CHECK]: answer(503) });
    expect(await resultOf(save())).toEqual(tryAgain(SESSION_UNCHECKED));
    expect(sent.map(({ route }) => route)).toEqual([CHECK]);
  });

  it.each([
    ["short", "short", "Password must be at least 6 characters"],
    [PASSWORD, "different", "Passwords do not match"],
    ["a".repeat(73), "a".repeat(73), "Password can't be longer than 72 characters"],
  ])("refuses %j with %j without sending it", async (password, confirmPassword, error) => {
    const sent = stubAuth(signedIn);
    expect(await resultOf(save(undefined, { password, confirmPassword }))).toEqual(tryAgain(error));
    expect(sent.map(({ route }) => route)).toEqual([CHECK]);
  });
});
