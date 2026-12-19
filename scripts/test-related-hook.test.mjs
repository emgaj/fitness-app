import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// These tests start the real hook in a temporary project. Only Vitest is replaced, by a stand-in
// that records its arguments and then does what the test asks for.

vi.setConfig({ testTimeout: 30_000 });

const HOOK = path.join(import.meta.dirname, "test-related-hook.mjs");

const FAILURE = `
 RUN  v5.1.2 /project

 ❯ src/a.test.ts (2 tests | 1 failed) 3ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/a.test.ts > keeps the rule
AssertionError: expected 1 to be 2
`;

let project;

const inProject = (file) => path.join(project, file);

function addFile(file, text = "") {
  mkdirSync(path.dirname(inProject(file)), { recursive: true });
  writeFileSync(inProject(file), text);
}

// `then` is JavaScript that runs after the stand-in recorded its arguments.
function vitestDoes(then) {
  addFile(
    "node_modules/vitest/vitest.mjs",
    `import { writeFileSync } from "node:fs";
writeFileSync(${JSON.stringify(inProject("arguments.json"))}, JSON.stringify(process.argv.slice(2)));
${then}
`,
  );
}

const vitestPrints = (output, status) => {
  vitestDoes(`process.stdout.write(${JSON.stringify(output)}); process.exitCode = ${status};`);
};

// The files given to Vitest, or null when it was not started.
function testedFiles() {
  if (!existsSync(inProject("arguments.json"))) return null;
  const [command, ...rest] = JSON.parse(readFileSync(inProject("arguments.json"), "utf8"));
  expect(command).toBe("related");
  expect(rest).toContain("--run");
  return rest.filter((argument) => !argument.startsWith("--"));
}

function runHook(input, env = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [inProject("scripts/test-related-hook.mjs")], {
    cwd: tmpdir(),
    encoding: "utf8",
    env: { ...process.env, ...env },
    input,
  });
  return { status, stdout, stderr };
}

const edit = (filePath, env) => runHook(JSON.stringify({ tool_input: { file_path: filePath } }), env);

beforeEach(() => {
  project = mkdtempSync(path.join(tmpdir(), "test-related-hook-"));
  mkdirSync(inProject("scripts"));
  cpSync(HOOK, inProject("scripts/test-related-hook.mjs"));
  vitestPrints(FAILURE, 1);
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

describe("test-related-hook: results", () => {
  beforeEach(() => {
    addFile("src/a.ts");
  });

  it("shows Claude a failing test, and says it can be normal in the middle of a change", () => {
    const { status, stderr } = edit(inProject("src/a.ts"));

    expect(status).toBe(2);
    expect(stderr).toContain("Tests related to src/a.ts fail");
    expect(stderr).toContain("can be normal");
    expect(stderr).toContain("keeps the rule");
    expect(stderr).not.toContain("RUN");
  });

  it("shortens a long report", () => {
    vitestPrints(`${FAILURE}${"x".repeat(50_000)}`, 1);

    const { status, stderr } = edit(inProject("src/a.ts"));

    expect(status).toBe(2);
    expect(stderr).toContain("keeps the rule");
    expect(stderr.length).toBeLessThan(4000);
  });

  it.each([
    ["the tests pass", " RUN  v5.1.2 /project\n\n Tests  2 passed (2)\n"],
    ["no test is related", " RUN  v5.1.2 /project\n\nNo affected test files found, exiting with code 0\n"],
  ])("is silent when %s", (_name, output) => {
    vitestPrints(output, 0);

    expect(edit(inProject("src/a.ts"))).toEqual({ status: 0, stdout: "", stderr: "" });
    expect(testedFiles()).toEqual(["src/a.ts"]);
  });
});

describe("test-related-hook: which files are tested", () => {
  it.each(["src/pages/index.ts", "src/components/Form.tsx", "scripts/smoke.mjs"])("tests %s", (file) => {
    addFile(file);

    expect(edit(inProject(file)).status).toBe(2);
    expect(testedFiles()).toEqual([file]);
  });

  it("adds the neighbouring test, which may start the script as a process", () => {
    addFile("scripts/check.mjs");
    addFile("scripts/check.test.mjs");

    edit(inProject("scripts/check.mjs"));

    expect(testedFiles()).toEqual(["scripts/check.mjs", "scripts/check.test.mjs"]);
  });

  it.each([
    "README.md",
    "astro.config.mjs",
    "src/pages/index.astro",
    "src/styles/global.css",
    "src/db/database.types.ts",
    ".claude/worktrees/other/src/a.ts",
  ])("ignores %s without starting Vitest", (file) => {
    addFile(file);

    expect(edit(inProject(file))).toEqual({ status: 0, stdout: "", stderr: "" });
    expect(testedFiles()).toBeNull();
  });

  it("ignores a file outside the project and a file that no longer exists", () => {
    for (const file of [HOOK, inProject("src/deleted.ts")]) {
      expect(edit(file).status).toBe(0);
    }
    expect(testedFiles()).toBeNull();
  });
});

describe("test-related-hook: problems never look like a failing test", () => {
  it.each([
    ["not JSON", "oops", /not valid JSON/],
    ["JSON null", "null", /no file path/],
    ["without a file path", "{}", /no file path/],
  ])("reports input that is %s", (_name, input, message) => {
    const { status, stderr } = runHook(input);

    expect(status).toBe(1);
    expect(stderr).toMatch(message);
    expect(stderr.trim().split("\n")).toHaveLength(1);
  });

  it("reports that Vitest is missing", () => {
    addFile("src/a.ts");
    rmSync(inProject("node_modules"), { recursive: true });

    const { status, stderr } = edit(inProject("src/a.ts"));

    expect(status).toBe(1);
    expect(stderr).toContain("not installed");
  });

  it("reports that Vitest could not load its configuration", () => {
    addFile("src/a.ts");
    vitestPrints("failed to load config\n  at somewhere\n", 1);

    const { status, stderr } = edit(inProject("src/a.ts"));

    expect(status).toBe(1);
    expect(stderr.trim()).toBe("[test-related-hook] Vitest could not run: failed to load config");
  });

  it("stops at the time limit and takes the processes Vitest started with it", async () => {
    addFile("src/a.ts");
    const heartbeat = inProject("heartbeat");
    const worker = `setInterval(() => require("node:fs").appendFileSync(${JSON.stringify(heartbeat)}, "."), 50);
setTimeout(() => process.exit(), 20000);`;
    vitestDoes(`import { spawn } from "node:child_process";
spawn(process.execPath, ["-e", ${JSON.stringify(worker)}], { stdio: "ignore" });
setTimeout(() => {}, 20000);`);

    const { status, stderr } = edit(inProject("src/a.ts"), { TEST_RELATED_TIME_LIMIT_MS: "1500" });

    expect(status).toBe(1);
    expect(stderr).toContain("did not finish within 1.5 seconds");
    // Not by process id: in a container without an init process, such as the deploy build, a killed
    // process stays in the process list.
    await setTimeout(200);
    const beats = readFileSync(heartbeat, "utf8").length;
    expect(beats).toBeGreaterThan(0);
    await setTimeout(500);
    expect(readFileSync(heartbeat, "utf8")).toHaveLength(beats);
  });
});
