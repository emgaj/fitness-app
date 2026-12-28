// Smoke test: proves the built app, the Cloudflare adapter and the Supabase auth flow still work together, and that
// survey answers, the answer about the previous session and own workouts are stored as submitted, and that a logged
// workout reshapes today and can be removed again. On an unplanned day it chooses a path and undoes it. Last, it resets the password through a real email.
// Zero dependencies on purpose. Run against a live server: BASE_URL=http://localhost:4321 node scripts/smoke.mjs
//
// The password reset reads the email from local Supabase's test mailbox: MAILBOX_URL, by default http://localhost:54324.
//
// Optional token-refresh check (deployment-plan 1.7) - covers the jwt_expiry risk:
//   1. lower `jwt_expiry` in supabase/config.toml (LOCAL only - leave the hosted project at 3600)
//   2. npx supabase stop && npx supabase start
//   3. SMOKE_TOKEN_REFRESH_WAIT=<jwt_expiry + 5> BASE_URL=http://localhost:4321 node scripts/smoke.mjs
// Unset, the step is skipped - waiting out the hosted 1-hour expiry is not practical in CI.

import { URL } from "node:url";

const BASE_URL = process.env.BASE_URL ?? "http://localhost:4321";
const REFRESH_WAIT_SECONDS = Number(process.env.SMOKE_TOKEN_REFRESH_WAIT ?? 0);
const email = `smoke-${Date.now()}@example.com`;
const password = "Smoke-Test-Passw0rd!";
const newPassword = "Smoke-Test-N3w-Passw0rd!";
const MAILBOX_URL = process.env.MAILBOX_URL ?? "http://localhost:54324";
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
// and the rule for the number of days would reject it. Pass a URLSearchParams built from entry pairs to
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

// Survey B below makes today a training day, so the today screen must offer exactly three videos. They are the
// page's only new-tab links, listed in order: the pick, then the two alternatives.
let firstVideos = null;

// A tag's attributes, read up to the tag's own ">". A quoted value may hold ">" too: the buttons' classes contain
// `has-[>svg]:px-3` (buttonVariants), so `[^>]*` would stop inside the class and miss the rest of the tag.
const ATTRIBUTES = String.raw`(?:[^>"]|"[^"]*")*`;
// Video links open in a new tab, and they are the only links on the dashboard that do. The lookahead also requires
// `rel="noopener` in the same tag, wherever it stands, so a new tab never gets `window.opener`.
const VIDEO_LINK = new RegExp(
  `<a(?=${ATTRIBUTES}?\\srel="noopener)${ATTRIBUTES}?\\shref="([^"]+)"${ATTRIBUTES}?\\starget="_blank"`,
  "g",
);
const BUTTON = new RegExp(`<button(${ATTRIBUTES})>([\\s\\S]*?)</button>`, "g");

async function dashboardToday() {
  const actual = await dashboard();
  const videos = [...actual.body.matchAll(VIDEO_LINK)].map((match) => match[1]);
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

// Surveys A and B below train today, so every run lands on a training day. They send no timezone, so the app uses its
// Europe/Warsaw fallback and so must this.
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const todayInWarsaw = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Warsaw", weekday: "short" })
  .format(new Date())
  .toLowerCase();
const daysFromToday = (...offsets) =>
  offsets.map((offset) => WEEKDAYS[(WEEKDAYS.indexOf(todayInWarsaw) + offset + 7) % 7]);

// Survey A leaves nothing at a value the form starts with, except the goal: version 1 has only one. Survey B differs
// from A in every other answer. Allowed values: context/foundation/survey-spec.md. Trainers come from the page.
const surveyA = {
  goal: "weight_loss",
  activity_last_month: "3_4",
  cardio_experience: "regular_under_6m",
  strength_experience: "regular_6m_plus",
  training_days: daysFromToday(0, 3, 4, 5, 6),
  intense_days: daysFromToday(3, 5),
  session_minutes: "45",
  impact_allowed: false,
};
const surveyB = {
  goal: "weight_loss",
  activity_last_month: "1_2",
  cardio_experience: "occasional",
  strength_experience: "none",
  training_days: daysFromToday(0, 1, 2, 3, 4),
  intense_days: daysFromToday(0, 2),
  session_minutes: "30",
  impact_allowed: true,
};

// Built as entry pairs: every list repeats its key.
const surveyForm = (answers) =>
  new URLSearchParams(
    Object.entries(answers).flatMap(([field, value]) => [value].flat().map((item) => [field, String(item)])),
  );

const HTML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function unescapeHtml(text) {
  return text.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (_, hex, decimal, name) =>
    name ? HTML_ENTITIES[name.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal)),
  );
}

// Astro wraps every value in an island's props as [type, value]. The survey uses plain values and objects (type 0) and
// arrays (type 1); any other type means this decoder no longer fits the page.
function decodeProp([type, value]) {
  if (type === 1) return value.map(decodeProp);
  if (type !== 0) throw new Error(`the survey form has a prop of unknown type ${type}`);
  return value !== null && typeof value === "object" ? decodeProps(value) : value;
}

function decodeProps(props) {
  return Object.fromEntries(Object.entries(props).map(([name, wrapped]) => [name, decodeProp(wrapped)]));
}

// The stored answers and the trainer list, from the props that GET /survey gives the form. Every way of not finding
// them throws, so a broken read can never pass for an empty or an unchanged survey.
async function readSurvey() {
  const { status, location, body } = await request("/survey");
  if (status !== 200) throw new Error(`GET /survey answered ${status} ${location} instead of the form`);

  const attribute = (tag, name) => unescapeHtml(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "{}");
  const island = [...body.matchAll(/<astro-island\s[^>]*>/g)]
    .map(([tag]) => tag)
    .find((tag) => JSON.parse(attribute(tag, "opts")).name === "SurveyForm");
  if (!island) throw new Error("GET /survey has no SurveyForm island to read the stored answers from");

  const { initialAnswers, trainerOptions, serverError } = decodeProps(JSON.parse(attribute(island, "props")));
  if (serverError) throw new Error(`GET /survey shows an error: ${serverError}`);
  if (!initialAnswers) throw new Error("the SurveyForm island has no initialAnswers prop");
  if (!trainerOptions) throw new Error("the SurveyForm island has no trainerOptions prop");
  return { answers: initialAnswers, trainerIds: trainerOptions.map((trainer) => trainer.id) };
}

// One trainer for each survey, so that a changed choice shows.
async function chooseTrainers() {
  const { trainerIds } = await readSurvey();
  if (trainerIds.length < 2) throw new Error(`the survey needs two trainers to choose from, got ${trainerIds.length}`);
  surveyA.preferred_trainers = [trainerIds[0]];
  surveyB.preferred_trainers = [trainerIds[1]];
}

// The order in which days are stored does not matter.
function comparable(field, value) {
  return JSON.stringify(field.endsWith("_days") && Array.isArray(value) ? [...value].sort() : value) ?? "nothing";
}

// Submits a form, then reads the stored answers back: the redirect alone does not prove what was stored.
async function submitSurvey(form, expectedAnswers) {
  const actual = await request("/api/survey", { method: "POST", form });
  const { answers } = await readSurvey();
  const problems = Object.entries(expectedAnswers)
    .map(([field, value]) => [field, comparable(field, value), comparable(field, answers[field])])
    .filter(([, expected, stored]) => stored !== expected)
    .map(([field, expected, stored]) => `stored ${field}: expected ${expected}, got ${stored}`);
  return { ...actual, problems };
}

async function saveSurveyA() {
  await chooseTrainers();
  return submitSurvey(surveyForm(surveyA), surveyA);
}

// Two training days, both of them intense: the server must refuse them. The session
// length is valid and new, so storing only part of a refused survey would show.
async function refuseTwoDays() {
  const form = surveyForm({ ...surveyA, training_days: surveyA.intense_days, session_minutes: "20" });
  const actual = await submitSurvey(form, surveyA);
  const message = new URL(actual.location, BASE_URL).searchParams.get("error") ?? "";
  // A failed trainer check redirects to the same page, so the message must be about the days.
  if (!/training days/i.test(message)) actual.problems.push(`refused for another reason: "${message}"`);
  return actual;
}

// What the form sends when it could not load the saved answers and the person chose no trainer.
function saveWithUnknownTrainers() {
  const form = surveyForm({ ...surveyA, preferred_trainers: [] });
  form.set("saved_trainers_unknown", "true");
  return submitSurvey(form, surveyA);
}

// Two zones whose local dates always differ by one or two days. Opening the dashboard in the earlier one and then moving
// to the later one leaves a proposal on a past day, which the app alone cannot otherwise do within one run.
const EARLIER_ZONE = "Pacific/Pago_Pago";
const LATER_ZONE = "Pacific/Kiritimati";

// Survey B with training days that cover the local date in both zones, whatever the hour in Warsaw.
function saveSurveyInZone(timezone) {
  const answers = { ...surveyB, training_days: daysFromToday(-1, 0, 1, 2, 3), intense_days: daysFromToday(-1, 1) };
  return submitSurvey(surveyForm({ ...answers, timezone }), answers);
}

const weekdayName = (isoDate) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long" }).format(new Date(`${isoDate}T00:00:00Z`));
const sessionQuestion = (date) => `Did you do ${weekdayName(date)}'s session?`;
const sessionStatus = (date, happened) => `${weekdayName(date)}'s session: ${happened ? "done" : "not done"}`;

// The question's form and its date. Every way of not finding them throws, so a page without the question never passes.
function readSessionForm(body) {
  const form = body.match(/<form[^>]*action="\/api\/session-confirmation"[^>]*>[\s\S]*?<\/form>/)?.[0];
  if (!form) throw new Error("the dashboard has no form to answer the previous session");
  return form;
}

function readAskedDate(body) {
  const form = readSessionForm(body);
  const date = form.match(/<input[^>]*name="local_date"[^>]*>/)?.[0].match(/\svalue="(\d{4}-\d{2}-\d{2})"/)?.[1];
  if (!date) throw new Error("the previous session's form has no local_date");
  return date;
}

let askedDate = null;

async function dashboardAsksAboutPreviousSession() {
  const actual = await dashboardToday();
  const date = readAskedDate(actual.body);
  const question = sessionQuestion(date);
  if (!unescapeHtml(actual.body).includes(question)) return { ...actual, problems: [`the page lacks "${question}"`] };
  askedDate = date;
  return actual;
}

// Posts an answer, then follows the redirect: the dashboard must show the stored answer, and never the other one.
async function answerSession(form, storedAnswer) {
  const actual = await request("/api/session-confirmation", { method: "POST", form });
  if (!actual.location.startsWith("/dashboard")) {
    throw new Error(`the answer was redirected to "${actual.location}" instead of the dashboard`);
  }
  const page = await request(actual.location);
  const text = unescapeHtml(page.body);
  const problems = [];
  if (page.status !== 200) problems.push(`GET ${actual.location} answered ${page.status}`);
  const expected = sessionStatus(askedDate, storedAnswer);
  const opposite = sessionStatus(askedDate, !storedAnswer);
  if (!text.includes(expected)) problems.push(`the dashboard lacks "${expected}"`);
  if (text.includes(opposite)) problems.push(`the dashboard shows "${opposite}"`);
  return { ...actual, page: text, problems };
}

function requireAskedDate() {
  if (askedDate === null) throw new Error("no session to answer: the dashboard did not ask about one");
  return askedDate;
}

// Sends what the browser would send for the button with this label, so a button with the wrong value is caught.
async function pressSessionButton(label, storedAnswer) {
  requireAskedDate();
  const { body } = await request("/dashboard");
  const button = [...readSessionForm(body).matchAll(BUTTON)].find(([, , text]) => unescapeHtml(text).trim() === label);
  if (!button) throw new Error(`the previous session's form has no "${label}" button`);
  const [name, value] = ["name", "value"].map(
    (attribute) => button[1].match(new RegExp(`\\s${attribute}="([^"]*)"`))?.[1],
  );
  if (!name || value === undefined) throw new Error(`the "${label}" button sends no answer`);
  return answerSession({ local_date: readAskedDate(body), [name]: value }, storedAnswer);
}

const SESSION_REFUSED = "That session can't be updated anymore, so your answer was not saved.";

async function refuseOldSession() {
  const monthBefore = new Date(`${requireAskedDate()}T00:00:00Z`);
  monthBefore.setUTCDate(monthBefore.getUTCDate() - 30);
  const actual = await answerSession({ local_date: monthBefore.toISOString().slice(0, 10), happened: "true" }, false);
  const message = new URL(actual.location, BASE_URL).searchParams.get("error") ?? "";
  if (message !== SESSION_REFUSED) actual.problems.push(`refused for another reason: "${message}"`);
  if (!actual.page.includes(SESSION_REFUSED)) actual.problems.push("the dashboard does not show the refusal");
  return actual;
}

// A regularly active person whose intense days are today and tomorrow, so on any date today is the strength one (T2) and
// the app needs no earlier weeks to allow it (G1). The time zone makes today the same day as in the surveys above.
const surveyC = {
  ...surveyB,
  activity_last_month: "5_plus",
  cardio_experience: "regular_6m_plus",
  strength_experience: "regular_6m_plus",
  training_days: daysFromToday(0, 1, 2, 3, 4),
  intense_days: daysFromToday(0, 1),
};
const saveSurveyC = () => submitSurvey(surveyForm({ ...surveyC, timezone: "Europe/Warsaw" }), surveyC);

// Survey C's steps expect a person with no past sessions. The time zone steps leave one on the first account: between
// 10:00 and 11:00 UTC the dashboard in Kiritimati asks about Warsaw's today, so the strength shown yesterday in Pago Pago
// stays unanswered, counts as done (P8) and rules out strength today (H1). A new account has no past at any hour.
const coachingEmail = `smoke-coaching-${Date.now()}@example.com`;

async function signInToNewAccount() {
  await signOut();
  const signup = await request("/api/auth/signup", { method: "POST", form: { email: coachingEmail, password } });
  const actual = await request("/api/auth/signin", { method: "POST", form: { email: coachingEmail, password } });
  const problems = signup.location.startsWith("/auth/confirm-email") ? [] : [`signup went to "${signup.location}"`];
  return { ...actual, problems };
}

const ADJUSTED = "Adjusted to your recent sessions.";
const WORKOUT_REFUSED = "You can only log workouts for today and the last 6 days, so nothing was changed.";

const attributeOf = (tag, name) => unescapeHtml(tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "");

const DAY_MS = 24 * 60 * 60 * 1000;
const shiftIsoDate = (isoDate, days) =>
  new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
// The accounts below send Europe/Warsaw or no zone, so the app's today is Warsaw's. Read at each use, not at load.
const warsawToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());

// The week calendar's day links (WeekStrip.astro), in page order: each one's date, its aria-current, and whether it
// carries the "Selected" label.
const LINK = new RegExp(`<a(${ATTRIBUTES})>([\\s\\S]*?)</a>`, "g");
function readDayLinks(body) {
  return [...body.matchAll(LINK)]
    .map(([, attributes, content]) => ({
      href: attributeOf(attributes, "href"),
      current: attributeOf(attributes, "aria-current"),
      selected: />Selected</.test(content),
    }))
    .filter(({ href }) => href.startsWith("/dashboard?day="))
    .map(({ href, current, selected }) => ({
      date: href.match(/^\/dashboard\?day=(\d{4}-\d{2}-\d{2})#log-day$/)?.[1] ?? href,
      current,
      selected,
    }));
}

// One day's own-workout forms: the one that saves, and the one that removes the day's workout, if it has one.
function readDayForms(body) {
  const forms = [...body.matchAll(/<form[^>]*action="\/api\/own-workout"[^>]*>[\s\S]*?<\/form>/g)].map(([form]) => {
    const inputs = [...form.matchAll(/<input[^>]*>/g)].map(([tag]) => tag);
    const field = (name) => attributeOf(inputs.find((tag) => attributeOf(tag, "name") === name) ?? "", "value");
    return { form, inputs, action: field("action"), date: field("local_date") };
  });
  const saves = forms.filter(({ action }) => action === "save");
  const removes = forms.filter(({ action }) => action === "remove");
  if (saves.length !== 1 || removes.length > 1) {
    throw new Error(`a day has ${saves.length} save and ${removes.length} remove forms instead of 1 and at most 1`);
  }
  return { save: saves[0], remove: removes[0] ?? null };
}

// The days the week calendar offers for logging, newest first (index 0 = today, 1 = yesterday), each with its forms
// as /dashboard?day=<date> shows them, and the dates that have a Remove button, newest first. The calendar is Monday to
// Sunday plus the two days before today when they fall in last week (S-09), so it offers 3 to 7 days to log.
async function readWorkoutForms(body) {
  const links = readDayLinks(body);
  const todays = links.filter(({ current }) => current === "date");
  if (todays.length !== 1) throw new Error(`the week marks ${todays.length} days as today instead of 1`);
  const today = todays[0].date;
  const monday = shiftIsoDate(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const twoBack = shiftIsoDate(today, -2);
  const first = twoBack < monday ? twoBack : monday;
  const dates = links.map(({ date }) => date);
  const shown = Array.from(
    { length: (Date.parse(shiftIsoDate(monday, 6)) - Date.parse(first)) / DAY_MS + 1 },
    (_, index) => shiftIsoDate(first, index),
  );
  if (dates.join() !== shown.join())
    throw new Error(`the week links to ${dates.join(", ")} instead of ${shown.join(", ")}`);

  const days = dates.filter((date) => date <= today).reverse();
  const forms = [];
  for (const date of days) {
    const page = await request(`/dashboard?day=${date}`);
    if (page.status !== 200 || LOAD_ERROR.test(page.body)) {
      throw new Error(`GET /dashboard?day=${date} answered ${page.status} or shows the load error`);
    }
    // The server selects the day: today keeps "date", and exactly this other day carries the "Selected" label.
    const pageLinks = readDayLinks(page.body);
    const labelled = pageLinks.filter((link) => link.selected).map((link) => link.date);
    const expectedLabelled = date === today ? [] : [date];
    if (JSON.stringify(labelled) !== JSON.stringify(expectedLabelled) || pageLinks.some((l) => l.current === "true")) {
      throw new Error(`?day=${date} marks ${JSON.stringify(labelled)} as selected`);
    }
    const dayForms = readDayForms(page.body);
    if (dayForms.save.date !== date) throw new Error(`?day=${date} shows a form for "${dayForms.save.date}"`);
    if (dayForms.remove && dayForms.remove.date !== date) {
      throw new Error(`?day=${date} removes the workout of "${dayForms.remove.date}"`);
    }
    forms.push(dayForms);
  }
  const removals = forms.flatMap(({ remove }) => (remove ? [remove.date] : []));
  return { days, forms, removals };
}

// What the dashboard shows now, compared with what it should show. `session` is today's line under the heading, and
// `entries` are the dates that have a Remove button.
async function dashboardShows({ session = null, adjusted = false, logged = null, entries }) {
  const { status, videos, loaded, body } = await dashboardToday();
  const text = unescapeHtml(body);
  const problems = [];
  const check = (name, expected, actual) => {
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      problems.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  };
  check("status", 200, status);
  check("loaded", true, loaded);
  check("Today heading", true, /<h1[^>]*>Today<\/h1>/.test(text));
  check("today's session", session, text.match(/Today<\/h1>\s*<p[^>]*>([^<]*)<\/p>/)?.[1].trim() ?? null);
  check("adjusted line", adjusted, text.includes(ADJUSTED));
  check("done for today", logged !== null, text.includes("Done for today"));
  if (logged !== null) check("logged line", true, text.includes(`You logged: ${logged}.`));
  check("number of videos", logged === null ? 3 : 0, videos.length);
  check("logged workouts", entries, (await readWorkoutForms(body)).removals);
  return { videos, problems };
}

// Sends what the browser would send, and only choices that the form offers.
async function logWorkout(daysAgo, type, intensity, expected) {
  const { forms, days } = await readWorkoutForms((await request("/dashboard")).body);
  // The day link for this many days back must carry that day's own date.
  const date = days[daysAgo];
  const expectedDate = shiftIsoDate(warsawToday(), -daysAgo);
  if (date !== expectedDate) throw new Error(`the day ${daysAgo} back links to "${date}" instead of ${expectedDate}`);
  const { save } = forms[daysAgo];
  for (const [name, value] of Object.entries({ type, intensity })) {
    const offered = save.inputs.some((tag) => attributeOf(tag, "name") === name && attributeOf(tag, "value") === value);
    if (!offered) throw new Error(`the form does not offer ${name} "${value}"`);
  }
  const form = { action: "save", local_date: save.date, type, intensity };
  const actual = await request("/api/own-workout", { method: "POST", form });
  return { ...actual, ...(await dashboardShows({ ...expected, entries: [date] })) };
}

async function removeWorkout(expected) {
  const { removals } = await readWorkoutForms((await request("/dashboard")).body);
  if (removals.length !== 1) throw new Error(`expected one workout to remove, got ${removals.length}`);
  const form = { action: "remove", local_date: removals[0] };
  const actual = await request("/api/own-workout", { method: "POST", form });
  return { ...actual, ...(await dashboardShows({ ...expected, entries: [] })) };
}

const ORIGINAL = { session: "Strength · intense" };
const RESHAPED = { session: "Cardio · intense", adjusted: true };
let reshapedVideos = null;

async function logStrengthYesterday() {
  const actual = await logWorkout(1, "strength", "moderate", RESHAPED);
  reshapedVideos = actual.videos;
  return actual;
}

async function reloadReshaped() {
  const actual = await dashboardToday();
  const { removals } = await readWorkoutForms(actual.body);
  const { problems } = await dashboardShows({ ...RESHAPED, entries: removals });
  if (removals.length !== 1) problems.push(`expected one logged workout, got ${removals.length}`);
  return { ...actual, problems, stable: reshapedVideos !== null && actual.videos.join() === reshapedVideos.join() };
}

async function refuseOldWorkout() {
  const { days } = await readWorkoutForms((await request("/dashboard")).body);
  const monthBefore = new Date(`${days[0]}T00:00:00Z`);
  monthBefore.setUTCDate(monthBefore.getUTCDate() - 30);
  const form = {
    action: "save",
    local_date: monthBefore.toISOString().slice(0, 10),
    type: "cardio",
    intensity: "light",
  };
  const actual = await request("/api/own-workout", { method: "POST", form });
  const { problems } = await dashboardShows({ ...ORIGINAL, entries: [] });
  const message = new URL(actual.location, BASE_URL).searchParams.get("error") ?? "";
  if (message !== WORKOUT_REFUSED) problems.push(`refused for another reason: "${message}"`);
  const page = await request(actual.location);
  if (!unescapeHtml(page.body).includes(WORKOUT_REFUSED)) problems.push("the dashboard does not show the refusal");
  // The refusal brings the day back. This one is not in the calendar, so the form must be for today again.
  if (new URL(actual.location, BASE_URL).searchParams.get("day") !== form.local_date) problems.push("the day is lost");
  const formDate = readDayForms(page.body).save.date;
  if (formDate !== days[0]) problems.push(`the form is for ${formDate} instead of ${days[0]}`);
  return { ...actual, problems };
}

// Five training days and none of them today, so on any date today is unplanned.
const surveyD = {
  ...surveyC,
  training_days: daysFromToday(1, 2, 3, 4, 5),
  intense_days: daysFromToday(1, 3),
};
const saveSurveyD = () => submitSurvey(surveyForm({ ...surveyD, timezone: "Europe/Warsaw" }), surveyD);

// Four training days, with and without today. As for surveys C and D, the intense days make today's answer the same on
// any date.
const surveyE = { ...surveyC, training_days: daysFromToday(0, 1, 2, 3) };
const surveyF = { ...surveyD, training_days: daysFromToday(1, 2, 3, 4) };

// Three training days and one intense day, with and without today.
const surveyG = { ...surveyC, training_days: daysFromToday(0, 2, 4), intense_days: daysFromToday(0) };
const surveyH = { ...surveyD, training_days: daysFromToday(1, 3, 5), intense_days: daysFromToday(3) };

// Saves a week of fewer than five training days. The week strip must then show a session on exactly those days.
async function saveShorterWeek(survey) {
  const actual = await submitSurvey(surveyForm({ ...survey, timezone: "Europe/Warsaw" }), survey);
  const { week } = await readPaths();
  const restDays = WEEKDAYS.filter((day) => new RegExp(`\\b${day} Rest\\b`, "i").test(week));
  const expected = WEEKDAYS.filter((day) => !survey.training_days.includes(day));
  if (restDays.join() !== expected.join())
    actual.problems.push(`expected rest on ${expected}, got ${restDays}: ${week}`);
  return actual;
}

// The approved wording (src/lib/copy.ts).
const MOVE_UNAVAILABLE = [
  "There's no later session to move this week.",
  "None of this week's later sessions is a good fit for today.",
];
const OPTIONS_CHANGED = "Your options for today have changed, so nothing was saved. Choose again below.";

// What the dashboard shows on an unplanned day: the fields of every path form by action, and the week strip's lines.
async function readPaths() {
  const { status, body, videos, loaded } = await dashboardToday();
  if (status !== 200 || !loaded) throw new Error(`GET /dashboard answered ${status} or shows the load error`);
  const forms = Object.fromEntries(
    [...body.matchAll(/<form[^>]*action="\/api\/day-path"[^>]*>[\s\S]*?<\/form>/g)].map(([form]) => {
      const fields = Object.fromEntries(
        [...form.matchAll(/<input[^>]*>/g)].map(([tag]) => [attributeOf(tag, "name"), attributeOf(tag, "value")]),
      );
      return [fields.action, fields];
    }),
  );
  const text = unescapeHtml(body);
  // Only this week's days: last week's, shown before Monday on a Monday or a Tuesday, could hold the same "<Day> Rest".
  const thisWeek = body.search(/<ol(?=[^>]*\sid="this-week")/);
  if (thisWeek === -1) throw new Error("the dashboard has no list of this week's days");
  const week = unescapeHtml(body.slice(thisWeek).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
  return { forms, text, videos, week, recommended: text.split(/>\s*Recommended\s*</).length - 1 };
}

// The paths without a choice. Reading them again after a refusal or an undo proves that nothing is stored.
function pathProblems({ forms, text, videos, recommended }) {
  const problems = [];
  if (recommended !== 1) problems.push(`expected one recommended path, got ${recommended}`);
  if (videos.length !== 0) problems.push(`expected no videos before a choice, got ${videos.length}`);
  if (!forms.one_off) problems.push("the extra session is not offered");
  if (forms.undo) problems.push("there is an undo button without a choice");
  const explanations = MOVE_UNAVAILABLE.filter((line) => text.includes(line)).length;
  if (explanations !== (forms.move ? 0 : 1)) problems.push(`${explanations} explanations for a missing move`);
  return problems;
}

async function dashboardOffersPaths() {
  return { status: 200, location: "", problems: pathProblems(await readPaths()) };
}

async function choosePath(action, line) {
  const { forms } = await readPaths();
  if (!forms[action]) throw new Error(`the dashboard does not offer "${action}"`);
  const actual = await request("/api/day-path", { method: "POST", form: forms[action] });
  const chosen = await readPaths();
  const reloaded = await readPaths();
  const problems = [];
  if (!chosen.text.includes(line)) problems.push(`the dashboard lacks "${line}"`);
  // The previous day's pick is never repeated, so a type and intensity with only three videos can leave two.
  if (![2, 3].includes(chosen.videos.length))
    problems.push(`expected two or three videos, got ${chosen.videos.length}`);
  if (reloaded.videos.join() !== chosen.videos.join()) problems.push("the videos changed on reload");
  if (Object.keys(chosen.forms).join() !== "undo") problems.push(`unexpected forms: ${Object.keys(chosen.forms)}`);
  return { ...actual, week: chosen.week, problems };
}

async function undoPath() {
  const { forms } = await readPaths();
  if (!forms.undo) throw new Error("the dashboard has no undo button");
  const actual = await request("/api/day-path", { method: "POST", form: forms.undo });
  const after = await readPaths();
  return { ...actual, week: after.week, problems: pathProblems(after) };
}

// Whether a move is offered depends on the weekday: on a Sunday the week has no later session. The step before this
// one checks the explanation that then replaces the move. Run it after the extra session was undone: a chosen path
// leaves only the undo button.
async function moveAndUndo() {
  const { forms, week } = await readPaths();
  if (!forms.move) return { status: 302, location: "/dashboard", problems: [] };
  const source = weekdayName(forms.move.moved_from);
  const restOnSource = `${source.slice(0, 3)} Rest`;
  const moved = await choosePath("move", `Moved from ${source}.`);
  if (!moved.week.includes(restOnSource)) moved.problems.push(`the week lacks "${restOnSource}": ${moved.week}`);
  const undone = await undoPath();
  if (undone.week !== week) undone.problems.push(`the week is not restored: ${undone.week}`);
  return { ...undone, problems: [...moved.problems, ...undone.problems] };
}

async function refusePathForTomorrow() {
  const { forms } = await readPaths();
  if (!forms.one_off) throw new Error("the dashboard does not offer an extra session");
  const tomorrow = new Date(`${forms.one_off.local_date}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const form = { ...forms.one_off, local_date: tomorrow.toISOString().slice(0, 10) };
  const actual = await expectRefusal(await request("/api/day-path", { method: "POST", form }), OPTIONS_CHANGED);
  return { ...actual, problems: [...actual.problems, ...pathProblems(await readPaths())] };
}

// The approved wording (src/lib/copy.ts), because every refusal redirects to the same page.
const RESET_LINK_REFUSED = "This link is invalid, has expired or was already used. Request a new one below.";

async function expectRefusal(actual, expected) {
  const message = new URL(actual.location, BASE_URL).searchParams.get("error") ?? "";
  const problems = message === expected ? [] : [`refused for another reason: "${message}"`];
  const page = await request(actual.location);
  if (!unescapeHtml(page.body).includes(expected)) problems.push(`${actual.location} does not show "${expected}"`);
  return { ...actual, problems };
}

const requestReset = (address) => request("/api/auth/forgot-password", { method: "POST", form: { email: address } });

// Only the known address gets an email. Neither the answers nor the cookies may show that.
async function requestResets() {
  const before = cookieHeader();
  const unknown = await requestReset(`unknown-${email}`);
  const known = await requestReset(email);
  const problems = [];
  if (unknown.location !== known.location) problems.push(`an unknown address was redirected to ${unknown.location}`);
  if (unknown.status !== known.status) problems.push(`an unknown address got the status ${unknown.status}`);
  if (cookieHeader() !== before) problems.push("a reset request changed the cookies");
  return { ...known, problems };
}

async function mailbox(path) {
  const response = await fetch(MAILBOX_URL + path).catch((error) => {
    throw new Error(`no test mailbox at ${MAILBOX_URL}; set MAILBOX_URL`, { cause: error.cause });
  });
  if (!response.ok) throw new Error(`the test mailbox answered ${response.status} to ${path}`);
  return response.json();
}

// Supabase's own link, as in production, where the email template cannot be changed.
async function readResetLink() {
  const query = encodeURIComponent(`to:"${email}"`);
  for (let attempt = 0; attempt < 20; attempt++) {
    const { messages } = await mailbox(`/api/v1/search?query=${query}`);
    if (messages.length > 0) {
      const { HTML } = await mailbox(`/api/v1/message/${messages[0].ID}`);
      const href = unescapeHtml(HTML.match(/href="([^"]+)"/)?.[1] ?? "");
      if (!/\/auth\/v1\/verify\?token=/.test(href)) throw new Error("the reset email has no Supabase link");
      return href;
    }
    await sleep(500);
  }
  throw new Error("no reset email arrived within 10 seconds");
}

let resetLink = null;

// Follows the link as a browser does. Supabase must lead to the app's page, with the result behind the #.
async function followResetLink() {
  if (resetLink === null) throw new Error("no reset link: the email was not read");
  const response = await fetch(resetLink, { redirect: "manual" });
  const target = new URL(response.headers.get("location") ?? "", resetLink);
  if (target.origin !== new URL(BASE_URL).origin || target.pathname !== "/auth/reset-link") {
    throw new Error(`the reset link leads to ${target.origin}${target.pathname}; check site_url in config.toml`);
  }
  return new URLSearchParams(target.hash.slice(1));
}

async function openResetLink() {
  resetLink = await readResetLink();
  resetSession = await followResetLink();
  const actual = await request("/auth/reset-link");
  const problems = actual.body.includes('action="/api/auth/reset-link"') ? [] : ["the page has no Continue form"];
  if (!resetSession.get("access_token")) problems.push("the link brought no session");
  return { ...actual, problems };
}

let resetSession = null;

// Sends what the page's script puts into the form.
function pressContinue() {
  if (resetSession === null) throw new Error("no reset session: the link was not opened");
  const form = Object.fromEntries(
    ["access_token", "refresh_token"].map((name) => [name, resetSession.get(name) ?? ""]),
  );
  return request("/api/auth/reset-link", { method: "POST", form });
}

async function reopenUsedLink() {
  resetSession = await followResetLink();
  const actual = await expectRefusal(await pressContinue(), RESET_LINK_REFUSED);
  if (resetSession.get("access_token")) actual.problems.push("the used link brought a session again");
  return actual;
}

async function newPasswordPage() {
  const actual = await request("/auth/new-password");
  const problems = unescapeHtml(actual.body).includes(`For ${email}`) ? [] : ["the page does not name the account"];
  return { ...actual, problems };
}

// The link in supabase/templates/recovery.html, for a project that may change its emails. The page hands the token to the
// Continue form instead of using it: an invented one is still there, and is refused only after the button.
async function openTemplateLink() {
  const actual = await request("/auth/reset-link?token_hash=smoke-invented-token");
  const input = actual.body.match(/<input[^>]*name="token_hash"[^>]*>/)?.[0] ?? "";
  const problems = attributeOf(input, "value") === "smoke-invented-token" ? [] : ["the form does not carry the token"];
  if (cookieHeader() !== "") problems.push("opening the link signed someone in");
  return { ...actual, problems };
}

const saveNewPassword = (value, confirmPassword = value) =>
  request("/api/auth/new-password", { method: "POST", form: { password: value, confirmPassword } });

// A signed-out visitor gets the home page itself, so a 200 with an empty or starter page fails.
async function homeShowsSignedOut() {
  const actual = await request("/");
  const problems = [];
  if (!/<h1[^>]*>\s*Know what to train today\s*<\/h1>/.test(actual.body)) {
    problems.push('the page has no h1 "Know what to train today"');
  }
  for (const href of ["/auth/signup", "/auth/signin"]) {
    if (!actual.body.includes(`href="${href}"`)) problems.push(`the page has no link to ${href}`);
  }
  return { ...actual, problems };
}

const signIn = (value) => request("/api/auth/signin", { method: "POST", form: { email, password: value } });
const signOut = () => request("/api/auth/signout", { method: "POST" });

// `location` is a prefix; `exactLocation` is the whole value. Signed-out redirects use the exact form, because an
// auth outage redirects to the same page with ?error=.
const steps = [
  ["home renders", homeShowsSignedOut, { status: 200 }],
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
    "home sends a signed-in person to the dashboard",
    () => request("/"),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "dashboard renders with the survey unfinished (soft gate)",
    dashboard,
    { status: 200, loaded: true, cacheControl: "no-store" },
  ],
  [
    "survey A is stored exactly as submitted",
    saveSurveyA,
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "survey with two training days is refused and changes nothing",
    refuseTwoDays,
    { status: 302, location: "/survey?error=", cacheControl: "no-store" },
  ],
  [
    "survey from a form that could not load the saved trainers keeps them",
    saveWithUnknownTrainers,
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "survey B replaces every answer of survey A",
    () => submitSurvey(surveyForm(surveyB), surveyB),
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
    "survey is stored with the earlier time zone",
    () => saveSurveyInZone(EARLIER_ZONE),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  ["dashboard offers three videos on the earlier date", dashboardToday, { status: 200, loaded: true, today: true }],
  [
    "survey is stored with the later time zone",
    () => saveSurveyInZone(LATER_ZONE),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "dashboard asks about the previous session and still offers three videos",
    dashboardAsksAboutPreviousSession,
    { status: 200, loaded: true, today: true },
  ],
  [
    "answering yes shows the session as done",
    () => pressSessionButton("Yes, I did it", true),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "changing the answer to no shows the session as not done",
    () => pressSessionButton("Change to not done", false),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "an answer for a session 30 days earlier is refused and changes nothing",
    refuseOldSession,
    { status: 302, location: "/dashboard?error=", cacheControl: "no-store" },
  ],
  [
    "a new account starts without past sessions",
    signInToNewAccount,
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "survey of a regularly active person is stored",
    saveSurveyC,
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "dashboard proposes intense strength today",
    async () => ({ ...(await dashboardToday()), ...(await dashboardShows({ ...ORIGINAL, entries: [] })) }),
    { status: 200, loaded: true, today: true },
  ],
  [
    "strength logged for yesterday turns today into cardio",
    logStrengthYesterday,
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "the reshaped day and its videos survive a reload",
    reloadReshaped,
    { status: 200, loaded: true, today: true, stable: true },
  ],
  [
    "removing the workout brings the original session back",
    () => removeWorkout(ORIGINAL),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "a workout logged for today replaces the videos",
    () => logWorkout(0, "cardio", "light", { logged: "Cardio · light" }),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "removing today's workout brings the videos back",
    () => removeWorkout(ORIGINAL),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "a workout for 30 days ago is refused and changes nothing",
    refuseOldWorkout,
    { status: 302, location: "/dashboard?error=", cacheControl: "no-store" },
  ],
  [
    "survey without today as a training day is stored",
    saveSurveyD,
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  ["an unplanned day shows one recommended path and no videos", dashboardOffersPaths, { status: 200 }],
  [
    "a path for tomorrow is refused and changes nothing",
    refusePathForTomorrow,
    { status: 302, location: "/dashboard?error=", cacheControl: "no-store" },
  ],
  [
    "choosing the extra session shows videos that survive a reload",
    () => choosePath("one_off", "Extra session."),
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "undoing the choice brings the paths back",
    undoPath,
    { status: 302, exactLocation: "/dashboard", cacheControl: "no-store" },
  ],
  [
    "a move, if offered, frees its source day until it is undone",
    moveAndUndo,
    { status: 302, exactLocation: "/dashboard" },
  ],
  [
    "survey with four training days is stored and plans those four",
    () => saveShorterWeek(surveyE),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  ["four training days offer three videos today", dashboardFirstOpen, { status: 200, loaded: true, today: true }],
  [
    "four training days show the same three videos on reload",
    dashboardReload,
    { status: 200, loaded: true, today: true, stable: true },
  ],
  [
    "survey with four training days but not today is stored",
    () => saveShorterWeek(surveyF),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  ["an unplanned day of a four-day week shows one recommended path", dashboardOffersPaths, { status: 200 }],
  [
    "survey with three training days is stored and plans those three",
    () => saveShorterWeek(surveyG),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  ["three training days offer three videos today", dashboardFirstOpen, { status: 200, loaded: true, today: true }],
  [
    "three training days show the same three videos on reload",
    dashboardReload,
    { status: 200, loaded: true, today: true, stable: true },
  ],
  [
    "survey with three training days but not today is stored",
    () => saveShorterWeek(surveyH),
    { status: 302, location: "/dashboard", cacheControl: "no-store" },
  ],
  ["an unplanned day of a three-day week shows one recommended path", dashboardOffersPaths, { status: 200 }],
  [
    "signout clears session",
    () => request("/api/auth/signout", { method: "POST" }),
    { status: 302, location: "/", cacheControl: "no-store" },
  ],
  ["dashboard redirects after signout", () => request("/dashboard"), { status: 302, exactLocation: "/auth/signin" }],
  [
    "a signed-in person without a reset link cannot set a new password",
    async () => {
      await signIn(password);
      const page = await expectRefusal(await request("/auth/new-password"), RESET_LINK_REFUSED);
      const actual = await expectRefusal(await saveNewPassword(newPassword), RESET_LINK_REFUSED);
      await signOut();
      return { ...actual, problems: [...page.problems.map((problem) => `the page: ${problem}`), ...actual.problems] };
    },
    { status: 302, location: "/auth/forgot-password?error=", cacheControl: "no-store" },
  ],
  [
    "a reset request gives the same answer for a known and an unknown address",
    requestResets,
    { status: 302, exactLocation: "/auth/reset-sent", cacheControl: "no-store" },
  ],
  [
    "a link from a custom email template waits for Continue",
    openTemplateLink,
    { status: 200, cacheControl: "no-store" },
  ],
  ["the emailed link leads to the app", openResetLink, { status: 200, cacheControl: "no-store" }],
  [
    "Continue accepts the link",
    pressContinue,
    { status: 302, exactLocation: "/auth/new-password", cacheControl: "no-store" },
  ],
  ["the new-password page names the account", newPasswordPage, { status: 200, cacheControl: "no-store" }],
  [
    "two different passwords are refused",
    async () => expectRefusal(await saveNewPassword(newPassword, password), "Passwords do not match"),
    { status: 302, location: "/auth/new-password?error=", cacheControl: "no-store" },
  ],
  [
    "the new password is saved",
    () => saveNewPassword(newPassword),
    { status: 302, exactLocation: "/auth/password-changed", cacheControl: "no-store" },
  ],
  ["the person is signed in after the reset", dashboard, { status: 200, loaded: true }],
  ["signout after the reset", signOut, { status: 302, location: "/" }],
  [
    "a used link is refused",
    reopenUsedLink,
    { status: 302, location: "/auth/forgot-password?error=", cacheControl: "no-store" },
  ],
  ["the old password no longer works", () => signIn(password), { status: 302, location: "/auth/signin?error=" }],
  ["the new password works", () => signIn(newPassword), { status: 302, exactLocation: "/dashboard" }],
];

let failed = 0;
for (const [name, run, expected] of steps) {
  let actual;
  try {
    actual = await run();
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}`);
    console.log(`      ${error.message}${error.cause?.code ? ` (${error.cause.code})` : ""}`);
    continue;
  }
  const problems = actual.problems ?? [];
  const ok =
    actual.status === expected.status &&
    problems.length === 0 &&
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
    for (const problem of problems) console.log(`      ${problem}`);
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
