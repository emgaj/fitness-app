// RLS check: proves Supabase Auth creates one profile per account and profile rows are isolated by owner,
// that the shared catalogue (trainers, videos) is readable by signed-in people and writable by no API role,
// and that no person, signed in or anonymous, can read or change another person's rows in any personal table.
// Every table in src/db/database.types.ts must be classified in `tables` below; the classification drives the checks.
// It also proves that the database refuses nested or repeated survey days, even in the person's own row,
// that a day proposal cannot be written outside UTC yesterday to tomorrow, and that only a proposed day can be answered.
// Owners may delete own workouts and day proposals with a chosen path, so it also proves that nobody else can,
// and that a planned day proposal cannot be deleted at all.
// A refusal alone is not trusted: after each attempt the owner reads their rows back and they must be identical.
// Uses the publishable key only, so row-level security is active. Run against local Supabase:
//   node --env-file=.env scripts/rls-check.mjs
// Requires email confirmations disabled so signUp returns a usable session immediately.

import { readFileSync } from "node:fs";
import path from "node:path";
import { URL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { listPublicRelations } from "./public-tables.mjs";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const password = "Rls-Check-Passw0rd!";
const runId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const surveyColumnSelect = [
  "id",
  "goal",
  "activity_last_month",
  "cardio_experience",
  "strength_experience",
  "training_days",
  "intense_days",
  "session_minutes",
  "impact_allowed",
  "preferred_trainers",
  "age_band",
  "survey_version",
  "survey_completed_at",
].join(", ");
const seededTrainers = [
  { id: "caroline_girvan", display_name: "Caroline Girvan" },
  { id: "codziennie_fit", display_name: "CodziennieFit" },
];
// Seeded active cardio/light videos from 20261217140000_seed_catalogue_videos.sql.
const seededVideoIds = ["cf-cardio-starter", "cf-super-start", "cg-liss-cardio-30"];

// The UTC date is taken once, so every check uses the same days. A run that crosses midnight UTC can fail: repeat it.
const startedAt = Date.now();

function utcDay(offset) {
  return new Date(startedAt + offset * 86_400_000).toISOString().slice(0, 10);
}

// 0 (today), or 1 (tomorrow) when today is that UTC weekday (0 is Sunday, 1 is Monday). For `moved_from` rules that
// cannot be tried on every weekday; the day_proposals policies accept both days.
function offsetAvoiding(weekday) {
  return new Date(startedAt).getUTCDay() === weekday ? 1 : 0;
}

let failed = 0;

function report(name, ok, details = []) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failed++;
    for (const detail of details) {
      console.log(`      ${detail}`);
    }
  }
}

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
}

function isPermissionDenied(error, table) {
  return error?.code === "42501" && new RegExp(`permission denied for table ${table}\\b`, "i").test(error.message);
}

function isRlsViolation(error) {
  return error?.code === "42501" && /new row violates row-level security policy/i.test(error.message);
}

function idsFromRows(rows) {
  return Array.isArray(rows)
    ? rows
        .map((row) => row.id)
        .sort()
        .join(", ")
    : String(rows);
}

function describeResult({ data, error }) {
  if (error) {
    if (error.code === "42501" && /permission denied for table/i.test(error.message)) {
      return `${error.message} (${error.code})`;
    }
    if (isRlsViolation(error)) {
      return `new row violates row-level security policy (${error.code})`;
    }
    return `${error.message} (${error.code ?? "no SQLSTATE"})`;
  }

  // A write sent without `.select()` returns no rows, so acceptance is all that is known.
  if (data === null) return "no error: the request was accepted";
  return `${Array.isArray(data) ? data.length : "unknown"} row(s): [${idsFromRows(data)}]`;
}

function sameIds(data, expectedIds) {
  if (!Array.isArray(data)) return false;
  const actual = data.map((row) => row.id).sort();
  const expected = [...expectedIds].sort();
  return actual.length === expected.length && actual.every((id, index) => id === expected[index]);
}

function expectRows(name, result, expectedIds) {
  const ok = !result.error && sameIds(result.data, expectedIds);
  report(name, ok, [
    `expected ${expectedIds.length} row(s): [${expectedIds.join(", ")}]`,
    "permission denied would mean the authenticated table grant is missing",
    `observed ${describeResult(result)}`,
  ]);
}

function expectZeroRowsByPolicy(name, result) {
  const ok = !result.error && sameIds(result.data, []);
  const expected =
    "expected 0 rows from RLS policy filtering; permission denied would mean the authenticated grant is missing";
  report(name, ok, [expected, `observed ${describeResult(result)}`]);
}

function expectRlsRejection(name, result) {
  const ok = isRlsViolation(result.error);
  report(name, ok, [
    "expected WITH CHECK rejection: new row violates row-level security policy",
    `observed ${describeResult(result)}`,
  ]);
}

function expectCheckViolation(name, result, constraintName) {
  const ok = result.error?.code === "23514" && result.error?.message?.includes(constraintName);
  report(name, ok, [
    `expected CHECK rejection from ${constraintName} (SQLSTATE 23514)`,
    `observed ${describeResult(result)}`,
  ]);
}

function expectForeignKeyViolation(name, result) {
  report(name, result.error?.code === "23503", [
    "expected foreign key rejection (SQLSTATE 23503)",
    `observed ${describeResult(result)}`,
  ]);
}

function expectPermissionDenied(name, result, table) {
  const ok = isPermissionDenied(result.error, table);
  report(name, ok, [
    `expected grant rejection: permission denied for table ${table}`,
    "any other outcome would mean the role holds this privilege and at most a policy is protecting the table",
    `observed ${describeResult(result)}`,
  ]);
}

function expectSeededTrainers(name, result) {
  const rows = Array.isArray(result.data) ? [...result.data].sort((a, b) => a.id.localeCompare(b.id)) : null;
  const ok =
    !result.error &&
    rows !== null &&
    rows.length === seededTrainers.length &&
    rows.every(
      (row, index) => row.id === seededTrainers[index].id && row.display_name === seededTrainers[index].display_name,
    );
  report(name, ok, [
    `expected exactly ${JSON.stringify(seededTrainers)}`,
    "permission denied would mean the authenticated select grant is missing",
    `observed ${result.error ? describeResult(result) : JSON.stringify(rows)}`,
  ]);
}

function sameArray(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    actual.every((value, index) => value === expected[index])
  );
}

function surveyAnswers(overrides = {}) {
  return {
    goal: "weight_loss",
    activity_last_month: "1_2",
    cardio_experience: "occasional",
    strength_experience: "none",
    training_days: ["mon", "tue", "wed", "thu", "fri"],
    intense_days: ["tue", "thu"],
    session_minutes: "30",
    impact_allowed: true,
    preferred_trainers: ["no_preference"],
    age_band: null,
    survey_version: 1,
    survey_completed_at: new Date().toISOString(),
    ...overrides,
  };
}

function matchesSurveyAnswers(row, expected) {
  return (
    row?.goal === expected.goal &&
    row.activity_last_month === expected.activity_last_month &&
    row.cardio_experience === expected.cardio_experience &&
    row.strength_experience === expected.strength_experience &&
    sameArray(row.training_days, expected.training_days) &&
    sameArray(row.intense_days, expected.intense_days) &&
    row.session_minutes === expected.session_minutes &&
    row.impact_allowed === expected.impact_allowed &&
    sameArray(row.preferred_trainers, expected.preferred_trainers) &&
    row.age_band === expected.age_band &&
    row.survey_version === expected.survey_version &&
    (expected.survey_completed_at === null
      ? row.survey_completed_at === null
      : typeof row.survey_completed_at === "string")
  );
}

function expectSurveyAnswers(name, result, expected) {
  const row = Array.isArray(result.data) ? result.data[0] : null;
  const ok =
    !result.error && Array.isArray(result.data) && result.data.length === 1 && matchesSurveyAnswers(row, expected);
  report(name, ok, [
    `expected survey answers ${JSON.stringify({ ...expected, survey_completed_at: Boolean(expected.survey_completed_at) })}`,
    `observed ${result.error ? describeResult(result) : JSON.stringify(row)}`,
  ]);
}

const trainingWeeks = [
  { training_days: ["mon", "tue", "wed", "thu", "fri"], intense_days: ["tue", "thu"] },
  { training_days: ["wed", "thu", "fri", "sat", "sun"], intense_days: ["wed", "sat"] },
];

// Always returns a value other than `current`, so an attempted change can never equal the stored one.
function nextOf(values, current) {
  const index = values.findIndex((value) => isDeepStrictEqual(value, current));
  return values[(index + 1) % values.length];
}

function oneMinuteAfter(timestamp) {
  return new Date(Date.parse(timestamp) + 60_000).toISOString();
}

// Days next to today for `unusedKey`: yesterday and tomorrow, which the day_proposals policies accept, so that only the
// ownership test can refuse the attempt. The third is outside that window; only anon uses it, and has no grant at all.
function unusedDay(n) {
  return { local_date: utcDay({ 1: -1, 2: 1, 3: 3 }[n]) };
}

// Every table and view in the `public` schema, classified. How to add one: context/foundation/test-plan.md §6.3.
//
// personal: each row belongs to one person.
//   ownerColumn     column holding the owner's user id
//   conflictKey     primary key columns
//   ownerCanInsert  false when rows are created by the database, so the owner stores values with an update
//   row(ownerId)    a complete, valid row for that person
//   unusedKey(n)    key values, different for each n, that no person has a row for; {} when the owner column is
//                   the whole key and a second row per person cannot exist
//   change(row)     new values for an existing row; every column must differ from the stored one
//   refusals        how each attempt by another signed-in person must be refused (see `refusalChecks`)
// shared: the same rows for every signed-in person, writable by no API role.
//   row             a complete, valid row that does not exist
const tables = {
  profiles: {
    kind: "personal",
    ownerColumn: "id",
    conflictKey: ["id"],
    ownerCanInsert: false,
    row: (ownerId) => ({ id: ownerId, ...surveyAnswers({ age_band: "30s" }), timezone: "Europe/Warsaw" }),
    unusedKey: () => ({}),
    change: (row) => ({
      goal: nextOf(["weight_loss", "healthy_lifestyle", "strength"], row.goal),
      activity_last_month: nextOf(["1_2", "3_4"], row.activity_last_month),
      cardio_experience: nextOf(["none", "occasional"], row.cardio_experience),
      strength_experience: nextOf(["none", "occasional"], row.strength_experience),
      ...trainingWeeks.find((week) => !isDeepStrictEqual(week.training_days, row.training_days)),
      session_minutes: nextOf(["30", "45"], row.session_minutes),
      impact_allowed: !row.impact_allowed,
      preferred_trainers: nextOf([["no_preference"], ["codziennie_fit"]], row.preferred_trainers),
      age_band: nextOf(["30s", "40s"], row.age_band),
      survey_version: row.survey_version + 1,
      survey_completed_at: oneMinuteAfter(row.survey_completed_at),
      timezone: nextOf(["Europe/Warsaw", "Asia/Tokyo"], row.timezone),
    }),
    refusals: {
      select: "zeroRows",
      insert: "policy",
      upsert: "policy",
      update: "zeroRows",
      transfer: "policy",
      delete: "zeroRows",
    },
  },
  day_proposals: {
    kind: "personal",
    ownerColumn: "user_id",
    conflictKey: ["user_id", "local_date"],
    ownerCanInsert: true,
    // A chosen origin, so that only the ownership test can stop another person's delete: planned rows are never
    // deletable. It is `one_off` because no `moved` row is valid on a Sunday.
    row: (ownerId) => ({
      user_id: ownerId,
      local_date: utcDay(0),
      origin: "one_off",
      moved_from: null,
      type: "cardio",
      intensity: "light",
      pick_video_id: seededVideoIds[0],
      alt_1_video_id: seededVideoIds[1],
      alt_2_video_id: seededVideoIds[2],
      rest_reason: "off_plan_run_long",
      generated_at: "2026-12-17T06:00:00.000Z",
    }),
    unusedKey: unusedDay,
    // Leaves out `origin` and `moved_from`: B's stored row is built from these values, and the only other chosen origin
    // is invalid on a Sunday. Policies guard whole rows, so the other columns show a change just as well.
    change: (row) => ({
      type: nextOf(["cardio", "strength"], row.type),
      intensity: nextOf(["light", "moderate", "intense"], row.intensity),
      pick_video_id: row.alt_1_video_id,
      alt_1_video_id: row.alt_2_video_id,
      alt_2_video_id: row.pick_video_id,
      rest_reason: nextOf(["off_plan_run_long", "off_plan_run_intense"], row.rest_reason),
      generated_at: oneMinuteAfter(row.generated_at),
    }),
    refusals: {
      select: "zeroRows",
      insert: "policy",
      upsert: "policy",
      update: "zeroRows",
      transfer: "policy",
      delete: "zeroRows",
    },
  },
  session_confirmations: {
    kind: "personal",
    ownerColumn: "user_id",
    conflictKey: ["user_id", "local_date"],
    ownerCanInsert: true,
    // The foreign key needs a proposal for the same day: checkOwnDayProposals stores today's.
    row: (ownerId) => ({
      user_id: ownerId,
      local_date: utcDay(0),
      happened: true,
      answered_at: "2026-12-17T20:00:00.000Z",
    }),
    // storeNeighbouringProposals stores the proposals for these days.
    unusedKey: unusedDay,
    change: (row) => ({
      happened: !row.happened,
      answered_at: oneMinuteAfter(row.answered_at),
    }),
    refusals: {
      select: "zeroRows",
      insert: "policy",
      upsert: "policy",
      update: "zeroRows",
      transfer: "policy",
      delete: "permission",
    },
  },
  own_workouts: {
    kind: "personal",
    ownerColumn: "user_id",
    conflictKey: ["user_id", "local_date"],
    ownerCanInsert: true,
    row: (ownerId) => ({
      user_id: ownerId,
      local_date: utcDay(0),
      type: "strength",
      intensity: "moderate",
      logged_at: "2026-12-17T20:00:00.000Z",
    }),
    unusedKey: unusedDay,
    change: (row) => ({
      type: nextOf(["cardio", "strength"], row.type),
      intensity: nextOf(["light", "moderate", "intense"], row.intensity),
      logged_at: oneMinuteAfter(row.logged_at),
    }),
    refusals: {
      select: "zeroRows",
      insert: "policy",
      upsert: "policy",
      update: "zeroRows",
      transfer: "policy",
      delete: "zeroRows",
    },
  },
  trainers: {
    kind: "shared",
    row: { id: "rls_check", display_name: "RLS check" },
  },
  videos: {
    kind: "shared",
    row: {
      id: "cg-rls-check",
      trainer_id: "caroline_girvan",
      title: "RLS check",
      url: `https://example.com/rls-check-${runId}`,
      duration_minutes: 30,
      type: "cardio",
      intensity: "light",
      high_impact: false,
    },
  },
};

const refusalChecks = {
  zeroRows: expectZeroRowsByPolicy,
  policy: expectRlsRejection,
  permission: expectPermissionDenied,
};

function checkClassification() {
  let relations;
  try {
    relations = listPublicRelations(
      readFileSync(path.join(import.meta.dirname, "../src/db/database.types.ts"), "utf8"),
    );
  } catch (error) {
    report("list of public tables can be read from src/db/database.types.ts", false, [`observed ${error.message}`]);
    return;
  }

  for (const name of relations) {
    const classified = Object.hasOwn(tables, name) && ["personal", "shared"].includes(tables[name].kind);
    report(`table ${classified ? "classified" : "not classified"}: ${name}`, classified, [
      `\`${name}\` exists in the public schema, but nothing checks who can read or change its rows`,
      `add \`${name}\` to \`tables\` in scripts/rls-check.mjs:`,
      '  kind "personal" if each row belongs to one person, kind "shared" if everyone reads the same rows',
      "steps and an example: context/foundation/test-plan.md §6.3",
    ]);
  }

  for (const name of Object.keys(tables).filter((table) => !relations.includes(table))) {
    report(`classified table does not exist: ${name}`, false, [
      `\`tables\` in scripts/rls-check.mjs has \`${name}\`, but src/db/database.types.ts does not`,
      "remove the entry if the table was dropped, or run `npm run db:types` if the types are out of date",
      "see context/foundation/test-plan.md §6.3",
    ]);
  }
}

async function provisionUser(label) {
  const client = makeClient();
  const email = `rls-check-${label.toLowerCase()}-${runId}@example.com`;
  const { data, error } = await client.auth.signUp({ email, password });
  const session = data?.session;
  const user = data?.user;
  const ok = !error && Boolean(user?.id) && Boolean(session?.access_token);

  report(`provision ${label} account`, ok, [
    "expected signUp to return a confirmed local user and session",
    error
      ? `observed ${error.message}`
      : `observed user=${user?.id ?? "missing"} session=${session ? "present" : "missing"}`,
  ]);

  if (!ok) return null;

  const { error: sessionError } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });

  report(`attach ${label} session to isolated client`, !sessionError, [
    "expected client session setup to succeed",
    sessionError ? `observed ${sessionError.message}` : "observed no error",
  ]);

  if (sessionError) return null;

  return { label, id: user.id, email, client };
}

async function checkOwnProfile(user) {
  const answers = surveyAnswers();

  expectRows(
    `trigger created exactly one profile row for ${user.label}`,
    await user.client.from("profiles").select("id").eq("id", user.id),
    [user.id],
  );

  expectRows(
    `${user.label} selects only ${user.label}'s own profile`,
    await user.client.from("profiles").select("id"),
    [user.id],
  );

  expectRows(
    `${user.label} updates ${user.label}'s own profile`,
    await user.client.from("profiles").update({ id: user.id }).eq("id", user.id).select("id"),
    [user.id],
  );

  expectRows(
    `${user.label} updates ${user.label}'s own survey columns`,
    await user.client.from("profiles").update(answers).eq("id", user.id).select("id"),
    [user.id],
  );

  expectSurveyAnswers(
    `${user.label} reads back ${user.label}'s own survey answers`,
    await user.client.from("profiles").select(surveyColumnSelect).eq("id", user.id),
    answers,
  );

  expectZeroRowsByPolicy(
    `${user.label} cannot delete ${user.label}'s own profile`,
    await user.client.from("profiles").delete().eq("id", user.id).select("id"),
  );

  expectRlsRejection(
    `${user.label} cannot insert a second profile for ${user.label}`,
    await user.client.from("profiles").insert({ id: user.id }).select("id"),
  );
}

async function checkSurveyConstraints(user) {
  expectCheckViolation(
    "training_days rejects three weekdays",
    await user.client
      .from("profiles")
      .update(
        surveyAnswers({
          training_days: ["mon", "tue", "wed"],
          intense_days: ["mon", "tue"],
          survey_completed_at: null,
        }),
      )
      .eq("id", user.id)
      .select("id"),
    "profiles_training_days_count_distinct",
  );

  expectCheckViolation(
    "training_days rejects six weekdays",
    await user.client
      .from("profiles")
      .update(
        surveyAnswers({
          training_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
          intense_days: ["mon", "tue"],
          survey_completed_at: null,
        }),
      )
      .eq("id", user.id)
      .select("id"),
    "profiles_training_days_count_distinct",
  );

  for (const [name, days] of [
    ["four", { training_days: ["mon", "tue", "wed", "thu"], intense_days: ["mon", "tue"] }],
    ["five", { training_days: ["mon", "tue", "wed", "thu", "fri"], intense_days: ["mon", "tue"] }],
  ]) {
    const answers = surveyAnswers({ ...days, survey_completed_at: null });
    expectSurveyAnswers(
      `training_days accepts ${name} weekdays`,
      await user.client.from("profiles").update(answers).eq("id", user.id).select(surveyColumnSelect),
      answers,
    );
  }

  expectCheckViolation(
    "intense_days rejects one weekday",
    await user.client
      .from("profiles")
      .update(surveyAnswers({ intense_days: ["mon"], survey_completed_at: null }))
      .eq("id", user.id)
      .select("id"),
    "profiles_intense_days_two_of_training_days",
  );

  expectCheckViolation(
    "intense_days rejects three weekdays",
    await user.client
      .from("profiles")
      .update(surveyAnswers({ intense_days: ["mon", "tue", "wed"], survey_completed_at: null }))
      .eq("id", user.id)
      .select("id"),
    "profiles_intense_days_two_of_training_days",
  );

  expectCheckViolation(
    "intense_days rejects a weekday outside training_days",
    await user.client
      .from("profiles")
      .update(
        surveyAnswers({
          intense_days: ["mon", "sat"],
          survey_completed_at: null,
        }),
      )
      .eq("id", user.id)
      .select("id"),
    "profiles_intense_days_two_of_training_days",
  );

  expectCheckViolation(
    "intense_days rejects a weekday outside four training_days",
    await user.client
      .from("profiles")
      .update(
        surveyAnswers({
          training_days: ["mon", "tue", "wed", "thu"],
          intense_days: ["mon", "fri"],
          survey_completed_at: null,
        }),
      )
      .eq("id", user.id)
      .select("id"),
    "profiles_intense_days_two_of_training_days",
  );

  expectCheckViolation(
    "survey completion rejects a missing blocking answer",
    await user.client
      .from("profiles")
      .update(surveyAnswers({ impact_allowed: null }))
      .eq("id", user.id)
      .select("id"),
    "profiles_survey_completed_requires_answers",
  );

  expectCheckViolation(
    "preferred_trainers rejects no_preference with another trainer",
    await user.client
      .from("profiles")
      .update(
        surveyAnswers({
          preferred_trainers: ["no_preference", "caroline_girvan"],
          survey_completed_at: null,
        }),
      )
      .eq("id", user.id)
      .select("id"),
    "profiles_preferred_trainers_distinct",
  );

  await checkRefusedDaysChangeNothing(user);
}

// Day lists that the survey endpoint would refuse, written straight to the person's own row. Each attempt breaks one
// constraint only and also carries a new, valid session length, so storing only part of it would show.
async function checkRefusedDaysChangeNothing(user) {
  const answers = surveyAnswers();
  expectSurveyAnswers(
    "refused days, setup: a complete survey is stored",
    await user.client.from("profiles").update(answers).eq("id", user.id).select(surveyColumnSelect),
    answers,
  );
  const before = await readOwnerRows("profiles", user);
  if (!before.rows) {
    report("refused days, setup: the stored survey can be read", false, [`observed ${before.problem}`]);
    return;
  }

  for (const [name, days, constraintName] of [
    [
      "training_days rejects a nested list",
      { training_days: [["mon", "tue", "wed", "thu", "fri"]] },
      "profiles_training_days_flat",
    ],
    ["intense_days rejects a nested list", { intense_days: [["tue"], ["thu"]] }, "profiles_intense_days_flat"],
    [
      "training_days rejects a repeated weekday",
      { training_days: ["mon", "tue", "wed", "thu", "thu"] },
      "profiles_training_days_count_distinct",
    ],
    [
      "intense_days rejects a repeated weekday",
      { intense_days: ["tue", "tue"] },
      "profiles_intense_days_two_of_training_days",
    ],
  ]) {
    expectCheckViolation(
      name,
      await user.client
        .from("profiles")
        .update(surveyAnswers({ ...days, session_minutes: "45" }))
        .eq("id", user.id)
        .select("id"),
      constraintName,
    );

    const { rows, problem } = await readOwnerRows("profiles", user);
    report(`${name}: the stored survey is unchanged`, isDeepStrictEqual(rows, before.rows), [
      "expected the row to be identical to the one before the attempt",
      `observed ${problem ?? describeDifference(before.rows, rows)}`,
    ]);
  }
}

async function checkSharedTables(user) {
  const readTrainers = () => user.client.from("trainers").select("id, display_name");
  const anon = makeClient();

  expectSeededTrainers(`${user.label} reads both seeded trainers`, await readTrainers());

  for (const [table, { row }] of Object.entries(tables).filter(([, { kind }]) => kind === "shared")) {
    const read = await user.client.from(table).select("*").limit(1);
    report(`${table}, signed-in select: returns rows`, !read.error && read.data.length === 1, [
      "expected at least 1 row; permission denied would mean the authenticated select grant is missing",
      `observed ${describeResult(read)}`,
    ]);

    expectPermissionDenied(`${table}, anon select: refusal`, await anon.from(table).select("id").limit(1), table);

    for (const [who, client] of [
      ["signed-in", user.client],
      ["anon", anon],
    ]) {
      // The row does not exist: a missing grant is refused anyway, and a broken one cannot damage the catalogue.
      expectPermissionDenied(`${table}, ${who} insert: refusal`, await client.from(table).insert(row), table);
      // Privileges can be granted for single columns, and a write to several columns is refused if any one of them
      // lacks the privilege. So each column is tried alone, with a value that already exists.
      for (const [column, value] of Object.entries(read.data?.[0] ?? {})) {
        expectPermissionDenied(
          `${table}.${column}, ${who} insert: refusal`,
          await client.from(table).insert({ [column]: value }),
          table,
        );
        expectPermissionDenied(
          `${table}.${column}, ${who} update: refusal`,
          await client
            .from(table)
            .update({ [column]: value })
            .eq("id", row.id),
          table,
        );
      }
      expectPermissionDenied(
        `${table}, ${who} delete: refusal`,
        await client.from(table).delete().eq("id", row.id),
        table,
      );
    }
  }

  expectSeededTrainers("trainers are unchanged after the write attempts", await readTrainers());
}

async function checkOwnDayProposals(user) {
  const row = tables.day_proposals.row(user.id);
  // day_proposals has no id column; alias user_id so the shared row helpers compare owners.
  const ownerSelect = "id:user_id";
  const deleteDay = (local_date) =>
    user.client
      .from("day_proposals")
      .delete()
      .eq("user_id", user.id)
      .eq("local_date", local_date)
      .select(`${ownerSelect}, local_date`);

  async function expectNoProposal(name, local_date) {
    const { data, error } = await user.client.from("day_proposals").select(ownerSelect).eq("local_date", local_date);
    report(name, !error && data.length === 0, [
      `expected no row for ${local_date}`,
      `observed ${describeResult({ data, error })}`,
    ]);
  }

  // Without the origin columns, as the Worker released before them writes it.
  const plannedRow = Object.fromEntries(
    Object.entries(row).filter(([column]) => !["origin", "moved_from"].includes(column)),
  );
  expectRows(
    `${user.label} inserts ${user.label}'s own day proposal`,
    await user.client.from("day_proposals").insert(plannedRow).select(ownerSelect),
    [user.id],
  );

  expectRows(
    `${user.label} selects only ${user.label}'s own day proposals`,
    await user.client.from("day_proposals").select(ownerSelect),
    [user.id],
  );

  expectRows(
    `${user.label} updates ${user.label}'s own day proposal`,
    await user.client
      .from("day_proposals")
      .update({ generated_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("local_date", row.local_date)
      .select(ownerSelect),
    [user.id],
  );

  const before = await readOwnerRows("day_proposals", user);
  const stored = before.rows?.[0];
  report(
    `${user.label}'s day proposal without an origin is stored as planned`,
    stored?.origin === "planned" && stored.moved_from === null,
    [
      "expected origin=planned and moved_from=null",
      `observed ${before.problem ?? JSON.stringify(pick(stored, ["origin", "moved_from"]))}`,
    ],
  );

  const plannedDelete = `${user.label} cannot delete ${user.label}'s own planned day proposal`;
  expectZeroRowsByPolicy(plannedDelete, await deleteDay(row.local_date));
  const after = await readOwnerRows("day_proposals", user);
  const problem = before.problem ?? after.problem;
  report(`${plannedDelete}: the stored row is unchanged`, !problem && isDeepStrictEqual(after.rows, before.rows), [
    "expected the row to be identical to the one before the attempt",
    `observed ${problem ?? describeDifference(before.rows, after.rows)}`,
  ]);

  expectRows(
    `${user.label} turns ${user.label}'s own planned day proposal into an extra session`,
    await user.client
      .from("day_proposals")
      .update({ origin: "one_off" })
      .eq("user_id", user.id)
      .eq("local_date", row.local_date)
      .select(ownerSelect),
    [user.id],
  );
  expectRows(`${user.label} deletes ${user.label}'s own extra session`, await deleteDay(row.local_date), [user.id]);
  await expectNoProposal(`${user.label} has no day proposal after deleting the extra session`, row.local_date);

  // A Sunday has no later day in its week, so a move is then stored for Monday.
  const moveOffset = offsetAvoiding(0);
  const move = { ...row, local_date: utcDay(moveOffset), origin: "moved", moved_from: utcDay(moveOffset + 1) };
  expectRows(
    `${user.label} inserts ${user.label}'s own moved session`,
    await user.client.from("day_proposals").insert(move).select(ownerSelect),
    [user.id],
  );
  expectRows(`${user.label} deletes ${user.label}'s own moved session`, await deleteDay(move.local_date), [user.id]);
  await expectNoProposal(`${user.label} has no day proposal after deleting the moved session`, move.local_date);

  // The checks that follow need a proposal for today. An upsert, so that a failed delete above does not fail this too.
  expectRows(
    `${user.label} stores today's day proposal again`,
    await user.client
      .from("day_proposals")
      .upsert(row, { onConflict: tables.day_proposals.conflictKey.join(",") })
      .select(ownerSelect),
    [user.id],
  );
}

// The date window in the insert and update policies. Not covered: the USING conditions that stop an update or a delete of
// a row that is already old. Such a row cannot be created through the API, so review them by reading the migrations.
async function checkDayProposalFreeze(user) {
  const row = tables.day_proposals.row(user.id);

  for (const [when, local_date] of [
    ["two days ago", utcDay(-2)],
    ["two days ahead", utcDay(2)],
  ]) {
    for (const [name, attempt] of [
      [
        `${user.label} cannot insert a day proposal dated ${when}`,
        () => user.client.from("day_proposals").insert({ ...row, local_date }),
      ],
      [
        `${user.label} cannot move today's day proposal to ${when}`,
        () =>
          user.client
            .from("day_proposals")
            .update({ local_date })
            .eq("user_id", user.id)
            .eq("local_date", row.local_date),
      ],
    ]) {
      const before = await readOwnerRows("day_proposals", user);
      expectRlsRejection(name, await attempt());
      const after = await readOwnerRows("day_proposals", user);
      const problem = before.problem ?? after.problem;
      report(`${name}: the stored rows are unchanged`, !problem && isDeepStrictEqual(after.rows, before.rows), [
        "expected the rows to be identical to those before the attempt",
        `observed ${problem ?? describeDifference(before.rows, after.rows)}`,
      ]);
    }
  }
}

async function checkOwnSessionConfirmations(user) {
  const row = tables.session_confirmations.row(user.id);
  const ownerSelect = "id:user_id";

  async function expectStoredAnswer(name, happened) {
    const { rows, problem } = await readOwnerRows("session_confirmations", user);
    const ok = rows?.length === 1 && rows[0].local_date === row.local_date && rows[0].happened === happened;
    report(name, ok, [
      `expected one row for ${row.local_date} with happened=${happened}`,
      `observed ${problem ?? JSON.stringify(rows)}`,
    ]);
  }

  expectRows(
    `${user.label} inserts ${user.label}'s own session confirmation`,
    await user.client.from("session_confirmations").insert(row).select(ownerSelect),
    [user.id],
  );
  await expectStoredAnswer(`${user.label} reads back ${user.label}'s own session confirmation`, row.happened);

  expectRows(
    `${user.label} changes ${user.label}'s own answer`,
    await user.client
      .from("session_confirmations")
      .update({ happened: !row.happened, answered_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("local_date", row.local_date)
      .select(ownerSelect),
    [user.id],
  );
  await expectStoredAnswer(`${user.label} reads back the changed answer`, !row.happened);

  expectPermissionDenied(
    `${user.label} cannot delete ${user.label}'s own session confirmation`,
    await user.client.from("session_confirmations").delete().eq("user_id", user.id).select(ownerSelect),
    "session_confirmations",
  );

  expectForeignKeyViolation(
    `${user.label} cannot answer for a day without a proposal`,
    await user.client.from("session_confirmations").insert({ ...row, local_date: utcDay(-7) }),
  );
}

async function checkOwnWorkouts(user) {
  const row = tables.own_workouts.row(user.id);
  const ownerSelect = "id:user_id";
  const replacement = { ...row, type: "cardio", intensity: "intense" };

  async function expectStoredWorkout(name, expected) {
    const { data, error } = await user.client.from("own_workouts").select("local_date, type, intensity");
    const wanted = expected ? [pick(expected, ["local_date", "type", "intensity"])] : [];
    report(name, !error && isDeepStrictEqual(data, wanted), [
      `expected ${JSON.stringify(wanted)}`,
      `observed ${error ? describeResult({ data, error }) : JSON.stringify(data)}`,
    ]);
  }

  expectRows(
    `${user.label} inserts ${user.label}'s own workout`,
    await user.client.from("own_workouts").insert(row).select(ownerSelect),
    [user.id],
  );
  await expectStoredWorkout(`${user.label} reads back ${user.label}'s own workout`, row);

  expectRows(
    `${user.label} replaces ${user.label}'s own workout`,
    await user.client
      .from("own_workouts")
      .upsert(replacement, { onConflict: tables.own_workouts.conflictKey.join(",") })
      .select(ownerSelect),
    [user.id],
  );
  await expectStoredWorkout(`${user.label} reads back the replaced workout`, replacement);

  expectRows(
    `${user.label} removes ${user.label}'s own workout`,
    await user.client
      .from("own_workouts")
      .delete()
      .eq("user_id", user.id)
      .eq("local_date", row.local_date)
      .select(ownerSelect),
    [user.id],
  );
  await expectStoredWorkout(`${user.label} has no workout after removing it`, null);
}

// Gives a person proposals for yesterday and tomorrow, the days on which the other person tries to write an answer for
// them. Without these, the foreign key would refuse the attempt and hide a broken ownership policy.
async function storeNeighbouringProposals(person) {
  const { row, unusedKey, conflictKey } = tables.day_proposals;
  expectRows(
    `session_confirmations, setup: ${person.label} has proposals for yesterday and tomorrow`,
    await person.client
      .from("day_proposals")
      .upsert(
        [1, 2].map((n) => ({ ...row(person.id), ...unusedKey(n) })),
        { onConflict: conflictKey.join(",") },
      )
      .select("id:user_id"),
    [person.id, person.id],
  );
}

// All attempts use today or tomorrow: outside the date window the policy would refuse them before the CHECK constraint
// runs. Each attempt breaks one constraint only, because the database names just one of those that fail.
async function checkDayProposalConstraints(user) {
  expectCheckViolation(
    "day_proposals rejects an alternative equal to the pick",
    await user.client
      .from("day_proposals")
      .insert({
        user_id: user.id,
        local_date: utcDay(0),
        type: "cardio",
        intensity: "light",
        pick_video_id: seededVideoIds[0],
        alt_1_video_id: seededVideoIds[0],
        alt_2_video_id: null,
      })
      .select("id:user_id"),
    "day_proposals_videos_distinct",
  );

  expectCheckViolation(
    "day_proposals rejects a second alternative without a first",
    await user.client
      .from("day_proposals")
      .insert({
        user_id: user.id,
        local_date: utcDay(0),
        type: "cardio",
        intensity: "light",
        pick_video_id: seededVideoIds[0],
        alt_1_video_id: null,
        alt_2_video_id: seededVideoIds[1],
      })
      .select("id:user_id"),
    "day_proposals_alternatives_in_order",
  );

  expectCheckViolation(
    "day_proposals rejects an unknown rest reason",
    await user.client
      .from("day_proposals")
      .insert({ ...tables.day_proposals.row(user.id), rest_reason: "weekly_cap" })
      .select("id:user_id"),
    "day_proposals_rest_reason_known",
  );

  // Tomorrow replaces today on a weekday for which the attempt would break another rule or none.
  const notSunday = offsetAvoiding(0);
  const notMonday = offsetAvoiding(1);
  for (const [name, values, constraintName] of [
    ["an unknown origin", { origin: "own" }, "day_proposals_origin_known"],
    ["a move without a source day", { origin: "moved" }, "day_proposals_moved_from_only_when_moved"],
    [
      "a source day without a move",
      { local_date: utcDay(notSunday), moved_from: utcDay(notSunday + 1) },
      "day_proposals_moved_from_only_when_moved",
    ],
    // Six days back and eight days ahead both have the next weekday, so only the distance is wrong.
    [
      "a source day that is earlier",
      { local_date: utcDay(notSunday), origin: "moved", moved_from: utcDay(notSunday - 6) },
      "day_proposals_moved_from_later_same_week",
    ],
    [
      "a source day more than six days later",
      { local_date: utcDay(notSunday), origin: "moved", moved_from: utcDay(notSunday + 8) },
      "day_proposals_moved_from_later_same_week",
    ],
    // Six days ahead has the previous weekday, so the distance is allowed and only the week is wrong.
    [
      "a source day in the next week",
      { local_date: utcDay(notMonday), origin: "moved", moved_from: utcDay(notMonday + 6) },
      "day_proposals_moved_from_later_same_week",
    ],
  ]) {
    expectCheckViolation(
      `day_proposals rejects ${name}`,
      await user.client
        .from("day_proposals")
        .insert({ ...tables.day_proposals.row(user.id), ...values })
        .select("id:user_id"),
      constraintName,
    );
  }
}

async function checkTimezone(user) {
  const timezone = "Europe/Warsaw";
  const result = await user.client.from("profiles").update({ timezone }).eq("id", user.id).select("id, timezone");
  const row = Array.isArray(result.data) ? result.data[0] : null;

  report(`${user.label} sets ${user.label}'s own profile timezone`, !result.error && row?.timezone === timezone, [
    `expected one row with timezone ${timezone}`,
    `observed ${result.error ? describeResult(result) : JSON.stringify(result.data)}`,
  ]);

  expectCheckViolation(
    "profiles.timezone rejects a value longer than 64 characters",
    await user.client
      .from("profiles")
      .update({ timezone: "x".repeat(65) })
      .eq("id", user.id)
      .select("id"),
    "profiles_timezone_length",
  );
}

function pick(row, columns) {
  return Object.fromEntries(columns.map((column) => [column, row[column]]));
}

function hasKey(row, key) {
  return Object.entries(key).every(([column, value]) => row[column] === value);
}

// Stores the person's own row and returns its key, or null when that failed.
async function storeOwnRow(label, table, person) {
  const { ownerColumn, conflictKey, ownerCanInsert, row, change } = tables[table];
  const base = row(person.id);
  const values = person.label === "A" ? base : { ...base, ...change(base) };
  const query = person.client.from(table);
  const result = await (
    ownerCanInsert
      ? query.upsert(values, { onConflict: conflictKey.join(",") })
      : query.update(values).eq(ownerColumn, person.id)
  ).select(`id:${ownerColumn}`);

  expectRows(`${label}, setup: ${person.label} stores their own row`, result, [person.id]);
  return !result.error && result.data.length === 1 ? pick(values, conflictKey) : null;
}

// All of the owner's rows, read as the owner. A failed or empty read is an error, never a snapshot.
async function readOwnerRows(table, owner) {
  const { ownerColumn, conflictKey } = tables[table];
  let query = owner.client.from(table).select("*").eq(ownerColumn, owner.id);
  for (const column of conflictKey) query = query.order(column);
  const { data, error } = await query;

  if (error) return { problem: `the owner could not read their rows: ${error.message} (${error.code})` };
  if (!data?.length) return { problem: "the owner has no rows" };
  return { rows: data };
}

function describeDifference(before, after) {
  if (before.length !== after.length) return `${after.length} row(s) instead of ${before.length}`;
  const columns = Object.keys(before[0]).filter((column) =>
    before.some((row, index) => !isDeepStrictEqual(row[column], after[index][column])),
  );
  return `different values in: ${columns.join(", ")}`;
}

// Every attempt `other` and `anon` can make against `owner`'s rows in one personal table. Each attempt reports two
// assertions: "refusal" (it was refused in the expected way) and "owner read-back" (the owner's rows are identical
// afterwards). Writes that should hit a policy do not ask for the row back: returning it also needs the SELECT
// policy, which raises the same error and would hide a broken INSERT policy. A broken UPDATE or
// DELETE policy stays hidden while the SELECT policy holds, because every filtered update or delete also needs SELECT
// (test-plan.md §6.6). To see the delete assertion fail, weaken both policies.
async function checkIsolation(table, other, owner) {
  const { ownerColumn, conflictKey, row, unusedKey, change, refusals } = tables[table];
  const direction = `${table}, ${other.label} to ${owner.label}`;
  const ownerSelect = `id:${ownerColumn}`;

  const otherKey = await storeOwnRow(direction, table, other);
  const ownerKey = await storeOwnRow(direction, table, owner);
  const first = await readOwnerRows(table, owner);
  let snapshot = first.rows;
  let stored = snapshot?.find((candidate) => hasKey(candidate, ownerKey ?? {}));
  if (!otherKey || !ownerKey || !stored) {
    report(`${direction}, setup: both rows are stored and ${owner.label}'s rows can be read`, false, [
      `observed ${first.problem ?? "a missing own row"}`,
      "no attempt was made in this direction",
    ]);
    return;
  }

  const ownerRow = { [ownerColumn]: owner.id, ...ownerKey };

  // A key the owner already has would be refused as a duplicate, which could look like protection.
  function freshKey(n) {
    const key = { [ownerColumn]: owner.id, ...unusedKey(n) };
    const onlyOneRowPossible = isDeepStrictEqual(conflictKey, [ownerColumn]);
    if (
      !onlyOneRowPossible &&
      snapshot.some((candidate) => hasKey(candidate, pick({ ...candidate, ...key }, conflictKey)))
    ) {
      report(`${direction}, check itself: unusedKey(${n}) is free`, false, [`${owner.label} already has that row`]);
    }
    return key;
  }

  // A change equal to the stored value would leave no trace, so the read-back could not notice it.
  function differentValues() {
    const values = change(stored);
    const same = Object.keys(values).filter((column) => isDeepStrictEqual(values[column], stored[column]));
    if (same.length || !Object.keys(values).length) {
      report(`${direction}, check itself: the attempted change differs from the stored row`, false, [
        `same value in: ${same.join(", ") || "no changed columns at all"}`,
      ]);
    }
    return values;
  }

  async function attempt(name, refusal, request) {
    const result = await request;
    const check = refusalChecks[refusal];
    if (check) check(`${name}: refusal`, result, table);
    else report(`${name}: refusal`, false, [`\`tables\` gives no valid expected refusal: ${refusal}`]);

    const { rows, problem } = await readOwnerRows(table, owner);
    report(`${name}: owner read-back`, isDeepStrictEqual(rows, snapshot), [
      `expected ${owner.label}'s stored rows to be identical to those before the attempt`,
      `observed ${problem ?? describeDifference(snapshot, rows)}`,
    ]);

    // Judge the next attempt on its own: compare with what is stored now.
    if (rows) {
      snapshot = rows;
      stored = rows.find((candidate) => hasKey(candidate, ownerKey)) ?? stored;
    }
  }

  const from = other.client.from.bind(other.client);

  await attempt(
    `${direction}, select the owner's row`,
    refusals.select,
    from(table).select(ownerSelect).eq(ownerColumn, owner.id),
  );
  await attempt(
    `${direction}, insert a row for the owner`,
    refusals.insert,
    from(table).insert({ ...row(owner.id), ...freshKey(1) }),
  );
  await attempt(
    `${direction}, upsert over the owner's row`,
    refusals.upsert,
    from(table).upsert({ ...ownerRow, ...differentValues() }, { onConflict: conflictKey.join(",") }),
  );
  // Behavior, not proof of one policy: a filtered update also needs the SELECT policy, so either can refuse it.
  // The same holds for giving a row away.
  await attempt(
    `${direction}, update the owner's row`,
    refusals.update,
    from(table).update(differentValues()).match(ownerRow).select(ownerSelect),
  );
  await attempt(
    `${direction}, give their own row to the owner`,
    refusals.transfer,
    from(table)
      .update(freshKey(2))
      .match({ [ownerColumn]: other.id, ...otherKey }),
  );
  await attempt(
    `${direction}, delete the owner's row`,
    refusals.delete,
    from(table).delete().match(ownerRow).select(ownerSelect),
  );

  // A filtered update or delete also needs the SELECT grant, and the API refuses one without a filter. An UPDATE or
  // DELETE grant alone therefore stays invisible here; it becomes usable only with SELECT, which is checked first.
  const anon = makeClient();
  const anonAgainst = (operation) => `${table}, anon ${operation} against ${owner.label}`;

  await attempt(anonAgainst("select"), "permission", anon.from(table).select(ownerSelect).eq(ownerColumn, owner.id));
  await attempt(anonAgainst("insert"), "permission", anon.from(table).insert({ ...row(owner.id), ...freshKey(3) }));
  await attempt(anonAgainst("update"), "permission", anon.from(table).update(differentValues()).match(ownerRow));
  await attempt(anonAgainst("delete"), "permission", anon.from(table).delete().match(ownerRow));
}

if (!SUPABASE_URL || !SUPABASE_KEY) {
  const missing = ["SUPABASE_URL", "SUPABASE_KEY"].filter((name) => !process.env[name]).join(", ");

  report("environment provides Supabase publishable credentials", false, [
    `missing: ${missing}`,
    "run with: node --env-file=.env scripts/rls-check.mjs",
  ]);
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}

// The check creates accounts and attempts writes, so it must never reach a hosted project.
const host = URL.canParse(SUPABASE_URL) ? new URL(SUPABASE_URL).hostname : SUPABASE_URL;
if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) {
  report("SUPABASE_URL points to local Supabase", false, [
    `observed host: ${host}`,
    "this check creates accounts and attempts writes, so it runs against local Supabase only",
    "start it with `npx supabase start` and put its URL and key in .env",
  ]);
  console.log(`\n${failed} assertion(s) failed`);
  process.exit(1);
}

checkClassification();

const userA = await provisionUser("A");
const userB = await provisionUser("B");

if (userA && userB) {
  for (const user of [userA, userB]) {
    await checkOwnProfile(user);
    await checkOwnDayProposals(user);
    // Before any answer exists: its foreign key would also stop today's proposal from being moved.
    await checkDayProposalFreeze(user);
    await checkOwnSessionConfirmations(user);
    await checkOwnWorkouts(user);
  }
  await checkSurveyConstraints(userA);
  await checkDayProposalConstraints(userA);
  await checkTimezone(userA);
  await checkSharedTables(userA);

  for (const table of Object.keys(tables).filter((name) => tables[name].kind === "personal")) {
    // Only now: the checks of day_proposals, earlier in `tables`, need these days to be free.
    if (table === "session_confirmations") {
      await storeNeighbouringProposals(userA);
      await storeNeighbouringProposals(userB);
    }
    await checkIsolation(table, userA, userB);
    await checkIsolation(table, userB, userA);
  }
}

console.log(
  failed
    ? `\n${failed} assertion(s) failed`
    : "\nAll RLS isolation, catalogue, day proposal, session confirmation and own workout assertions passed",
);
process.exit(failed ? 1 : 0);
