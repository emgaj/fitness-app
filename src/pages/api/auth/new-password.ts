import { isAuthApiError, isAuthSessionMissingError } from "@supabase/supabase-js";
import type { APIRoute } from "astro";
import {
  PASSWORD_TOO_WEAK,
  PASSWORD_UNCHANGED,
  RESET_LINK_REJECTED,
  RESET_SAVE_UNCONFIRMED,
  RESET_SESSION_UNCHECKED,
} from "@/lib/copy";
import { isRecoverySession, logResetFailure, newPasswordErrors } from "@/lib/services/password-reset";

export const POST: APIRoute = async (context) => {
  const back = (message: string) => context.redirect(`/auth/new-password?error=${encodeURIComponent(message)}`);
  const startOver = () => context.redirect(`/auth/forgot-password?error=${encodeURIComponent(RESET_LINK_REJECTED)}`);

  const form = await context.request.formData();
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };

  const supabase = context.locals.supabase;
  if (!supabase) return back("Supabase is not configured");
  if (context.locals.authCheckFailed) return back(RESET_SESSION_UNCHECKED);
  if (!context.locals.user) return startOver();
  const { data: current } = await supabase.auth.getSession();
  if (!current.session || !isRecoverySession(current.session.access_token, new Date())) return startOver();

  const password = text("password");
  const errors = newPasswordErrors(password, text("confirmPassword"));
  const invalid = errors.password ?? errors.confirmPassword;
  if (invalid) return back(invalid);

  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return back(PASSWORD_UNCHANGED);
    if (error.code === "weak_password") return back(PASSWORD_TOO_WEAK);
    const sessionEnded =
      isAuthSessionMissingError(error) || (isAuthApiError(error) && (error.status === 401 || error.status === 403));
    if (sessionEnded) return startOver();
    logResetFailure("save", error);
    return back(RESET_SAVE_UNCONFIRMED);
  }
  // The types promise a user, but an empty answer from Supabase also arrives without an error.
  const saved = data.user as { id?: string } | null;
  if (saved?.id) return context.redirect("/auth/password-changed");
  logResetFailure("save", null);
  return back(RESET_SAVE_UNCONFIRMED);
};
