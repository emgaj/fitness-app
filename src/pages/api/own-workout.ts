import type { APIRoute } from "astro";
import {
  WORKOUT_AUTH_CHECK_FAILED,
  WORKOUT_NOT_PROCESSED,
  WORKOUT_OUTSIDE_WINDOW,
  WORKOUT_REMOVAL_UNCONFIRMED,
  WORKOUT_SAVE_UNCONFIRMED,
  WORKOUT_SIGNED_OUT,
} from "@/lib/copy";
import { changeOwnWorkout, parseOwnWorkoutChange } from "@/lib/services/own-workout";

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

  // `day` keeps the day the person chose in the week, so that trying again is for the same day. The dashboard checks it.
  // No #log-day here: it would scroll past the message at the top of the page.
  const failed = (message: string, day?: string) =>
    context.redirect(`/dashboard?error=${encodeURIComponent(message)}${day ? `&day=${encodeURIComponent(day)}` : ""}`);

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return failed(WORKOUT_NOT_PROCESSED);
  }

  const change = parseOwnWorkoutChange(form);
  if (!change) {
    return failed(WORKOUT_NOT_PROCESSED);
  }

  const date = change.action === "save" ? change.workout.local_date : change.local_date;
  const result = await changeOwnWorkout(supabase, user.id, change, new Date());
  switch (result.kind) {
    case "done":
      return context.redirect("/dashboard");
    case "read_failed":
      return failed(WORKOUT_NOT_PROCESSED, date);
    case "outside_window":
      return failed(WORKOUT_OUTSIDE_WINDOW, date);
    case "unconfirmed":
      // The person sees only the approved message, so this line is the only record of the cause. Never log the
      // error's message or details: they can contain the workout.
      // eslint-disable-next-line no-console -- deliberate: it surfaces in Workers Logs
      console.error(
        `[own-workout] ${change.action} not confirmed: status ${result.status}, code "${result.code ?? "none"}"`,
      );
      return failed(change.action === "save" ? WORKOUT_SAVE_UNCONFIRMED : WORKOUT_REMOVAL_UNCONFIRMED, date);
  }
};
