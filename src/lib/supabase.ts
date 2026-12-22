import { createServerClient, parseCookieHeader } from "@supabase/ssr";
import type { AstroCookies } from "astro";
import { SUPABASE_URL, SUPABASE_KEY } from "astro:env/server";
import { createClient as createPlainClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";

// How long a page waits for Supabase Auth: the same as for the database below.
export const AUTH_TIMEOUT_MS = 5000;

export async function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      resolve(onTimeout());
    }, ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// The auth client has no timeout setting, so its requests are limited here. A sign-up is not: it sends an email, so
// it can be slow and still succeed. Neither is a reset request, which has its own client below.
function limitAuthRequests(authCheckSignal?: AbortSignal): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!url.pathname.startsWith("/auth/v1/") || url.pathname === "/auth/v1/signup") return fetch(input, init);

    // The same path with PUT changes the password, which is not part of the check.
    const readsUser = url.pathname === "/auth/v1/user" && (init?.method ?? "GET") === "GET";
    const isAuthCheck = readsUser || url.searchParams.get("grant_type") === "refresh_token";
    if (isAuthCheck && authCheckSignal) {
      // The client repeats a failed refresh for up to 30 s, even after the caller has given up. Nothing may be sent
      // then: a token renewed after the response can no longer reach the browser.
      authCheckSignal.throwIfAborted();
      return fetch(input, { ...init, signal: authCheckSignal });
    }

    const controller = new AbortController();
    // Not cleared when the response starts, so that it also covers a body that stalls.
    setTimeout(() => {
      controller.abort();
    }, AUTH_TIMEOUT_MS);
    return fetch(input, { ...init, signal: controller.signal });
  };
}

function readConfig(): { url: string; key: string } | null {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    const missing = [!SUPABASE_URL && "SUPABASE_URL", !SUPABASE_KEY && "SUPABASE_KEY"].filter(Boolean).join(", ");
    // Fail loud: without this the app silently degrades every request to an anonymous
    // session. In production this line is the only signal, and it surfaces in Workers Logs.
    // eslint-disable-next-line no-console -- deliberate: this is the production alarm
    console.error(
      `[supabase] NOT CONFIGURED - missing ${missing}. Auth is disabled and every request ` +
        `falls back to an anonymous session. Fix: 'npx wrangler secret put <NAME>' for the deployed ` +
        `Worker, or set both names in .env (Node tooling) AND .dev.vars (local workerd).`,
    );
    return null;
  }
  return { url: SUPABASE_URL, key: SUPABASE_KEY };
}

// `authCheckSignal` ends the requests that check who is signed in: reading the user and refreshing the session.
export function createClient(
  requestHeaders: Headers,
  cookies: AstroCookies,
  authCheckSignal?: AbortSignal,
): SupabaseClient<Database> | null {
  const config = readConfig();
  if (!config) return null;
  return createServerClient<Database>(config.url, config.key, {
    // The page waits for these requests. By default a failed read is retried for about 7 s and one that gets no
    // response has no limit; report the failure promptly instead, and let the person refresh. The timeout ends
    // once the response starts, so it does not cover a body that stalls.
    db: { retry: false, timeout: 5000 },
    global: { fetch: limitAuthRequests(authCheckSignal) },
    cookies: {
      getAll() {
        return parseCookieHeader(requestHeaders.get("Cookie") ?? "");
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookies.set(name, value, options);
        });
      },
    },
  });
}

// For asking Supabase to send a reset email, and for checking the session that a reset link brings. This client never
// touches cookies. The one above would set a cookie and remove it again when Supabase reports an error, and some errors
// happen only for an address that has an account. It would also remove the browser's session when a link is refused.
export function createResetRequestClient(): SupabaseClient<Database> | null {
  const config = readConfig();
  if (!config) return null;
  return createPlainClient<Database>(config.url, config.key, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
