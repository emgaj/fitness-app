import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// These tests start the real script in a temporary git repository. Only `npx` is replaced, by a
// stand-in that prints fixed output and records its arguments, so nothing reaches Supabase.

// Every test starts several processes, which can be slow on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const SCRIPTS = import.meta.dirname;
const SCRIPT = path.join(SCRIPTS, "assert-migrations.mjs");
const PRE_PUSH_HOOK = path.join(SCRIPTS, "../.husky/pre-push");

const PROFILES = "20260927120000_create_profiles_with_rls.sql";
const SURVEY = "20260930100000_add_survey_answers_to_profiles.sql";
const PRODUCTION_REF = "xijobatfcjptlbnhnhvq";
const NO_COMMIT = "0".repeat(40);
const MIGRATION_LIST = ["supabase", "migration", "list", "--linked", "--output-format", "json"];
const OVERRIDE = { ALLOW_UNREADABLE_MIGRATIONS: "1" };

const productionHas = (...versions) =>
  JSON.stringify({ migrations: versions.map((version) => ({ local: "", remote: version, time: "" })) });
const IN_SYNC = productionHas("20260927120000", "20260930100000");
const LACKS_SURVEY = productionHas("20260927120000");

let root; // holds the stand-ins and the repository every test copies
let withProfiles; // commit that contains only PROFILES
let withSurvey; // its child, which adds SURVEY
let repo; // this test's own copy

// Git hooks export GIT_DIR and friends. Inherited, they would point these tests at the real repository.
const cleanEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^(GIT_|SUPABASE_|ALLOW_UNREADABLE_MIGRATIONS$)/.test(name)),
);

function environment(extra = {}) {
  return {
    ...cleanEnv,
    PATH: `${path.join(root, "bin")}${path.delimiter}${cleanEnv.PATH}`,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    STAND_IN_DIR: path.join(repo, ".stand-in"),
    ...extra,
  };
}

function git(...args) {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8", env: environment() });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.error ?? result.stderr}`);
  return result.stdout.trim();
}

const inRepo = (file) => path.join(repo, file);
const addMigration = (file) => {
  writeFileSync(inRepo(`supabase/migrations/${file}`), "select 1;\n");
};

function commit(message) {
  git("add", "supabase/migrations");
  git("commit", "--quiet", "-m", message);
  return git("rev-parse", "HEAD");
}

function cliAnswers({ stdout = "", stderr = "", status = 0 }) {
  writeFileSync(inRepo(".stand-in/stdout"), stdout);
  writeFileSync(inRepo(".stand-in/stderr"), stderr);
  writeFileSync(inRepo(".stand-in/status"), `${status}\n`);
}

// Every argument the script gave `npx`, across all calls. Empty means Supabase was not contacted.
function cliArguments() {
  const file = inRepo(".stand-in/arguments");
  return existsSync(file) ? readFileSync(file, "utf8").trimEnd().split("\n") : [];
}

function run(args, { input = "", env } = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: repo,
    encoding: "utf8",
    env: environment(env),
    input,
  });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

const pushLine = (commitSha, { from = "refs/heads/main", to = "refs/heads/main" } = {}) =>
  `${from} ${commitSha} ${to} ${NO_COMMIT}\n`;
const prePush = (input, env) => run(["--pre-push"], { input, env });

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "assert-migrations-"));

  mkdirSync(path.join(root, "bin"));
  writeFileSync(
    path.join(root, "bin/npx"),
    `#!/bin/sh
printf '%s\\n' "$@" >> "$STAND_IN_DIR/arguments"
printf '%s' "$SUPABASE_PROJECT_ID$SUPABASE_WORKDIR" > "$STAND_IN_DIR/redirect"
cat "$STAND_IN_DIR/stdout"
cat "$STAND_IN_DIR/stderr" >&2
exit "$(cat "$STAND_IN_DIR/status")"
`,
    { mode: 0o755 },
  );
  // The hook calls `node` by name, and a version manager's `node` can refuse to run in a temporary folder.
  writeFileSync(path.join(root, "bin/node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });

  repo = path.join(root, "base");
  for (const folder of ["supabase/migrations", "supabase/.temp", ".stand-in"]) {
    mkdirSync(inRepo(folder), { recursive: true });
  }
  writeFileSync(inRepo("supabase/.temp/project-ref"), PRODUCTION_REF);
  git("init", "--quiet", "--template=", "--initial-branch=main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "commit.gpgsign", "false");
  addMigration(PROFILES);
  withProfiles = commit("profiles");
  addMigration(SURVEY);
  withSurvey = commit("survey");
});

beforeEach(() => {
  repo = mkdtempSync(path.join(root, "repo-"));
  cpSync(path.join(root, "base"), repo, { recursive: true });
  cliAnswers({ stdout: LACKS_SURVEY });
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("assert-migrations --pre-push: which commit is checked", () => {
  it("blocks a commit with a migration production lacks, and says what to do", () => {
    const { status, output } = prePush(pushLine(withSurvey));

    expect(status).toBe(1);
    expect(output).toContain("[assert-migrations] RELEASE BLOCKED");
    expect(output).toContain(SURVEY);
    expect(output).not.toContain(PROFILES);
    expect(output).toContain("npm run db:push");
    expect(output).toMatch(/human must approve/);
    expect(output).toContain("npm run migration-record");
    expect(cliArguments()).toEqual(MIGRATION_LIST);
  });

  it("allows a commit whose migrations are all in production", () => {
    cliAnswers({ stdout: IN_SYNC });

    const { status, output } = prePush(pushLine(withSurvey));

    expect(status).toBe(0);
    expect(output).toContain("2 migration(s) checked");
    expect(cliArguments()).toEqual(MIGRATION_LIST);
  });

  it("blocks a committed migration that was deleted from the working tree", () => {
    rmSync(inRepo(`supabase/migrations/${SURVEY}`));

    const { status, output } = prePush(pushLine(withSurvey));

    expect(status).toBe(1);
    expect(output).toContain(SURVEY);
  });

  it("allows a migration that is only in the working tree", () => {
    const { status, output } = prePush(pushLine(withProfiles));

    expect(status).toBe(0);
    expect(output).toContain("1 migration(s) checked");
  });

  it("allows a commit without a migrations folder", () => {
    git("rm", "--quiet", "-r", "supabase/migrations");
    git("commit", "--quiet", "-m", "no migrations");

    const { status, output } = prePush(pushLine(git("rev-parse", "HEAD")));

    expect(status).toBe(0);
    expect(output).toContain("0 migration(s) checked");
  });

  it("blocks when the pushed commit cannot be read, also with the override", () => {
    const { status, output } = prePush(pushLine("1".repeat(40)), OVERRIDE);

    expect(status).toBe(1);
    expect(output).toContain("Could not read the migration files being released");
    expect(cliArguments()).toEqual([]);
  });
});

describe("assert-migrations --pre-push: which pushes count", () => {
  it.each([
    ["a push to another branch", () => pushLine(withSurvey, { to: "refs/heads/feature" })],
    ["a branch whose name only ends in main", () => pushLine(withSurvey, { to: "refs/heads/fix/main" })],
    ["the deletion of main", () => pushLine(NO_COMMIT, { from: "(delete)" })],
    ["nothing to push", () => ""],
  ])("ignores %s without contacting Supabase", (_name, input) => {
    const { status } = prePush(input());

    expect(status).toBe(0);
    expect(cliArguments()).toEqual([]);
  });

  it.each([
    [
      "main as the second of two refs",
      () => pushLine(withProfiles, { to: "refs/heads/feature" }) + pushLine(withSurvey),
    ],
    ["another branch pushed to main", () => pushLine(withSurvey, { from: "refs/heads/feature" })],
    ["a commit expression with spaces", () => pushLine(withSurvey, { from: "HEAD^{/add survey}" })],
    ["every commit pushed to main", () => pushLine(withProfiles) + pushLine(withSurvey)],
  ])("checks %s", (_name, input) => {
    const { status, output } = prePush(input());

    expect(status).toBe(1);
    expect(output).toContain(SURVEY);
  });
});

describe("assert-migrations: production cannot be read", () => {
  it.each([
    ["the CLI fails", { stdout: IN_SYNC, stderr: "Access token not provided", status: 1 }, /Access token not provided/],
    ["the CLI prints unreadable text", { stdout: "Migrations listed" }, /valid JSON/],
  ])("blocks when %s, unless overridden", (_name, answer, reason) => {
    cliAnswers(answer);

    const blocked = prePush(pushLine(withSurvey));
    expect(blocked.status).toBe(1);
    expect(blocked.output).toContain("RELEASE BLOCKED");
    expect(blocked.output).toMatch(reason);
    expect(blocked.output).toContain("npx supabase login");
    expect(blocked.output).toContain("npx supabase link");
    expect(blocked.output).toContain("ALLOW_UNREADABLE_MIGRATIONS");

    const overridden = prePush(pushLine(withSurvey), OVERRIDE);
    expect(overridden.status).toBe(0);
    expect(overridden.output).toMatch(/not checked/i);

    expect(cliArguments()).toEqual([...MIGRATION_LIST, ...MIGRATION_LIST]);
  });

  it("blocks when the CLI cannot be started, unless overridden", () => {
    const withoutNpx = { PATH: inRepo("supabase") };

    const blocked = run([], { env: withoutNpx });
    expect(blocked.status).toBe(1);
    expect(blocked.output).toContain("RELEASE BLOCKED");
    expect(blocked.output).toContain("could not be started");

    const overridden = run([], { env: { ...withoutNpx, ...OVERRIDE } });
    expect(overridden.status).toBe(0);
    expect(overridden.output).toMatch(/not checked/i);
  });

  it("treats a clone that is not linked the same way, without calling the CLI", () => {
    rmSync(inRepo("supabase/.temp/project-ref"));

    expect(prePush(pushLine(withSurvey)).status).toBe(1);
    const overridden = prePush(pushLine(withSurvey), OVERRIDE);
    expect(overridden.status).toBe(0);
    expect(overridden.output).toMatch(/not checked/i);
    expect(cliArguments()).toEqual([]);
  });
});

describe("assert-migrations: what cannot be bypassed", () => {
  it("still blocks a missing migration", () => {
    const { status, output } = prePush(pushLine(withSurvey), OVERRIDE);

    expect(status).toBe(1);
    expect(output).toContain(SURVEY);
  });

  it.each([[{}], [OVERRIDE]])("blocks a clone linked to the wrong project (environment %o)", (env) => {
    cliAnswers({ stdout: IN_SYNC });
    writeFileSync(inRepo("supabase/.temp/project-ref"), "abcdefghijklmnopqrst");

    const { status, output } = prePush(pushLine(withSurvey), env);

    expect(status).toBe(1);
    expect(output).toContain("wrong project");
    expect(cliArguments()).toEqual([]);
  });

  it("does not let the environment point the CLI at another project", () => {
    prePush(pushLine(withSurvey), { SUPABASE_PROJECT_ID: "abcdefghijklmnopqrst", SUPABASE_WORKDIR: "/elsewhere" });

    expect(cliArguments()).toEqual(MIGRATION_LIST);
    expect(readFileSync(inRepo(".stand-in/redirect"), "utf8")).toBe("");
  });

  it("still blocks a file name the CLI would skip, even when production cannot be read", () => {
    cliAnswers({ status: 1 });
    addMigration("add_survey.sql");

    const { status, output } = prePush(pushLine(commit("bad name")), OVERRIDE);

    expect(status).toBe(1);
    expect(output).toContain("add_survey.sql");
  });
});

describe("assert-migrations: two files with the same version", () => {
  it("blocks every check and names both files, also with the override", () => {
    const reused = "20260927120000_other.sql";
    addMigration(reused);
    const pushed = pushLine(commit("reused version"));
    writeRecordFile(recordOf("20260927120000", "20260930100000"));
    cliAnswers({ stdout: IN_SYNC });

    for (const { status, output } of [
      prePush(pushed, OVERRIDE),
      run([], { env: OVERRIDE }),
      run(["--recorded"], { env: OVERRIDE }),
    ]) {
      expect(status).toBe(1);
      expect(output).toContain("share a version number");
      expect(output).toContain(PROFILES);
      expect(output).toContain(reused);
      expect(output).not.toContain(SURVEY);
    }
    expect(cliArguments()).toEqual([]);
  });
});

describe("assert-migrations: production is ahead", () => {
  it("allows the release and names the extra migration", () => {
    cliAnswers({ stdout: productionHas("20260927120000", "20260930100000", "20261231000000") });

    const { status, output } = prePush(pushLine(withSurvey));

    expect(status).toBe(0);
    expect(output).toContain("20261231000000");
    expect(output).toContain("release continues");
  });
});

describe("assert-migrations without an argument", () => {
  it("blocks a missing migration that is on disk, committed or not", () => {
    git("rm", "--quiet", "--cached", `supabase/migrations/${SURVEY}`);

    const { status, output } = run([]);

    expect(status).toBe(1);
    expect(output).toContain(SURVEY);
    expect(cliArguments()).toEqual(MIGRATION_LIST);
  });

  it("blocks when the migrations folder cannot be read", () => {
    rmSync(inRepo("supabase/migrations"), { recursive: true });

    expect(run([]).status).toBe(1);
    expect(cliArguments()).toEqual([]);
  });
});

const RECORD = "supabase/production-migrations.json";
const writeRecordFile = (text) => {
  writeFileSync(inRepo(RECORD), text);
};
const recordOf = (...versions) => JSON.stringify({ versions });

describe("assert-migrations --write-record", () => {
  const writeRecord = (env) => run(["--write-record"], { env });

  it("writes every version production has, sorted, even when the release contains more or fewer", () => {
    cliAnswers({ stdout: productionHas("20261231000000", "20260927120000") });

    const { status, output } = writeRecord();

    expect(status).toBe(0);
    expect(output).toContain("Recorded 2 migration(s)");
    expect(JSON.parse(readFileSync(inRepo(RECORD), "utf8"))).toEqual({
      versions: ["20260927120000", "20261231000000"],
    });
    expect(cliArguments()).toEqual(MIGRATION_LIST);
  });

  it.each([
    ["the CLI fails", { stdout: IN_SYNC, stderr: "Access token not provided", status: 1 }],
    ["the CLI prints unreadable text", { stdout: "Migrations listed" }],
    ["a version is not all digits", { stdout: productionHas("20260927120000", "abc") }],
  ])("leaves the record unchanged when %s, also with the override", (_name, answer) => {
    const before = recordOf("20260927120000");
    writeRecordFile(before);
    cliAnswers(answer);

    for (const env of [{}, OVERRIDE]) {
      const { status, output } = writeRecord(env);

      expect(status).toBe(1);
      expect(output).toContain("RECORD NOT UPDATED");
      expect(output).not.toContain("ALLOW_UNREADABLE_MIGRATIONS");
      expect(readFileSync(inRepo(RECORD), "utf8")).toBe(before);
    }
  });

  it("does not record a project other than production", () => {
    cliAnswers({ stdout: IN_SYNC });
    writeFileSync(inRepo("supabase/.temp/project-ref"), "abcdefghijklmnopqrst");

    const { status, output } = writeRecord();

    expect(status).toBe(1);
    expect(output).toContain("wrong project");
    expect(existsSync(inRepo(RECORD))).toBe(false);
    expect(cliArguments()).toEqual([]);
  });
});

describe("assert-migrations --recorded", () => {
  // The deploy build has no linked project. An empty PATH proves that no CLI and no git is started.
  const checkRecord = (env) => {
    rmSync(inRepo("supabase/.temp"), { recursive: true, force: true });
    return run(["--recorded"], { env: { PATH: inRepo("supabase"), ...env } });
  };

  it("allows a release whose migrations are all in the record", () => {
    writeRecordFile(recordOf("20260927120000", "20260930100000"));

    const { status, output } = checkRecord();

    expect(status).toBe(0);
    expect(output).toContain("2 migration(s) checked");
    expect(cliArguments()).toEqual([]);
  });

  it.each([[{}], [OVERRIDE]])("blocks a migration the record lacks, and says what to do (environment %o)", (env) => {
    writeRecordFile(recordOf("20260927120000"));

    const { status, output } = checkRecord(env);

    expect(status).toBe(1);
    expect(output).toContain("RELEASE BLOCKED");
    expect(output).toContain(SURVEY);
    expect(output).not.toContain(PROFILES);
    expect(output).toContain("npm run db:push");
    expect(output).toMatch(/human must approve/);
    expect(output).toContain("npm run migration-record");
  });

  it.each([
    ["missing", undefined, /Could not read/],
    ["malformed", "{}", /no `versions` list/],
  ])("blocks when the record is %s, also with the override", (_name, text, reason) => {
    if (text !== undefined) writeRecordFile(text);

    for (const env of [{}, OVERRIDE]) {
      const { status, output } = checkRecord(env);

      expect(status).toBe(1);
      expect(output).toMatch(reason);
      expect(output).toContain("npm run migration-record");
    }
  });

  it("blocks a file name the CLI would skip", () => {
    writeRecordFile(recordOf("20260927120000", "20260930100000"));
    addMigration("add_survey.sql");

    const { status, output } = checkRecord();

    expect(status).toBe(1);
    expect(output).toContain("add_survey.sql");
  });

  it("allows the release and names a version that only the record has", () => {
    writeRecordFile(recordOf("20260927120000", "20260930100000", "20261231000000"));

    const { status, output } = checkRecord();

    expect(status).toBe(0);
    expect(output).toContain("20261231000000");
    expect(output).toContain("release continues");
  });
});

describe(".husky/pre-push", () => {
  it("stops a real push to main, and lets it through once production has the migration", () => {
    const remote = inRepo("remote.git");
    git("init", "--quiet", "--bare", "--template=", remote);
    symlinkSync(SCRIPTS, inRepo("scripts"));
    mkdirSync(inRepo(".git/hooks"), { recursive: true });
    // The same way Husky's own wrapper starts the file.
    writeFileSync(inRepo(".git/hooks/pre-push"), `#!/bin/sh\nexec sh -e "${PRE_PUSH_HOOK}" "$@"\n`, { mode: 0o755 });
    const push = () => spawnSync("git", ["push", remote, "main"], { cwd: repo, encoding: "utf8", env: environment() });

    const blocked = push();
    expect(blocked.status).not.toBe(0);
    expect(blocked.stderr).toContain(SURVEY);
    expect(git("ls-remote", remote)).toBe("");

    cliAnswers({ stdout: IN_SYNC });
    expect(push().status).toBe(0);
    expect(git("ls-remote", remote)).toContain(withSurvey);
  });
});
