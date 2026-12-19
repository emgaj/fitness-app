import { slotToCatalogue, type Slot } from "@/lib/services/coaching-week";
import type { Weekday } from "@/types";

// Approved display strings shared by the survey and the dashboard (context/changes/todays-pick/plan.md, Approved copy).

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

// Shown on the sign-in page when the sign-in check itself failed (approved in context/changes/testing-todays-answer/plan.md).
export const AUTH_CHECK_FAILED = "We couldn't check your sign-in. Wait a moment, then open your dashboard again.";

// The sign-in form could not reach Supabase Auth (approved in context/changes/auth-check-timeout/plan.md).
export const SIGN_IN_UNAVAILABLE = "We couldn't sign you in. Wait a moment, then try again.";

// Survey results (approved in context/changes/testing-survey-integrity/plan.md). A save that failed or timed out may
// still have been stored, so the first message must not claim either outcome. The other two are certain: without a
// signed-in person the save is never attempted.
export const SURVEY_SAVE_UNCONFIRMED =
  "We couldn't confirm that your survey was saved. Check your answers below and save again.";
export const SURVEY_AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so your survey was not saved. Wait a moment, then open your survey again.";
export const SURVEY_SIGNED_OUT = "You're signed out, so your survey was not saved. Sign in, then fill it in again.";

const TYPE_LABELS = { cardio: "Cardio", strength: "Strength" } as const;

// `Cardio · moderate`
export function slotLine(slot: Slot): string {
  const { type, intensity } = slotToCatalogue(slot);
  return `${TYPE_LABELS[type]} · ${intensity}`;
}
