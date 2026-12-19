import type { APIRoute } from "astro";
import { SURVEY_AUTH_CHECK_FAILED, SURVEY_SAVE_UNCONFIRMED, SURVEY_SIGNED_OUT } from "@/lib/copy";
import { listTrainers } from "@/lib/services/catalogue";
import { parseSurveySubmission, saveSurveyAnswers } from "@/lib/services/survey";
import { SURVEY_BLOCKING_FIELDS } from "@/types";

export const POST: APIRoute = async (context) => {
  const supabase = context.locals.supabase;
  if (!supabase) {
    return context.redirect(`/survey?error=${encodeURIComponent("Supabase is not configured")}`);
  }

  const user = context.locals.user;
  if (!user) {
    const message = context.locals.authCheckFailed ? SURVEY_AUTH_CHECK_FAILED : SURVEY_SIGNED_OUT;
    return context.redirect(`/auth/signin?error=${encodeURIComponent(message)}`);
  }

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return context.redirect(`/survey?error=${encodeURIComponent("Survey submission could not be read.")}`);
  }

  const trainers = await listTrainers(supabase);
  if ("error" in trainers) {
    return context.redirect(
      `/survey?error=${encodeURIComponent("We could not check the trainer list, so the survey was not saved. Please try again.")}`,
    );
  }

  const parsed = parseSurveySubmission(form, new Set(trainers.data.map((trainer) => trainer.id)));
  if (!parsed.success) {
    const message =
      SURVEY_BLOCKING_FIELDS.map((field) => parsed.errors[field]).find(Boolean) ?? "Survey submission is invalid.";
    return context.redirect(`/survey?error=${encodeURIComponent(message)}`);
  }

  const { data: savedRow, error, status } = await saveSurveyAnswers(supabase, user.id, parsed.answers);
  const errorCode = error?.code;
  if (errorCode === "PGRST116") {
    const message = "Your profile could not be found, so the survey was not saved.";
    return context.redirect(`/survey?error=${encodeURIComponent(message)}`);
  }
  // The returned row is the only proof of a save. Checking `error` alone is not enough: despite its types, the client
  // reports an empty reply as neither an error nor a row.
  if (!savedRow) {
    // The person sees only the approved message, so this line is the only record of the cause. Never log the error's
    // message or details: they can contain survey answers.
    // eslint-disable-next-line no-console -- deliberate: it surfaces in Workers Logs
    console.error(`[survey] save not confirmed: status ${status}, code "${errorCode ?? "none"}"`);
    return context.redirect(`/survey?error=${encodeURIComponent(SURVEY_SAVE_UNCONFIRMED)}`);
  }

  return context.redirect("/dashboard");
};
