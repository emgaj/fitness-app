// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs
//
// Optional token-refresh check (deployment-plan 1.7) - covers the jwt_expiry risk:
//   1. lower `jwt_expiry` in supabase/config.toml (LOCAL only - leave the hosted project at 3600)
//   2. npx supabase stop && npx supabase start
//   3. SMOKE_TOKEN_REFRESH_WAIT=<jwt_expiry + 5> BASE_URL=http://localhost:4321 node scripts/smoke.mjs
// Unset, the step is skipped - waiting out the hosted 1-hour expiry is not practical in CI.

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const REFRESH_WAIT_SECONDS = Number(process.env.SMOKE_TOKEN_REFRESH_WAIT ?? 0);
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const jar = new Map();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Supabase auth cookies are `sb-*`. A rotated value is the observable proof that the
// access token was refreshed rather than the stale one being replayed.
function authCookieFingerprint() {
  return [...jar.entries()]
    .filter(([name]) => name.startsWith("sb-"))
    .map(([name, value]) => `${name}=${value}`)
    .sort()
    .join("|");
}

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function storeCookies(response) {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    const expired = attrs.some((a) => /max-age=0/i.test(a.trim()));
    if (expired) jar.delete(name.trim());
    else jar.set(name.trim(), rest.join("="));
  }
}

// A plain object goes through URLSearchParams' record branch, which stringifies an array value
// into one comma-joined field - so formData.getAll("training_days") would see a single element
// and the five-distinct rule would reject it. Pass a URLSearchParams built from entry pairs to
// repeat a key properly.
async function request(path, { method = "GET", form } = {}) {
  const body = form ? (form instanceof URLSearchParams ? form : new URLSearchParams(form)).toString() : undefined;
  const response = await fetch(BASE_URL + path, {
    method,
    redirect: "manual",
    headers: {
      Cookie: cookieHeader(),
      Origin: BASE_URL,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body,
  });
  storeCookies(response);
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    cacheControl: response.headers.get("cache-control") ?? "",
    body: await response.text(),
  };
}

// The dashboard's approved load-error message (src/pages/dashboard.astro). It is served with status 200, so a
// status check alone would accept it.
const LOAD_ERROR = /We couldn(?:'|&#39;)t load today(?:'|&#39;)s plan/;

async function dashboard() {
  const actual = await request("/dashboard");
  return { ...actual, loaded: !LOAD_ERROR.test(actual.body) };
}

// The survey below makes today a training day, so the today screen must offer exactly three videos. They are the
// page's only new-tab links, listed in order: the pick, then the two alternatives.
let firstVideos = null;

async function dashboardToday() {
  const actual = await dashboard();
  const videos = [...actual.body.matchAll(/<a[^>]*href="([^"]+)"[^>]*target="_blank"/g)].map((match) => match[1]);
  const today = actual.body.includes("Today's pick") && actual.body.includes("This week") && videos.length === 3;
  return { ...actual, videos, today };
}

async function dashboardFirstOpen() {
  const actual = await dashboardToday();
  firstVideos = actual.videos;
  return actual;
}

async function dashboardReload() {
  const actual = await dashboardToday();
  return { ...actual, stable: firstVideos !== null && actual.videos.join() === firstVideos.join() };
}

// Today and the next four days, so every run lands on a training day. The survey below sends no timezone, so the
// app uses its Europe/Warsaw fallback and so must this.
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const todayInWarsaw = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Warsaw", weekday: "short" })
  .format(new Date())
  .toLowerCase();
const trainingDays = [0, 1, 2, 3, 4].map((offset) => WEEKDAYS[(WEEKDAYS.indexOf(todayInWarsaw) + offset) % 7]);
const intenseDays = [trainingDays[0], trainingDays[2]];

// Built as entry pairs, not an object literal: training_days and intense_days repeat their key.
const validSurvey = () =>
  new URLSearchParams([
    ["goal", "weight_loss"],
    ["activity_last_month", "1_2"],
    ["cardio_experience", "occasional"],
    ["strength_experience", "none"],
    ...trainingDays.map((day) => ["training_days", day]),
    ...intenseDays.map((day) => ["intense_days", day]),
    ["session_minutes", "30"],
    ["impact_allowed", "true"],
  ]);

// Four training days - the exactly-five rule must reject this server-side. Both intense days stay valid.
const invalidSurvey = () => {
  const form = validSurvey();
  form.delete("training_days");
  for (const day of trainingDays.slice(0, 4)) form.append("training_days", day);
  return form;
};

// `location` is a prefix; `exactLocation` is the whole value. Signed-out redirects use the exact form, because an
// auth outage redirects to the same page with ?error=.
const steps = [
  ["home renders", () => request("/"), { status: 200 }],
  ["dashboard redirects anonymous user", () => request("/dashboard"), { status: 302, exactLocation: "/auth/signin" }],
  ["survey redirects anonymous user", () => request("/survey"), { status: 302, exactLocation: "/auth/signin" }],
  [
    "signup creates account",
    () => request("/api/auth/signup", { method: "POST", form: { email, password } }),
    { status: 302, location: "/auth/confirm-email", cacheControl: "no-store" },
  ],
  [
    "signin rejects wrong password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password: "wrong" } }),
    { status: 302, location: "/auth/signin?error=" },
  ],
  [
    "signin accepts correct password",
    () => request("/api/auth/signin", { method: "POST", form: { email, password } }),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "dashboard renders with the survey unfinished (soft gate)",
    dashboard,
    { status: 200, loaded: true, cacheControl: "no-store" },
  ],
  [
    "survey rejects four training days",
    () => request("/api/survey", { method: "POST", form: invalidSurvey() }),
    { status: 302, location: "/survey?error=", cacheControl: "no-store" },
  ],
  [
    "survey accepts a complete submission",
    () => request("/api/survey", { method: "POST", form: validSurvey() }),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "dashboard offers three videos after completing the survey",
    dashboardFirstOpen,
    { status: 200, loaded: true, today: true },
  ],
  [
    "dashboard shows the same three videos on reload",
    dashboardReload,
    { status: 200, loaded: true, today: true, stable: true },
  ],
  ...(REFRESH_WAIT_SECONDS > 0
    ? [
        [
          `session survives token expiry (waiting ${REFRESH_WAIT_SECONDS}s)`,
          async () => {
            const before = authCookieFingerprint();
            await sleep(REFRESH_WAIT_SECONDS * 1000);
            const actual = await request("/dashboard");
            return { ...actual, refreshed: authCookieFingerprint() !== before };
          },
          { status: 200, refreshed: true },
        ],
      ]
    : []),
  [
    "signout clears session",
    () => request("/api/auth/signout", { method: "POST" }),
    { status: 302, location: "/", cacheControl: "no-store" },
  ],
  ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, exactLocation: "/auth/signin" }],
];

let failed = 0;
for (const [name, run, expected] of steps) {
  const actual = await run();
  const ok =
    actual.status === expected.status &&
    (expected.location === undefined || actual.location.startsWith(expected.location)) &&
    (expected.exactLocation === undefined || actual.location === expected.exactLocation) &&
    (expected.loaded === undefined || actual.loaded === expected.loaded) &&
    (expected.refreshed === undefined || actual.refreshed === expected.refreshed) &&
    (expected.today === undefined || actual.today === expected.today) &&
    (expected.stable === undefined || actual.stable === expected.stable) &&
    (expected.cacheControl === undefined || actual.cacheControl.includes(expected.cacheControl));
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -> ${actual.status} ${actual.location}`);
  if (!ok) {
    failed++;
    console.log(`      expected ${expected.status} ${expected.exactLocation ?? expected.location ?? ""}`);
    if (expected.loaded !== undefined && actual.loaded !== expected.loaded) {
      console.log(`      the page shows the load-error message`);
    }
    if (expected.refreshed !== undefined && actual.refreshed !== expected.refreshed) {
      console.log(`      auth cookies were not rotated - the access token was replayed, not refreshed`);
    }
    if (expected.today !== undefined && actual.today !== expected.today) {
      console.log(
        `      expected "Today's pick", "This week" and three video links, got ${actual.videos.length} link(s)`,
      );
    }
    if (expected.stable !== undefined && actual.stable !== expected.stable) {
      console.log(`      the reload showed different videos, or the same ones in another order`);
    }
    if (expected.cacheControl !== undefined && !actual.cacheControl.includes(expected.cacheControl)) {
      console.log(
        `      Cache-Control was "${actual.cacheControl}" - an auth-cookie response missing ` +
          `${expected.cacheControl} is cacheable and can leak a session to another user`,
      );
    }
  }
}

console.log(failed ? `\n${failed} step(s) failed` : "\nAll smoke steps passed");
process.exit(failed ? 1 : 0);
