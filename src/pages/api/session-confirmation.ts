import type { APIRoute } from "astro";
import {
  SESSION_ANSWER_NOT_PROCESSED,
  SESSION_AUTH_CHECK_FAILED,
  SESSION_NOT_ASKABLE,
  SESSION_SAVE_UNCONFIRMED,
  SESSION_SIGNED_OUT,
} from "@/lib/copy";
import { parseSessionAnswer, saveSessionAnswer } from "@/lib/services/session-confirmation";

export const POST: APIRoute = async (context) => {
  const supabase = context.locals.supabase;
  if (!supabase) {
    return context.redirect(`/auth/signin?error=${encodeURIComponent("Supabase is not configured")}`);
  }

  const user = context.locals.user;
  if (!user) {
    const message = context.locals.authCheckFailed ? SESSION_AUTH_CHECK_FAILED : SESSION_SIGNED_OUT;
    return context.redirect(`/auth/signin?error=${encodeURIComponent(message)}`);
  }

  const failed = (message: string) => context.redirect(`/dashboard?error=${encodeURIComponent(message)}`);

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return failed(SESSION_ANSWER_NOT_PROCESSED);
  }

  const answer = parseSessionAnswer(form);
  if (!answer) {
    return failed(SESSION_ANSWER_NOT_PROCESSED);
  }

  const result = await saveSessionAnswer(supabase, user.id, answer, new Date());
  switch (result.kind) {
    case "saved":
      return context.redirect("/dashboard");
    case "read_failed":
      return failed(SESSION_ANSWER_NOT_PROCESSED);
    case "not_askable":
      return failed(SESSION_NOT_ASKABLE);
    case "unconfirmed":
      // The person sees only the approved message, so this line is the only record of the cause. Never log the
      // error's message or details: they can contain the answer.
      // eslint-disable-next-line no-console -- deliberate: it surfaces in Workers Logs
      console.error(
        `[session-confirmation] save not confirmed: status ${result.status}, code "${result.code ?? "none"}"`,
      );
      return failed(SESSION_SAVE_UNCONFIRMED);
  }
};
