import {
  slotToCatalogue,
  type CatalogueSlot,
  type MoveOffer,
  type RestReason,
  type Slot,
  type UnplannedRestReason,
} from "@/lib/services/coaching-week";
import type { NextSession, TodayChoice, Weekday } from "@/types";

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

// Password reset (approved in context/archive/2026-12-20-password-reset/plan.md). Supabase reports an invalid, an expired and a used
// link in the same way. Only RESET_SAVE_UNCONFIRMED follows a change that was attempted and may have been stored.
export const RESET_NOT_SENT = "We couldn't send a link. Wait a moment, then try again.";
export const RESET_LINK_REJECTED = "This link is invalid, has expired or was already used. Request a new one below.";
export const RESET_LINK_UNCHECKED = "We couldn't check your link. Wait a moment, then press Continue again.";
export const RESET_SESSION_UNCHECKED =
  "We couldn't check your reset link, so your password was not changed. Wait a moment, then try again.";
export const RESET_SAVE_UNCONFIRMED =
  "We couldn't confirm that your password was changed. Wait a moment, then try again.";
export const PASSWORD_UNCHANGED =
  "That's already your password, so nothing was changed. Choose a different one or keep using it.";
export const PASSWORD_TOO_WEAK = "Choose a stronger password.";
export const PASSWORD_TOO_LONG = "Password can't be longer than 72 characters";

// Survey results (approved in context/changes/testing-survey-integrity/plan.md). A save that failed or timed out may
// still have been stored, so the first message must not claim either outcome. The other two are certain: without a
// signed-in person the save is never attempted.
export const SURVEY_SAVE_UNCONFIRMED =
  "We couldn't confirm that your survey was saved. Check your answers below and save again.";
export const SURVEY_AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so your survey was not saved. Wait a moment, then open your survey again.";
export const SURVEY_SIGNED_OUT = "You're signed out, so your survey was not saved. Sign in, then fill it in again.";

// Session answers (approved in context/changes/session-confirmation/plan.md). As with the survey, only a save that was
// attempted may have been stored, so only the first message leaves the outcome open.
export const SESSION_SAVE_UNCONFIRMED = "We couldn't confirm that your answer was saved. Check it below and try again.";
export const SESSION_NOT_ASKABLE = "That session can't be updated anymore, so your answer was not saved.";
export const SESSION_ANSWER_NOT_PROCESSED = "We couldn't process your answer, so it was not saved. Try again.";
export const SESSION_SIGNED_OUT = "You're signed out, so your answer was not saved. Sign in, then answer again.";
export const SESSION_AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so your answer was not saved. Wait a moment, then open your dashboard again.";

// Own workouts (approved in context/changes/week-reshaping/plan.md). Only the first two follow a write that was
// attempted, so only they leave the outcome open.
export const WORKOUT_SAVE_UNCONFIRMED =
  "We couldn't confirm that your workout was saved. Check it below and try again.";
export const WORKOUT_REMOVAL_UNCONFIRMED =
  "We couldn't confirm that your workout was removed. Check below and try again.";
export const WORKOUT_NOT_PROCESSED = "We couldn't process that, so nothing was changed. Try again.";
export const WORKOUT_OUTSIDE_WINDOW =
  "You can only log workouts for today and the last 6 days, so nothing was changed.";
export const WORKOUT_SIGNED_OUT = "You're signed out, so nothing was changed. Sign in, then try again.";
export const WORKOUT_AUTH_CHECK_FAILED =
  "We couldn't check your sign-in, so nothing was changed. Wait a moment, then open your dashboard again.";

// Paths on an unplanned day (approved in context/changes/unplanned-day-paths/plan.md). The first is certain: nothing was
// saved. The second follows a choice or an undo that was attempted, so it leaves the outcome open.
export const DAY_PATH_OFFER_CHANGED = "Your options for today have changed, so nothing was saved. Choose again below.";
export const DAY_PATH_UNCONFIRMED = "We couldn't confirm that your choice was saved. Check it below and try again.";

// Why a training day advises rest (approved in context/changes/week-reshaping/plan.md).
export const REST_REASONS: Record<RestReason, string> = {
  off_plan_run_intense: "Three or more training days in a row, including an intense one. Take today to recover.",
  off_plan_run_long: "Four or more training days in a row. Take today to recover.",
};

// The paths on an unplanned day (approved in context/changes/unplanned-day-paths/plan.md).
export const RECOMMENDED = "Recommended";
export const OTHER_OPTIONS = "Other options";
export const MOVE_BUTTON = "Move it to today";
export const ONE_OFF_TITLE = "Do an extra session";
export const ONE_OFF_BUTTON = "Choose extra session";
export const REST_TITLE = "Rest today";
export const REST_NOT_RECOMMENDED = "Your plan stays as it is.";
export const UNDO_CHOICE_BUTTON = "Change my choice";

// Why rest is recommended on an unplanned day (same plan).
const UNPLANNED_REST_REASONS: Record<UnplannedRestReason, string> = {
  after_intense: "Yesterday's session was intense. Take today to recover.",
  run_before_today: "You've trained at least three days in a row. Take today to recover.",
  gate_week_recovery: "You trained yesterday and are still building up to regular training. Take today to recover.",
  weekly_cap: "You already have at least six sessions this week. Take today to recover.",
};
// A shorter week is full before six sessions (approved in context/changes/four-day-week/plan.md).
const SHORTER_WEEK_FULL = "Your week already has as many sessions as you planned. Take today to recover.";

export function unplannedRestReason(reason: UnplannedRestReason, trainingDays: number): string {
  return reason === "weekly_cap" && trainingDays < 5 ? SHORTER_WEEK_FULL : UNPLANNED_REST_REASONS[reason];
}

// Why no session can be moved to today (same plan).
export const MOVE_UNAVAILABLE_REASONS: Record<Extract<MoveOffer, { kind: "unavailable" }>["reason"], string> = {
  none_left: "There's no later session to move this week.",
  none_legal: "None of this week's later sessions is a good fit for today.",
};

export const TYPE_LABELS: Record<CatalogueSlot["type"], string> = { cardio: "Cardio", strength: "Strength" };
export const INTENSITY_LABELS: Record<CatalogueSlot["intensity"], string> = {
  light: "Light",
  moderate: "Moderate",
  intense: "Intense",
};

// `Next up: Friday — Cardio · moderate.`
export function nextUp({ weekday, slot }: NextSession): string {
  return `Next up: ${WEEKDAY_NAMES[weekday]} — ${slotLine(slot)}.`;
}

// `You moved today's session to Friday.`
export function movedAway(weekday: Weekday): string {
  return `You moved today's session to ${WEEKDAY_NAMES[weekday]}.`;
}

// `Move Friday's session to today`
export function moveTitle(weekday: Weekday): string {
  return `Move ${WEEKDAY_NAMES[weekday]}'s session to today`;
}

// `Cardio · moderate. Friday becomes a rest day.`
export function moveDetails({ weekday, slot }: NextSession): string {
  return `${slotLine(slot)}. ${WEEKDAY_NAMES[weekday]} becomes a rest day.`;
}

// `Cardio · light. It doesn't use up a planned day.`
export function oneOffDetails(slot: Slot): string {
  return `${slotLine(slot)}. It doesn't use up a planned day.`;
}

// `Moved from Friday.` or `Extra session.`
export function choiceLine(choice: TodayChoice): string {
  return choice.path === "move" ? `Moved from ${WEEKDAY_NAMES[choice.weekday]}.` : "Extra session.";
}

// `Cardio · moderate`
export function slotLine(slot: Slot): string {
  const { type, intensity } = slotToCatalogue(slot);
  return `${TYPE_LABELS[type]} · ${intensity}`;
}
