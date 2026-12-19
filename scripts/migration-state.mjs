// Decides whether a release may continue, given the migration files it contains and the versions
// production has, taken from the Supabase CLI or from the tracked record. Pure on purpose: no git,
// no CLI, no environment, so every case can be tested with fixed input
// (scripts/migration-state.test.mjs).
//
// Two traps in the CLI's output (`supabase migration list --output-format json`):
// - it exits 0 even when a migration is missing, so only the content can be trusted;
// - its `local` column describes the working tree, not the release, so it is never compared.

const MIGRATION_FILE = /^(\d+)_.+\.sql$/;

/**
 * @typedef {{ kind: "ok", productionOnly: string[] }
 *   | { kind: "missing", files: string[] }
 *   | { kind: "invalid_files", files: string[] }
 *   | { kind: "duplicate_versions", files: string[] }
 *   | { kind: "unreadable", reason: string }} MigrationState
 */

/**
 * @param {{ files: string[], cliOutput: string }} input `files` are file names from
 *   supabase/migrations/ in the release; `cliOutput` is the CLI's raw stdout.
 * @returns {MigrationState}
 */
export function compareMigrations({ files, cliOutput }) {
  return compare(files, readProductionVersions(cliOutput));
}

/**
 * @param {{ files: string[], record: string }} input `record` is the text of
 *   supabase/production-migrations.json.
 * @returns {MigrationState}
 */
export function compareWithRecord({ files, record }) {
  return compare(files, readRecord(record));
}

/** @param {Iterable<string>} versions */
export function formatRecord(versions) {
  return `${JSON.stringify({ versions: [...versions].sort() }, null, 2)}\n`;
}

function compare(files, production) {
  const sqlFiles = files.filter((file) => file.endsWith(".sql"));

  // Checked before production's answer: callers may override "unreadable", and that override
  // must not also let through a file the CLI would silently skip.
  const invalid = sqlFiles.filter((file) => !MIGRATION_FILE.test(file));
  if (invalid.length) return { kind: "invalid_files", files: invalid };

  // Production stores versions, not names, so a second file with the same version would look applied.
  const versionOf = (file) => MIGRATION_FILE.exec(file)[1];
  const shared = sqlFiles.filter((file) =>
    sqlFiles.some((other) => other !== file && versionOf(other) === versionOf(file)),
  );
  if (shared.length) return { kind: "duplicate_versions", files: shared };

  if ("reason" in production) return { kind: "unreadable", reason: production.reason };

  const missing = sqlFiles.filter((file) => !production.versions.has(versionOf(file)));
  if (missing.length) return { kind: "missing", files: missing };

  const released = new Set(sqlFiles.map(versionOf));
  return { kind: "ok", productionOnly: [...production.versions].filter((version) => !released.has(version)) };
}

/**
 * @param {string} cliOutput
 * @returns {{ versions: Set<string> } | { reason: string }}
 */
export function readProductionVersions(cliOutput) {
  let parsed;
  try {
    parsed = JSON.parse(cliOutput);
  } catch {
    return { reason: "the Supabase CLI did not print valid JSON" };
  }

  const entries = parsed?.migrations;
  if (!Array.isArray(entries)) return { reason: "the Supabase CLI output has no `migrations` list" };
  if (!entries.every((entry) => typeof entry?.local === "string" && typeof entry?.remote === "string")) {
    return { reason: "the Supabase CLI output has a migration without text `local` and `remote` values" };
  }

  // An empty `remote` means the migration exists only in the working tree.
  return { versions: new Set(entries.map((entry) => entry.remote).filter((version) => version !== "")) };
}

// Strict on purpose: the record is written by a command, so anything unusual was edited by hand.
function readRecord(record) {
  let versions;
  try {
    versions = JSON.parse(record)?.versions;
  } catch {
    return { reason: "the record is not valid JSON" };
  }

  if (!Array.isArray(versions)) return { reason: "the record has no `versions` list" };
  if (!versions.every((version) => typeof version === "string" && /^\d+$/.test(version))) {
    return { reason: "the record has a version that is not a string of digits" };
  }
  if (versions.some((version, index) => index > 0 && version <= versions[index - 1])) {
    return { reason: "the record is not sorted, or lists a version twice" };
  }
  return { versions: new Set(versions) };
}
