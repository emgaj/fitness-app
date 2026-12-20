import { isAuthApiError } from "@supabase/supabase-js";
import type { APIRoute } from "astro";
import { RESET_LINK_REJECTED, RESET_LINK_UNCHECKED } from "@/lib/copy";

export const POST: APIRoute = async (context) => {
  const rejected = () => context.redirect(`/auth/forgot-password?error=${encodeURIComponent(RESET_LINK_REJECTED)}`);

  const form = await context.request.formData();
  const tokenHash = form.get("token_hash");
  if (typeof tokenHash !== "string" || !tokenHash) return rejected();

  const back = (message: string) =>
    context.redirect(`/auth/reset-link?${new URLSearchParams({ token_hash: tokenHash, error: message }).toString()}`);

  const supabase = context.locals.supabase;
  if (!supabase) return back("Supabase is not configured");

  const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
  if (error && isAuthApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429) {
    return rejected();
  }
  if (error || !data.session) return back(RESET_LINK_UNCHECKED);

  return context.redirect("/auth/new-password");
};
