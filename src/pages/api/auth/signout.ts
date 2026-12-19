import type { APIRoute } from "astro";
import { AUTH_TIMEOUT_MS, withTimeout } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const supabase = context.locals.supabase;
  if (supabase) {
    // The request itself is limited too, and the client clears the cookie once it has failed. This limit ends a little
    // later so that it never cuts that off; it is for an expired session, whose refresh the client keeps retrying.
    await withTimeout<unknown>(supabase.auth.signOut(), AUTH_TIMEOUT_MS + 500, () => undefined);
  }
  return context.redirect("/");
};
