import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import { isValidTimezone } from "@/lib/services/local-date";
import {
  NO_PREFERENCE,
  SAVED_TRAINERS_UNKNOWN_FIELD,
  SURVEY_ACTIVITY_LEVELS,
  SURVEY_EXPERIENCE_LEVELS,
  SURVEY_GOALS,
  SURVEY_SESSION_MINUTES,
  TRAINING_DAY_COUNTS,
  WEEKDAY_ORDER,
  intenseDayCount,
  type SurveyActivityLevel,
  type SurveyExperience,
  type SurveyGoal,
  type SurveySessionMinutes,
  type SurveySubmission,
  type Weekday,
} from "@/types";

type SurveyValidationErrors = Partial<Record<keyof SurveySubmission, string>>;

type ParseSurveyResult =
  { success: true; answers: SurveySubmission } | { success: false; errors: SurveyValidationErrors };

export function parseSurveySubmission(form: FormData, trainerIds: ReadonlySet<string>): ParseSurveyResult {
  const errors: SurveyValidationErrors = {};

  const goal = readEnumValue<SurveyGoal>(form, "goal", SURVEY_GOALS);
  if (!goal) {
    errors.goal = "Choose the goal you want to train for.";
  } else if (goal !== "weight_loss") {
    errors.goal = "Weight loss is the only goal supported in this version.";
  }

  const activityLastMonth = readEnumValue<SurveyActivityLevel>(form, "activity_last_month", SURVEY_ACTIVITY_LEVELS);
  if (!activityLastMonth) {
    errors.activity_last_month = "Choose how often you trained in the last month.";
  }

  const cardioExperience = readEnumValue<SurveyExperience>(form, "cardio_experience", SURVEY_EXPERIENCE_LEVELS);
  if (!cardioExperience) {
    errors.cardio_experience = "Choose your cardio training experience.";
  }

  const strengthExperience = readEnumValue<SurveyExperience>(form, "strength_experience", SURVEY_EXPERIENCE_LEVELS);
  if (!strengthExperience) {
    errors.strength_experience = "Choose your strength training experience.";
  }

  const sessionMinutes = readEnumValue<SurveySessionMinutes>(form, "session_minutes", SURVEY_SESSION_MINUTES);
  if (!sessionMinutes) {
    errors.session_minutes = "Choose how long each session can be.";
  }

  const trainingDays = readWeekdays(form, "training_days");
  const intenseDays = readWeekdays(form, "intense_days");
  if (!trainingDays || !TRAINING_DAY_COUNTS.includes(trainingDays.length)) {
    // How many intense days are right depends on the training days, so they are not judged yet.
    errors.training_days = "Choose three to five different training days.";
  } else {
    const intenseCount = intenseDayCount(trainingDays.length);
    if (intenseDays?.length !== intenseCount) {
      errors.intense_days = intenseCount === 1 ? "Choose exactly one intense day." : "Choose exactly two intense days.";
    } else if (intenseDays.some((day) => !trainingDays.includes(day))) {
      errors.intense_days =
        intenseCount === 1
          ? "Your intense day must be one of your training days."
          : "Intense days must be two of your training days.";
    }
  }

  const impactAllowed = readBoolean(form, "impact_allowed");
  if (impactAllowed === null) {
    errors.impact_allowed = "Choose whether high-impact movement is allowed.";
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  if (
    goal === null ||
    activityLastMonth === null ||
    cardioExperience === null ||
    strengthExperience === null ||
    sessionMinutes === null ||
    trainingDays === null ||
    intenseDays === null ||
    impactAllowed === null
  ) {
    // Unreachable: every null above already recorded an error and returned. The guard stays so
    // the narrowing below belongs to the compiler rather than to a non-null assertion.
    return { success: false, errors };
  }

  return {
    success: true,
    answers: {
      goal,
      activity_last_month: activityLastMonth,
      cardio_experience: cardioExperience,
      strength_experience: strengthExperience,
      training_days: trainingDays,
      intense_days: intenseDays,
      session_minutes: sessionMinutes,
      impact_allowed: impactAllowed,
      preferred_trainers: readPreferredTrainers(form, trainerIds),
      timezone: readTimezone(form),
    },
  };
}

export async function saveSurveyAnswers(supabase: SupabaseClient<Database>, userId: string, answers: SurveySubmission) {
  return supabase
    .from("profiles")
    .update({
      goal: answers.goal,
      activity_last_month: answers.activity_last_month,
      cardio_experience: answers.cardio_experience,
      strength_experience: answers.strength_experience,
      training_days: answers.training_days,
      intense_days: answers.intense_days,
      session_minutes: answers.session_minutes,
      impact_allowed: answers.impact_allowed,
      // A form that did not know the saved trainers keeps them rather than clearing them.
      ...(answers.preferred_trainers !== null && { preferred_trainers: answers.preferred_trainers }),
      // A missing or invalid zone (e.g. submitted before hydration) keeps the stored one rather than clearing it.
      ...(answers.timezone !== null && { timezone: answers.timezone }),
      survey_version: 1,
      survey_completed_at: new Date().toISOString(),
    })
    .eq("id", userId)
    .select("id")
    .single();
}

function readEnumValue<Value extends string>(form: FormData, field: string, values: readonly Value[]): Value | null {
  const value = form.get(field);
  return typeof value === "string" && values.includes(value as Value) ? (value as Value) : null;
}

function readBoolean(form: FormData, field: string): boolean | null {
  const value = form.get(field);
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return null;
}

function readWeekdays(form: FormData, field: string): Weekday[] | null {
  const values = form.getAll(field);
  const weekdaySet = new Set<Weekday>(WEEKDAY_ORDER);
  const strings = values.filter((value): value is string => typeof value === "string");
  const selected = new Set(strings.filter((value): value is Weekday => weekdaySet.has(value as Weekday)));

  if (strings.length !== values.length || strings.length !== selected.size || selected.size === 0) {
    return null;
  }

  return WEEKDAY_ORDER.filter((day) => selected.has(day));
}

// The hidden field carries the browser's IANA zone. A missing or invalid value leaves the stored zone as it is
// (with none stored, the dashboard uses FALLBACK_TIMEZONE) and never blocks the survey, so it records no error.
export function readTimezone(form: FormData): string | null {
  const value = form.get("timezone");
  if (typeof value !== "string") {
    return null;
  }
  const timezone = value.trim();
  return isValidTimezone(timezone) ? timezone : null;
}

function readPreferredTrainers(form: FormData, trainerIds: ReadonlySet<string>): string[] | null {
  const selected = new Set<string>();
  const submitted = form.getAll("preferred_trainers");
  submitted.forEach((value) => {
    if (typeof value === "string" && value !== NO_PREFERENCE && trainerIds.has(value)) {
      selected.add(value);
    }
  });

  // Keep the order of the loaded trainer list so a saved selection is stable across submissions.
  const trainers = [...trainerIds].filter((trainer) => selected.has(trainer));
  if (trainers.length > 0) {
    return trainers;
  }
  // Choosing nothing normally means no preference. When the form could not show the saved trainers it proves nothing.
  const savedTrainersUnknown = form.get(SAVED_TRAINERS_UNKNOWN_FIELD) === "true";
  return savedTrainersUnknown && !submitted.includes(NO_PREFERENCE) ? null : [NO_PREFERENCE];
}
