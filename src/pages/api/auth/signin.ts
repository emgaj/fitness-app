import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { APIRoute } from "astro";
import { SIGN_IN_UNAVAILABLE } from "@/lib/copy";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const email = form.get("email") as string;
  const password = form.get("password") as string;

  const supabase = context.locals.supabase;
  if (!supabase) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent("Supabase is not configured")}`);
  }
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    // A timeout, a network failure or a 5xx: the client's own text means nothing to the person.
    const message = isAuthRetryableFetchError(error) ? SIGN_IN_UNAVAILABLE : error.message;
    return context.redirect(`/auth/signin?error=${encodeURIComponent(message)}`);
  }

  return context.redirect("/dashboard");
};
