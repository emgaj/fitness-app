import type { APIRoute } from "astro";
import {
  DAY_PATH_OFFER_CHANGED,
  DAY_PATH_UNCONFIRMED,
  WORKOUT_AUTH_CHECK_FAILED,
  WORKOUT_NOT_PROCESSED,
  WORKOUT_SIGNED_OUT,
} from "@/lib/copy";
import { changeDayPath, parseDayPathChange } from "@/lib/services/day-path";

export const POST: APIRoute = async (context) => {
  const supabase = context.locals.supabase;
  if (!supabase) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent("Supabase is not configured")}`);
  }

  const user = context.locals.user;
  if (!user) {
    const message = context.locals.authCheckFailed ? WORKOUT_AUTH_CHECK_FAILED : WORKOUT_SIGNED_OUT;
    return context.redirect(`/auth/signin?error=${encodeURIComponent(message)}`);
  }

  const failed = (message: string) => context.redirect(`/dashboard?error=${encodeURIComponent(message)}`);

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return failed(WORKOUT_NOT_PROCESSED);
  }

  const change = parseDayPathChange(form);
  if (!change) {
    return failed(WORKOUT_NOT_PROCESSED);
  }

  const result = await changeDayPath(supabase, user.id, change, new Date());
  switch (result.kind) {
    case "done":
      return context.redirect("/dashboard");
    case "read_failed":
      return failed(WORKOUT_NOT_PROCESSED);
    case "offer_changed":
      return failed(DAY_PATH_OFFER_CHANGED);
    case "unconfirmed":
      // The person sees only the approved message, so this line is the only record of the cause. Never log the
      // error's message or details: they can contain the session.
      // eslint-disable-next-line no-console -- deliberate: it surfaces in Workers Logs
      console.error(
        `[day-path] ${change.action} not confirmed: status ${result.status}, code "${result.code ?? "none"}"`,
      );
      return failed(DAY_PATH_UNCONFIRMED);
  }
};
