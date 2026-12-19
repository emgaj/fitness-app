// Release guard: refuses a release that contains a migration production does not have yet.
// New code on an old schema is otherwise silent until pages and saves fail for everyone -
// the database tests in CI cannot see it, because they build a fresh database from the same commit.
//
// Runs automatically before both kinds of release:
//   .husky/pre-push   `--pre-push`, because a push to main deploys. Reads the PUSHED commits,
//                     not the working tree, which may differ.
//   npm's `predeploy` no argument, because a manual deploy ships what is on disk.
//
// Where production cannot be read, a tracked record of its migrations stands in for it:
//   `--write-record`  reads production and writes the record. Run it after `npm run db:push`.
//   `--recorded`      compares the files on disk with the record. No network, login or git.
// The record can be out of date, so it adds to the live check and does not replace it.
//
// It only ever reads production. Applying a migration (`npm run db:push`) is a human decision.
//
// Escape hatch for when production cannot be read (offline, logged out, Supabase down):
//   ALLOW_UNREADABLE_MIGRATIONS=1 git push
// It never lets a known-missing migration, a bad file name or a wrong project through, and it has
// no effect on the two record modes.

import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { compareMigrations, compareWithRecord, formatRecord, readProductionVersions } from "./migration-state.mjs";

// An identifier, not a credential: it is part of the public API URL.
const PRODUCTION_PROJECT_REF = "xijobatfcjptlbnhnhvq";
const PROJECT_REF_FILE = "supabase/.temp/project-ref";
const MIGRATIONS_DIR = "supabase/migrations";
const RECORD_FILE = "supabase/production-migrations.json";
const READ_TIMEOUT_MS = 60_000;

const prePush = process.argv.includes("--pre-push");
const writeRecord = process.argv.includes("--write-record");
const recorded = process.argv.includes("--recorded");
const allowUnreadable = !writeRecord && process.env.ALLOW_UNREADABLE_MIGRATIONS === "1";

function bail(message) {
  const outcome = writeRecord ? "RECORD NOT UPDATED" : "RELEASE BLOCKED";
  console.error(`\n[assert-migrations] ${outcome}\n${message}\n`);
  process.exit(1);
}

const list = (items) => items.map((item) => `  ${item}`).join("\n");

// Git passes one line per ref: `<local ref> <local sha> <remote ref> <remote sha>`. The local ref
// can be any expression the user typed, spaces included, so the fields are counted from the end.
function commitsPushedToMain(stdin) {
  return stdin
    .split("\n")
    .map((line) => line.trim().split(" ").slice(-3))
    .filter(([localSha, remoteRef]) => remoteRef === "refs/heads/main" && !/^0+$/.test(localSha))
    .map(([localSha]) => localSha);
}

// `-z` keeps unusual file names unquoted. A commit without the folder gives an empty list.
function filesInCommit(commit) {
  return execFileSync("git", ["ls-tree", "-z", "--name-only", "--full-tree", commit, `${MIGRATIONS_DIR}/`], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  })
    .split("\0")
    .filter(Boolean)
    .map((file) => file.slice(MIGRATIONS_DIR.length + 1));
}

function readReleasedFiles() {
  try {
    if (!prePush) return readdirSync(MIGRATIONS_DIR).sort();

    const commits = commitsPushedToMain(readFileSync(0, "utf8"));
    if (!commits.length) process.exit(0); // Not a release.
    return [...new Set(commits.flatMap(filesInCommit))].sort();
  } catch (error) {
    return bail(`Could not read the migration files being released.\n\n${error.message}`);
  }
}

// Returns the CLI's stdout, or why production could not be read.
function readProduction() {
  let linkedRef;
  try {
    linkedRef = readFileSync(PROJECT_REF_FILE, "utf8").trim();
  } catch (error) {
    return { reason: `this clone is not linked to a Supabase project (${error.message})` };
  }
  if (linkedRef !== PRODUCTION_PROJECT_REF) {
    bail(
      `This clone is linked to the wrong project: "${linkedRef}" instead of "${PRODUCTION_PROJECT_REF}".\n` +
        `Link it to production with:\n  npx supabase link --project-ref ${PRODUCTION_PROJECT_REF}`,
    );
  }

  // Either variable would make the CLI read a project other than the one verified above.
  const env = { ...process.env };
  delete env.SUPABASE_PROJECT_ID;
  delete env.SUPABASE_WORKDIR;

  const { error, status, signal, stdout, stderr } = spawnSync(
    "npx",
    ["supabase", "migration", "list", "--linked", "--output-format", "json"],
    // SIGKILL, because a process that ignores the default signal would extend the limit.
    { encoding: "utf8", env, stdio: ["ignore", "pipe", "pipe"], timeout: READ_TIMEOUT_MS, killSignal: "SIGKILL" },
  );
  const detail = stderr?.trim() ?? "";
  if (error?.code === "ETIMEDOUT") {
    return { reason: `the Supabase CLI did not answer within ${READ_TIMEOUT_MS / 1000} seconds`, detail };
  }
  if (error) return { reason: `the Supabase CLI could not be started (${error.message})`, detail };
  if (status !== 0) return { reason: `the Supabase CLI failed (${signal ?? `exit code ${status}`})`, detail };
  return { cliOutput: stdout, detail };
}

function stopUnreadable(reason, detail) {
  const because = `Could not read production's migrations: ${reason}.${detail ? `\n\n${detail}\n` : ""}`;

  if (allowUnreadable) {
    console.warn(`[assert-migrations] ${because}`);
    console.warn(
      "[assert-migrations] ALLOW_UNREADABLE_MIGRATIONS=1 - continuing. Production's migrations were NOT checked.",
    );
    process.exit(0);
  }
  bail(
    `${because}\n` +
      "Log in and link this clone, then try again:\n" +
      "  npx supabase login\n" +
      `  npx supabase link --project-ref ${PRODUCTION_PROJECT_REF}` +
      (writeRecord ? "" : "\nTo release without this check, set ALLOW_UNREADABLE_MIGRATIONS=1 for that one command."),
  );
}

function bailInvalidFiles(files) {
  bail(
    `The Supabase CLI would silently skip these migration files:\n${list(files)}\n` +
      "Rename them to YYYYMMDDHHmmss_short_description.sql.",
  );
}

function bailDuplicateVersions(files) {
  bail(
    "These migration files share a version number, so production cannot have applied all of them:\n" +
      `${list(files)}\nGive the new one a later version.`,
  );
}

function reportOk(state, files, { source, summary }) {
  if (state.productionOnly.length) {
    console.warn(
      `[assert-migrations] ${source} has migrations that this release does not contain. The release continues:\n` +
        list(state.productionOnly),
    );
  }
  const checked = files.filter((file) => file.endsWith(".sql")).length;
  console.log(`[assert-migrations] OK - ${checked} migration(s) checked, ${summary}.`);
}

function updateRecord() {
  const production = readProduction();
  if (production.reason) stopUnreadable(production.reason, production.detail);

  const read = readProductionVersions(production.cliOutput);
  if ("reason" in read) stopUnreadable(read.reason, production.detail);

  // Never save a record that the offline check would refuse.
  const record = formatRecord(read.versions);
  const readBack = compareWithRecord({ files: [], record });
  if (readBack.kind === "unreadable") bail(`Production's migrations cannot be recorded: ${readBack.reason}.`);

  writeFileSync(RECORD_FILE, record);
  console.log(`[assert-migrations] Recorded ${read.versions.size} migration(s) in ${RECORD_FILE}.`);
}

function checkAgainstRecord(files) {
  let record;
  try {
    record = readFileSync(RECORD_FILE, "utf8");
  } catch (error) {
    bail(`Could not read ${RECORD_FILE}: ${error.message}\nCreate it with:\n  npm run migration-record`);
  }

  const state = compareWithRecord({ files, record });
  switch (state.kind) {
    case "ok":
      reportOk(state, files, { source: "The record of production", summary: "all in the record of production" });
      break;
    case "invalid_files":
      bailInvalidFiles(state.files);
      break;
    case "duplicate_versions":
      bailDuplicateVersions(state.files);
      break;
    case "missing":
      bail(
        `The record of production (${RECORD_FILE}) does not have these migrations:\n${list(state.files)}\n` +
          "If production does not have them yet, apply them first:\n" +
          "  npm run db:push\n" +
          "This changes the production database: a human must approve that step.\n" +
          "Once production has them, update the record and commit it:\n" +
          "  npm run migration-record",
      );
      break;
    case "unreadable":
      bail(`Could not use ${RECORD_FILE}: ${state.reason}.\nWrite it again with:\n  npm run migration-record`);
      break;
    default:
      bail(`Unexpected check result: ${state.kind}`);
  }
}

if (writeRecord) {
  updateRecord();
  process.exit(0);
}

const files = readReleasedFiles();

if (recorded) {
  checkAgainstRecord(files);
  process.exit(0);
}

// File names need no production, so they are judged before anything that can be overridden.
const namesOnly = compareMigrations({ files, cliOutput: "" });
if (namesOnly.kind === "invalid_files") bailInvalidFiles(namesOnly.files);
if (namesOnly.kind === "duplicate_versions") bailDuplicateVersions(namesOnly.files);

const production = readProduction();
if (production.reason) stopUnreadable(production.reason, production.detail);

const state = compareMigrations({ files, cliOutput: production.cliOutput });

switch (state.kind) {
  case "ok":
    reportOk(state, files, { source: "Production", summary: "all applied in production" });
    break;
  case "missing":
    bail(
      `Production does not have these migrations:\n${list(state.files)}\n` +
        "Apply them first:\n" +
        "  npm run db:push\n" +
        "This changes the production database: a human must approve that step.\n" +
        "Then update the record, commit it and release again:\n" +
        "  npm run migration-record",
    );
    break;
  case "unreadable":
    stopUnreadable(state.reason, production.detail);
    break;
  default:
    bail(`Unexpected check result: ${state.kind}`);
}
