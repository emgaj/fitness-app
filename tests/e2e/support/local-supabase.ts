import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

function hostOf(url: string | undefined): string | null {
  return url && URL.canParse(url) ? new URL(url).hostname : null;
}

// The walks create accounts, so they must never reach a hosted project. The running app reads `.dev.vars`. `.env` and the
// shell are checked too, in case that file is not used. Errors name the file and the host, never a key.
export function requireLocalSupabase(): void {
  const sources = [".env", ".dev.vars"].map((file) => {
    const filePath = path.join(ROOT, file);
    return {
      name: file,
      url: existsSync(filePath) ? parseEnv(readFileSync(filePath, "utf8")).SUPABASE_URL : undefined,
    };
  });
  // A variable set in the shell can take the place of the one in the files.
  if (process.env.SUPABASE_URL) sources.push({ name: "the environment", url: process.env.SUPABASE_URL });

  for (const { name, url } of sources) {
    const host = hostOf(url);
    if (host === null || !LOCAL_HOSTS.includes(host)) {
      throw new Error(
        `The browser tests create accounts, so they run only against local Supabase. ` +
          `SUPABASE_URL in ${name} ${host === null ? "is missing or is not a URL" : `points to ${host}`}. See README.md.`,
      );
    }
  }
}
