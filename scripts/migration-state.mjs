// Decides whether a release may continue, given the migration files it contains and what
// production reports. Pure on purpose: no git, no CLI, no environment, so every case can be
// tested with fixed input (scripts/migration-state.test.mjs).
//
// Two traps in the CLI's output (`supabase migration list --output-format json`):
// - it exits 0 even when a migration is missing, so only the content can be trusted;
// - its `local` column describes the working tree, not the release, so it is never compared.

const MIGRATION_FILE = /^(\d+)_.+\.sql$/;

/**
 * @typedef {{ kind: "ok", productionOnly: string[] }
 *   | { kind: "missing", files: string[] }
 *   | { kind: "invalid_files", files: string[] }
 *   | { kind: "unreadable", reason: string }} MigrationState
 */

/**
 * @param {{ files: string[], cliOutput: string }} input `files` are file names from
 *   supabase/migrations/ in the release; `cliOutput` is the CLI's raw stdout.
 * @returns {MigrationState}
 */
export function compareMigrations({ files, cliOutput }) {
  const sqlFiles = files.filter((file) => file.endsWith(".sql"));

  // Checked before production's answer: callers may override "unreadable", and that override
  // must not also let through a file the CLI would silently skip.
  const invalid = sqlFiles.filter((file) => !MIGRATION_FILE.test(file));
  if (invalid.length) return { kind: "invalid_files", files: invalid };

  const production = readProductionVersions(cliOutput);
  if ("reason" in production) return { kind: "unreadable", reason: production.reason };

  const versionOf = (file) => MIGRATION_FILE.exec(file)[1];
  const missing = sqlFiles.filter((file) => !production.versions.has(versionOf(file)));
  if (missing.length) return { kind: "missing", files: missing };

  const released = new Set(sqlFiles.map(versionOf));
  return { kind: "ok", productionOnly: [...production.versions].filter((version) => !released.has(version)) };
}

function readProductionVersions(cliOutput) {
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
