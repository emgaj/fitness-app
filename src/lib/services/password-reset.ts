import { isAuthApiError, isAuthRetryableFetchError, type AuthError } from "@supabase/supabase-js";
import { PASSWORD_TOO_LONG } from "@/lib/copy";

export const MIN_PASSWORD_LENGTH = 6;
// Supabase's limit. It counts bytes, so an accented letter counts as two.
const MAX_PASSWORD_BYTES = 72;
const RECOVERY_SESSION_SECONDS = 3600;

export interface PasswordErrors {
  password?: string;
  confirmPassword?: string;
}

// Used by the forms and by the endpoints, so the two cannot disagree.
export function emailError(email: string): string | undefined {
  if (!email.trim()) return "Email is required";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Enter a valid email address";
  return undefined;
}

export function newPasswordErrors(password: string, confirmPassword: string): PasswordErrors {
  const errors: PasswordErrors = {};
  if (!password) {
    errors.password = "Password is required";
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  } else if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    errors.password = PASSWORD_TOO_LONG;
  }
  if (!confirmPassword) {
    errors.confirmPassword = "Please confirm your password";
  } else if (password !== confirmPassword) {
    errors.confirmPassword = "Passwords do not match";
  }
  return errors;
}

// Whether the session comes from a reset link opened in the last hour. Any other session must not be enough to set a
// new password, because an unlocked browser would then be enough to take over the account. The token's signature is not
// checked here: pass only a token that Supabase has just accepted, as the middleware's sign-in check does.
export function isRecoverySession(accessToken: string, now: Date): boolean {
  try {
    const payload = accessToken.split(".")[1].replaceAll("-", "+").replaceAll("_", "/");
    const { amr } = JSON.parse(atob(payload)) as { amr?: unknown };
    if (!Array.isArray(amr)) return false;
    const oldest = now.getTime() / 1000 - RECOVERY_SESSION_SECONDS;
    return (amr as { method?: unknown; timestamp?: unknown }[]).some(
      ({ method, timestamp }) => method === "otp" && typeof timestamp === "number" && timestamp >= oldest,
    );
  } catch {
    return false;
  }
}

// For failures whose cause the person is not told, so Workers Logs are the only sign of it. Only the status and the code:
// never the address, the token or the error's message. No error at all means that Supabase's answer was incomplete.
export function logResetFailure(step: "request" | "link check" | "save", error: AuthError | null): void {
  // eslint-disable-next-line no-console -- deliberate: see above
  console.error(`[password-reset] ${step} failed: status ${error?.status ?? "none"}, code ${error?.code ?? "none"}`);
}

// Whether a reset request failed in a way that cannot depend on the address. Supabase sends an email, and so can fail to
// send one or take too long, only when the address has an account: those failures must look like a success.
export function failedForAnyAddress(error: AuthError): boolean {
  // 0 is a request that got no response. A 504 is left out: the server may have timed out while sending the email.
  if (isAuthRetryableFetchError(error)) return [0, 502, 503].includes(error.status);
  return isAuthApiError(error) && error.code === "over_request_rate_limit";
}
