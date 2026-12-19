import { describe, expect, it } from "vitest";
import { compareMigrations, compareWithRecord, formatRecord } from "./migration-state.mjs";

const PROFILES = "20260927120000_create_profiles_with_rls.sql";
const GRANTS = "20260928095800_lock_down_profiles_grants.sql";
const SURVEY = "20260930100000_add_survey_answers_to_profiles.sql";

// The shape Supabase CLI 2.117.0 prints for `migration list --output-format json`. Each pair is
// [local, remote]; an empty string means "not there".
const cliPrints = (...pairs) =>
  JSON.stringify({
    migrations: pairs.map(([local, remote]) => ({ local, remote, time: "2026-09-27 12:00:00" })),
    message: "Migrations listed",
  });

describe("compareMigrations: production lacks a migration", () => {
  it("blocks when the newest migration is missing", () => {
    const cliOutput = cliPrints(
      ["20260927120000", "20260927120000"],
      ["20260928095800", "20260928095800"],
      ["20260930100000", ""],
    );

    expect(compareMigrations({ files: [PROFILES, GRANTS, SURVEY], cliOutput })).toEqual({
      kind: "missing",
      files: [SURVEY],
    });
  });

  it("blocks when a middle migration is missing and later ones are applied", () => {
    const cliOutput = cliPrints(
      ["20260927120000", "20260927120000"],
      ["20260928095800", ""],
      ["20260930100000", "20260930100000"],
    );

    expect(compareMigrations({ files: [PROFILES, GRANTS, SURVEY], cliOutput })).toEqual({
      kind: "missing",
      files: [GRANTS],
    });
  });

  it("names every file when production has no migrations at all", () => {
    expect(compareMigrations({ files: [PROFILES, GRANTS], cliOutput: cliPrints() })).toEqual({
      kind: "missing",
      files: [PROFILES, GRANTS],
    });
  });

  it("reports the missing file when production also has an extra migration", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"], ["20260928095800", ""], ["", "20261231000000"]);

    expect(compareMigrations({ files: [PROFILES, GRANTS], cliOutput })).toEqual({ kind: "missing", files: [GRANTS] });
  });

  it("blocks a released file that the CLI does not list at all, because the working tree lacks it", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"]);

    expect(compareMigrations({ files: [PROFILES, GRANTS], cliOutput })).toEqual({ kind: "missing", files: [GRANTS] });
  });
});

describe("compareMigrations: the release may continue", () => {
  it("allows a release whose migrations are all in production", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"], ["20260928095800", "20260928095800"]);

    expect(compareMigrations({ files: [PROFILES, GRANTS], cliOutput })).toEqual({ kind: "ok", productionOnly: [] });
  });

  it("allows and names a migration that only production has", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"], ["", "20260928095800"]);

    expect(compareMigrations({ files: [PROFILES], cliOutput })).toEqual({
      kind: "ok",
      productionOnly: ["20260928095800"],
    });
  });

  it("ignores a working-tree migration that is not part of the release", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"], ["20260928095800", ""]);

    expect(compareMigrations({ files: [PROFILES], cliOutput })).toEqual({ kind: "ok", productionOnly: [] });
  });

  it("ignores files that are not SQL", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"]);

    expect(compareMigrations({ files: [".gitkeep", PROFILES], cliOutput })).toEqual({ kind: "ok", productionOnly: [] });
  });
});

describe("compareMigrations: production's list cannot be read", () => {
  it.each([
    ["empty text", ""],
    ["text that is not JSON", "Cannot find project ref. Have you run supabase link?"],
    ["JSON null", "null"],
    ["JSON without a migrations list", '{"message":"ok"}'],
    ["a migrations value that is not a list", '{"migrations":{}}'],
    ["an entry that is null", '{"migrations":[null]}'],
    ["an entry without `remote`", '{"migrations":[{"local":"20260927120000"}]}'],
    ["an entry without `local`", '{"migrations":[{"remote":"20260927120000"}]}'],
    ["a version that is a number", '{"migrations":[{"local":20260927120000,"remote":20260927120000}]}'],
  ])("reports %s as unreadable", (_name, cliOutput) => {
    expect(compareMigrations({ files: [PROFILES], cliOutput })).toEqual({
      kind: "unreadable",
      reason: expect.stringMatching(/Supabase CLI/),
    });
  });
});

describe("compareMigrations: file names the CLI would skip", () => {
  it.each(["add_survey.sql", "20260930100000.sql", "20260930100000-add-survey.sql"])("rejects %s", (file) => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"]);

    expect(compareMigrations({ files: [PROFILES, file], cliOutput })).toEqual({ kind: "invalid_files", files: [file] });
  });

  it("rejects the name even when production cannot be read, so the override cannot let it through", () => {
    expect(compareMigrations({ files: ["add_survey.sql"], cliOutput: "" })).toEqual({
      kind: "invalid_files",
      files: ["add_survey.sql"],
    });
  });
});

describe("two files with the same version", () => {
  const REUSED = "20260927120000_other.sql";

  it("are rejected although production has that version", () => {
    const cliOutput = cliPrints(["20260927120000", "20260927120000"], ["20260928095800", "20260928095800"]);
    const expected = { kind: "duplicate_versions", files: [PROFILES, REUSED] };

    expect(compareMigrations({ files: [PROFILES, REUSED, GRANTS], cliOutput })).toEqual(expected);
    expect(
      compareWithRecord({
        files: [PROFILES, REUSED, GRANTS],
        record: formatRecord(["20260927120000", "20260928095800"]),
      }),
    ).toEqual(expected);
  });

  it("are rejected even when production cannot be read, so the override cannot let them through", () => {
    expect(compareMigrations({ files: [PROFILES, REUSED], cliOutput: "" })).toEqual({
      kind: "duplicate_versions",
      files: [PROFILES, REUSED],
    });
  });
});

describe("compareWithRecord", () => {
  const recordOf = (...versions) => JSON.stringify({ versions });

  it("allows a release whose migrations are all in the record", () => {
    const record = recordOf("20260927120000", "20260928095800");

    expect(compareWithRecord({ files: [PROFILES, GRANTS], record })).toEqual({ kind: "ok", productionOnly: [] });
  });

  it("names a migration the record lacks, also in the middle", () => {
    const record = recordOf("20260927120000", "20260930100000");

    expect(compareWithRecord({ files: [PROFILES, GRANTS, SURVEY], record })).toEqual({
      kind: "missing",
      files: [GRANTS],
    });
  });

  it("names every file when the record is empty", () => {
    expect(compareWithRecord({ files: [PROFILES, GRANTS], record: recordOf() })).toEqual({
      kind: "missing",
      files: [PROFILES, GRANTS],
    });
  });

  it("allows and names a version that only the record has", () => {
    const record = recordOf("20260927120000", "20260928095800");

    expect(compareWithRecord({ files: [PROFILES], record })).toEqual({
      kind: "ok",
      productionOnly: ["20260928095800"],
    });
  });

  it.each([
    ["empty text", ""],
    ["a merge conflict", '<<<<<<< HEAD\n{"versions":[]}'],
    ["JSON null", "null"],
    ["JSON without a versions list", "{}"],
    ["a versions value that is not a list", '{"versions":"20260927120000"}'],
    ["a version that is a number", '{"versions":[20260927120000]}'],
    ["a file name instead of a version", recordOf(PROFILES)],
    ["versions out of order", recordOf("20260928095800", "20260927120000")],
    ["a version listed twice", recordOf("20260927120000", "20260927120000")],
  ])("reports %s as unreadable", (_name, record) => {
    expect(compareWithRecord({ files: [PROFILES], record })).toEqual({
      kind: "unreadable",
      reason: expect.stringMatching(/^the record /),
    });
  });

  it("rejects a file name the CLI would skip, even when the record is unreadable", () => {
    expect(compareWithRecord({ files: ["add_survey.sql"], record: "" })).toEqual({
      kind: "invalid_files",
      files: ["add_survey.sql"],
    });
  });

  it("accepts what formatRecord writes, whatever the order it was given", () => {
    const record = formatRecord(["20260930100000", "20260927120000"]);

    expect(JSON.parse(record)).toEqual({ versions: ["20260927120000", "20260930100000"] });
    expect(compareWithRecord({ files: [PROFILES, SURVEY], record })).toEqual({ kind: "ok", productionOnly: [] });
  });
});
