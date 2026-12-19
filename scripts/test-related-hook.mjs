// Claude Code hook (.claude/settings.json, PostToolUse): after Claude edits a file in src/ or
// scripts/, runs the tests that depend on it and shows failures to Claude.
//
// Fast feedback only, not a gate: it does not run for shell edits or in other editors, and it does
// not see tests that read a file from disk. `npm run release-build` is the gate.
//
// What the exit codes mean to Claude Code:
//   0  nothing to report
//   2  stderr is shown to Claude; the edit stays
//   1  the hook itself had a problem; Claude's work continues

import { spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { clearTimeout, setTimeout } from "node:timers";

const ROOT = realpathSync(path.join(import.meta.dirname, ".."));
const VITEST = path.join(ROOT, "node_modules/vitest/vitest.mjs");
const GENERATED = "src/db/database.types.ts";
// Shorter than the hook's own timeout in .claude/settings.json, so the tests are stopped here.
const TIME_LIMIT_MS = Number(process.env.TEST_RELATED_TIME_LIMIT_MS ?? 50_000);
const MAX_REPORT = 3000;

function problem(message) {
  console.error(`[test-related-hook] ${message}`);
  process.exit(1);
}

function editedFile() {
  let filePath;
  try {
    filePath = JSON.parse(readFileSync(0, "utf8"))?.tool_input?.file_path;
  } catch {
    return problem("The hook input is not valid JSON.");
  }
  if (typeof filePath !== "string" || !filePath) return problem("The hook input has no file path.");
  return path.resolve(ROOT, filePath);
}

// Returns the files whose tests should run, relative to the project. Empty means nothing to do.
function filesToTest(filePath) {
  if (!existsSync(filePath)) return [];
  const file = path.relative(ROOT, realpathSync(filePath)).split(path.sep).join("/");
  if (!/^(src|scripts)\/.+\.(ts|tsx|mjs)$/.test(file) || file === GENERATED) return [];

  // `vitest related` follows imports. A test that starts a script as a process does not import it,
  // so the neighbouring test file is added by name.
  const neighbour = file.replace(/\.(\w+)$/, ".test.$1");
  return existsSync(path.join(ROOT, neighbour)) ? [file, neighbour] : [file];
}

function runTests(files) {
  if (!existsSync(VITEST)) return problem("Vitest is not installed. Run `npm install`.");

  const env = { ...process.env, NO_COLOR: "1" };
  delete env.FORCE_COLOR;

  return new Promise((resolve) => {
    // A process group of its own, because Vitest starts workers that must stop with it.
    const child = spawn(process.execPath, [VITEST, "related", "--run", "--reporter=default", ...files], {
      cwd: ROOT,
      env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stop = () => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // Already gone.
      }
    };

    let output = "";
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8").on("data", (text) => (output += text));
    }
    const timer = setTimeout(() => {
      stop();
      problem(`The related tests did not finish within ${TIME_LIMIT_MS / 1000} seconds. Run \`npm test\`.`);
    }, TIME_LIMIT_MS);
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
      process.on(signal, () => {
        stop();
        process.exit(1);
      });
    }

    child.on("error", (error) => problem(`Vitest could not be started: ${error.message}`));
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, output });
    });
  });
}

// Starts at the list of failures, which Vitest prints after the overview.
function shorten(output) {
  const failures = output.search(/^.*\bFailed (Tests|Suites) \d+/m);
  const text = (failures === -1 ? output : output.slice(failures)).trim();
  return text.length > MAX_REPORT ? `${text.slice(0, MAX_REPORT)}\n… (shortened)` : text;
}

const files = filesToTest(editedFile());
if (!files.length) process.exit(0);

const { status, output } = await runTests(files);
if (status === 0) process.exit(0);

// Vitest prints RUN once its configuration is loaded. Without it, no test was run.
if (!/^\s*RUN\s/m.test(output)) problem(`Vitest could not run: ${output.trim().split("\n")[0]}`);

console.error(
  `Tests related to ${files[0]} fail. In the middle of a change across several files this can be normal: ` +
    "finish the change, then make sure they pass.\n" +
    `Run them again with: npx vitest related --run ${files.join(" ")}\n\n${shorten(output)}`,
);
process.exit(2);
