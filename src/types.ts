import { Constants, type Enums, type Tables } from "@/db/database.types";
import type { DayPaths, MoveOffer, RestReason, Slot, WeekSlot } from "@/lib/services/coaching-week";

type Profile = Tables<"profiles">;

export type SurveyGoal = Enums<"survey_goal">;
export type SurveyActivityLevel = Enums<"survey_activity_level">;
export type SurveyExperience = Enums<"survey_experience">;
export type SurveySessionMinutes = Enums<"survey_session_minutes">;
export type Weekday = Enums<"weekday">;

export interface SurveyAnswers {
  goal: NonNullable<Profile["goal"]>;
  activity_last_month: NonNullable<Profile["activity_last_month"]>;
  cardio_experience: NonNullable<Profile["cardio_experience"]>;
  strength_experience: NonNullable<Profile["strength_experience"]>;
  training_days: NonNullable<Profile["training_days"]>;
  intense_days: NonNullable<Profile["intense_days"]>;
  session_minutes: NonNullable<Profile["session_minutes"]>;
  impact_allowed: NonNullable<Profile["impact_allowed"]>;
  preferred_trainers: NonNullable<Profile["preferred_trainers"]>;
}

// What one submission asks to store. `null` means "leave the stored value as it is".
export interface SurveySubmission extends Omit<SurveyAnswers, "preferred_trainers"> {
  // `null` when the form did not know the saved trainers and the person chose nothing.
  preferred_trainers: SurveyAnswers["preferred_trainers"] | null;
  // The browser's IANA zone from the survey's hidden field. `null` when it is missing or invalid.
  timezone: string | null;
}

// Hidden survey field, sent as "true" when the page could not load the saved answers.
export const SAVED_TRAINERS_UNKNOWN_FIELD = "saved_trainers_unknown";

export const SURVEY_BLOCKING_FIELDS = [
  "goal",
  "activity_last_month",
  "cardio_experience",
  "strength_experience",
  "training_days",
  "intense_days",
  "session_minutes",
  "impact_allowed",
] as const satisfies readonly (keyof SurveyAnswers)[];

// How many training days a person may choose. The database allows the same numbers, and the coaching code plans them.
export const TRAINING_DAY_COUNTS: readonly number[] = [3, 4, 5];
// How many of them are intense: T8 and T9 in context/foundation/coaching-week-spec.md. The database has the same rule.
export const intenseDayCount = (trainingDayCount: number) => (trainingDayCount === 3 ? 1 : 2);

export const WEEKDAY_ORDER = Constants.public.Enums.weekday;
export const SURVEY_GOALS = Constants.public.Enums.survey_goal;
export const SURVEY_ACTIVITY_LEVELS = Constants.public.Enums.survey_activity_level;
export const SURVEY_EXPERIENCE_LEVELS = Constants.public.Enums.survey_experience;
export const SURVEY_SESSION_MINUTES = Constants.public.Enums.survey_session_minutes;

export type Trainer = Pick<Tables<"trainers">, "id" | "display_name">;

export type CatalogueVideo = Pick<
  Tables<"videos">,
  "id" | "trainer_id" | "title" | "url" | "duration_minutes" | "type" | "intensity" | "high_impact"
>;

export const NO_PREFERENCE = "no_preference";

export interface TodayProposal {
  id: string;
  title: string;
  url: string;
  duration_minutes: number;
  trainer_display_name: string;
}

// What each day of the current week asks for, after reshaping. `null` is rest.
export type TodayWeek = Record<Weekday, WeekSlot>;

// The one earlier session the dashboard asks about. `happened` is `null` until it is answered.
export interface PreviousSession {
  date: string;
  weekday: Weekday;
  slot: Slot;
  happened: boolean | null;
}

// What a past day of the calendar held. `slot` is `null` on a rest day.
export interface PastDay {
  slot: Slot | null;
  mark: "done" | "no_session" | null;
}

// One of last week's days that the dashboard's calendar shows: one of the two days before today, before this Monday.
export interface LastWeekDay extends PastDay {
  date: string;
  weekday: Weekday;
}

// A workout the person logged, still inside the log window.
export interface LoggedWorkout {
  date: string;
  weekday: Weekday;
  slot: Slot;
}

export type PastSessions =
  // `marks` has an entry for every day of the current week before today, for today once a workout is logged, and
  // for no other day.
  // `lastWeek` holds last week's days that the calendar shows (none from Wednesday on), oldest first.
  // `entries` holds the logged workouts that can still be removed, newest first.
  | {
      kind: "loaded";
      previous: PreviousSession | null;
      marks: Partial<Record<Weekday, PastDay>>;
      lastWeek: LastWeekDay[];
      entries: LoggedWorkout[];
    }
  | { kind: "unavailable" };

export interface NextSession {
  weekday: Weekday;
  slot: Slot;
}

// What an unplanned day offers. A move that is available also names its source day for display.
export type TodayPaths = Omit<DayPaths, "move"> & {
  // How many days a week the person plans to train. The reason for rest in a full week depends on it.
  trainingDays: number;
  move:
    (Extract<MoveOffer, { kind: "available" }> & { weekday: Weekday }) | Extract<MoveOffer, { kind: "unavailable" }>;
};

// The path the person chose for an unplanned day. `weekday` is the day the moved session was taken from.
export type TodayChoice = { path: "one_off" } | { path: "move"; weekday: Weekday };

// When `past` is unavailable, the app cannot know what the week looks like now: `week` and `next` are then `null`,
// and a training day, or a day with a chosen path, shows its stored row.
interface TodayBase {
  date: string;
  week: TodayWeek | null;
  past: PastSessions;
}

export type TodayResult =
  | { kind: "survey_incomplete" }
  | { kind: "error" }
  | (TodayBase & {
      kind: "training_day";
      slot: Slot;
      // Today's slot differs from the usual plan, because of what was recorded. False when `past` is unavailable, and
      // for a chosen path.
      adjusted: boolean;
      // `null` for a planned session.
      choice: TodayChoice | null;
      pick: TodayProposal;
      alternatives: TodayProposal[];
    })
  // A training day on which the rules advise rest, with one to three light videos on offer.
  | (TodayBase & { kind: "advised_rest"; reason: RestReason; videos: TodayProposal[] })
  // The person logged a workout for today, on any day.
  | (TodayBase & { kind: "logged"; slot: Slot; next: NextSession | null })
  // A day without a planned session on which no path is chosen.
  | (TodayBase & {
      kind: "rest_day";
      next: NextSession | null;
      // `null` when `past` is unavailable.
      paths: TodayPaths | null;
      // The day to which the person moved today's session, if they did.
      movedTo: Weekday | null;
    });
