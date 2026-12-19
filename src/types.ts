import { Constants, type Enums, type Tables } from "@/db/database.types";
import type { Slot, WeekSlot } from "@/lib/services/coaching-week";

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

export type TodayWeek = Record<Weekday, WeekSlot>;

// The one earlier session the dashboard asks about. `happened` is `null` until it is answered.
export interface PreviousSession {
  date: string;
  weekday: Weekday;
  slot: Slot;
  happened: boolean | null;
}

// A day before today in the current Mon-Sun week. `slot` is `null` on a rest day.
export interface PastDay {
  slot: Slot | null;
  mark: "done" | "no_session" | null;
}

export type PastSessions =
  // `marks` has an entry for every day of the current week before today, and for no other day.
  | { kind: "loaded"; previous: PreviousSession | null; marks: Partial<Record<Weekday, PastDay>> }
  | { kind: "unavailable" };

export type TodayResult =
  | { kind: "survey_incomplete" }
  | { kind: "error" }
  | {
      kind: "training_day";
      date: string;
      slot: Slot;
      pick: TodayProposal;
      alternatives: TodayProposal[];
      week: TodayWeek;
      past: PastSessions;
    }
  | {
      kind: "rest_day";
      date: string;
      next: { weekday: Weekday; slot: Slot };
      week: TodayWeek;
      past: PastSessions;
    };
