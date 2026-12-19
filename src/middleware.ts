import {
  AuthRetryableFetchError,
  isAuthApiError,
  isAuthSessionMissingError,
  type AuthError,
  type UserResponse,
} from "@supabase/supabase-js";
import { defineMiddleware } from "astro:middleware";
import { AUTH_CHECK_FAILED } from "@/lib/copy";
import { AUTH_TIMEOUT_MS, createClient, withTimeout } from "@/lib/supabase";

// /survey joins /dashboard here so the authentication gate below covers it. /api/survey is
// deliberately absent: it runs its own authentication check (with locals.authCheckFailed) and
// returns its own redirect, and "/api/survey" does not start with "/survey" so the prefix match never reaches it.
const PROTECTED_ROUTES = ["/dashboard", "/survey"];

// Auth-cookie responses must never be stored by a CDN, a proxy or the browser: a cached
// Set-Cookie can be replayed to a different user. @supabase/ssr offers the correct headers
// via setAll's second argument, but this app's cookie adapter cannot consume it (see
// supabase/ssr#299). Applying no-store to every SSR response closes that gap and also covers
// the hand-built redirects in src/pages/api/auth/*, which bypass the cookie adapter entirely.
// Static assets never reach the Worker - they are served by the ASSETS binding - so this does
// not touch their immutable caching. Carve this out before adding any cacheable public page.
const NO_STORE = "private, no-cache, no-store, must-revalidate, max-age=0";

// Signed out means there is no session, or Supabase Auth rejected it (a 4xx). Anything else, including a rate
// limit (429), means we could not find out, so a protected page must not imply that the person was signed out.
function authCheckFailed(error: AuthError): boolean {
  if (isAuthSessionMissingError(error)) return false;
  const rejected = isAuthApiError(error) && error.status >= 400 && error.status < 500 && error.status !== 429;
  return !rejected;
}

export const onRequest = defineMiddleware(async (context, next) => {
  const authCheck = new AbortController();
  const supabase = createClient(context.request.headers, context.cookies, authCheck.signal);
  context.locals.supabase = supabase;

  let checkFailed = false;
  if (supabase) {
    const {
      data: { user },
      error,
    } = await withTimeout<UserResponse>(supabase.auth.getUser(), AUTH_TIMEOUT_MS, () => {
      // One limit for the whole check, because an expired session is refreshed first and the client retries that.
      // The session cookie stays as it is, so the person is signed in again once the service recovers.
      authCheck.abort();
      return { data: { user: null }, error: new AuthRetryableFetchError("the sign-in check timed out", 0) };
    });
    context.locals.user = user ?? null;
    checkFailed = error !== null && authCheckFailed(error);
    // When the refresh of an expired session is rate-limited, the client has already removed the session, so
    // waiting would not help: the person really is signed out.
    if (checkFailed && isAuthApiError(error)) {
      const { data } = await supabase.auth.getSession();
      checkFailed = data.session !== null;
    }
  } else {
    context.locals.user = null;
  }
  context.locals.authCheckFailed = checkFailed;

  if (PROTECTED_ROUTES.some((route) => context.url.pathname.startsWith(route))) {
    if (!context.locals.user) {
      const redirect = context.redirect(
        checkFailed ? `/auth/signin?error=${encodeURIComponent(AUTH_CHECK_FAILED)}` : "/auth/signin",
      );
      redirect.headers.set("Cache-Control", NO_STORE);
      return redirect;
    }
  }

  const response = await next();
  response.headers.set("Cache-Control", NO_STORE);
  return response;
});
