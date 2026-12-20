import { AuthUnknownError, type AuthError } from "@supabase/supabase-js";
import type { APIRoute } from "astro";
import { RESET_NOT_SENT } from "@/lib/copy";
import { emailError, failedForAnyAddress } from "@/lib/services/password-reset";
import { createResetRequestClient } from "@/lib/supabase";

// Supabase answers sooner for an address without an account, so every answer is given at this moment.
const ANSWER_AFTER_MS = 2000;

export const POST: APIRoute = async (context) => {
  const back = (message: string) => context.redirect(`/auth/forgot-password?error=${encodeURIComponent(message)}`);

  const form = await context.request.formData();
  const value = form.get("email");
  const email = typeof value === "string" ? value.trim() : "";
  const invalid = emailError(email);
  if (invalid) return back(invalid);

  const supabase = createResetRequestClient();
  if (!supabase) return back("Supabase is not configured");

  const outcome: { error: AuthError | null } = { error: null };
  const request = supabase.auth
    .resetPasswordForEmail(email, {
      // Supabase accepts any path on the host of its Site URL, so this needs no entry in Redirect URLs.
      redirectTo: new URL("/auth/reset-link", context.url.origin).href,
    })
    .then(
      ({ error }) => error,
      (error: unknown) => new AuthUnknownError("the reset request threw", error),
    )
    .then((error) => {
      if (!error) return;
      outcome.error = error;
      // The person is not told about most failures, so this is the only sign of them. Never log the address.
      // eslint-disable-next-line no-console -- deliberate: see above
      console.error(`[password-reset] request failed: status ${error.status ?? "none"}, code ${error.code ?? "none"}`);
    });
  // The email may take longer than the answer. Without this, the Worker stops the request once it has answered.
  context.locals.cfContext.waitUntil(request);

  await new Promise((resolve) => setTimeout(resolve, ANSWER_AFTER_MS));
  return outcome.error && failedForAnyAddress(outcome.error)
    ? back(RESET_NOT_SENT)
    : context.redirect("/auth/reset-sent");
};
