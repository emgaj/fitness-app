import { AuthRetryableFetchError, type AuthResponse } from "@supabase/supabase-js";
import type { APIRoute } from "astro";
import { RESET_LINK_REJECTED, RESET_LINK_UNCHECKED } from "@/lib/copy";
import { isRecoverySession, logResetFailure } from "@/lib/services/password-reset";
import { AUTH_TIMEOUT_MS, createResetRequestClient, withTimeout } from "@/lib/supabase";

const unchecked = (): AuthResponse => ({
  data: { user: null, session: null },
  error: new AuthRetryableFetchError("the link check timed out", 0),
});

// Takes either what Supabase's default email link leads to, a finished session (`access_token` and `refresh_token`), or
// an unused `token_hash` from a custom email template.
export const POST: APIRoute = async (context) => {
  const rejected = () => context.redirect(`/auth/forgot-password?error=${encodeURIComponent(RESET_LINK_REJECTED)}`);

  const form = await context.request.formData();
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  const tokenHash = text("token_hash");
  const session = { access_token: text("access_token"), refresh_token: text("refresh_token") };

  // Only a session from a reset link, so that this cannot be used to sign a browser in with any other session. This reads
  // a token that nobody has checked yet; `storeSession` below has Supabase check it.
  const hasSession = session.refresh_token !== "" && isRecoverySession(session.access_token, new Date());
  if (!tokenHash && !hasSession) return rejected();

  // The session goes back behind the #, which browsers never send to a server, so it cannot end up in a log.
  const back = (message: string) =>
    context.redirect(
      tokenHash
        ? `/auth/reset-link?${new URLSearchParams({ token_hash: tokenHash, error: message }).toString()}`
        : `/auth/reset-link?error=${encodeURIComponent(message)}#${new URLSearchParams(session).toString()}`,
    );

  const supabase = context.locals.supabase;
  const checker = createResetRequestClient();
  if (!supabase || !checker) return back("Supabase is not configured");

  // setSession alone is not enough. It never checks an access token that says it has expired, and trades the refresh token
  // for whatever session that belongs to. And when Supabase answers that the session has ended, it removes the one that
  // the browser already has. So a client without cookies checks the token first.
  let timedOut = false;
  const storeSession = async (): Promise<AuthResponse> => {
    const { error } = await checker.auth.getUser(session.access_token);
    if (error) return { data: { user: null, session: null }, error };
    // The person has been told that the link could not be checked, so nothing may be stored any more.
    if (timedOut) return unchecked();
    return supabase.auth.setSession(session);
  };

  // The requests that read the user belong to the middleware's sign-in check, whose time limit has ended by now, so they
  // need this one.
  const { data, error } = await withTimeout<AuthResponse>(
    tokenHash ? supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash }) : storeSession(),
    AUTH_TIMEOUT_MS,
    () => {
      timedOut = true;
      return unchecked();
    },
  );
  // A 4xx is a refusal, also when the client itself finds the token malformed. A 429 says nothing about the link.
  const status = error?.status ?? 0;
  if (status >= 400 && status < 500 && status !== 429) {
    return rejected();
  }
  if (error || !data.session) {
    logResetFailure("link check", error);
    return back(RESET_LINK_UNCHECKED);
  }

  return context.redirect("/auth/new-password");
};
