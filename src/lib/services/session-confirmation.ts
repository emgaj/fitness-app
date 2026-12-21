import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/db/database.types";
import { catalogueToSlot, type RecordedSession } from "@/lib/services/coaching-week";
import type { OwnWorkout } from "@/lib/services/own-workout";
import { isIsoDate, localDate, shiftDate, weekdayOf, weekStart } from "@/lib/services/local-date";
import {
  WEEKDAY_ORDER,
  type LastWeekDay,
  type LoggedWorkout,
  type PastDay,
  type PreviousSession,
  type TodayWeek,
  type Weekday,
} from "@/types";

// D1-D8 and the marks table: the session-confirmation plan. The rule about own workouts is D3 in
// context/changes/week-reshaping/plan.md.

// D4: a session can be answered from the next local day until this many days later.
export const SESSION_LOOKBACK_DAYS = 6;

export type ProposedDay = Pick<
  Tables<"day_proposals">,
  "local_date" | "type" | "intensity" | "rest_reason" | "origin" | "moved_from"
>;
export type StoredAnswer = Pick<Tables<"session_confirmations">, "local_date" | "happened">;

// How a stored day's session came about, in the form the coaching rules use. A logged workout has its own table.
export type ProposalOrigin =
  { origin: Exclude<RecordedSession["origin"], "own" | "moved"> } | { origin: "moved"; movedFrom: string };

// The column is text, so any other value reads as its default. The database refuses a move without a source day; if
// there were one, it would be an extra session that frees no day.
export function proposalOrigin({ origin, moved_from }: Pick<ProposedDay, "origin" | "moved_from">): ProposalOrigin {
  if (origin === "moved" && moved_from !== null) return { origin, movedFrom: moved_from };
  if (origin === "moved" || origin === "one_off") return { origin: "one_off" };
  return { origin: "planned" };
}

// D2 of week-reshaping: a workout can be logged or removed for today and for the days that can still be answered.
export function isLoggable(date: string, today: string): boolean {
  return date >= shiftDate(today, -SESSION_LOOKBACK_DAYS) && date <= today;
}

// S-09: the dashboard's calendar also shows this many days before today when they fall in last week.
export const CALENDAR_LOOKBACK_DAYS = 2;

// The days the dashboard's calendar shows, oldest first: the days before today that fall in last week, at most
// CALENDAR_LOOKBACK_DAYS of them, then this week from Monday to Sunday. Every one up to today is loggable.
export function calendarDates(today: string): string[] {
  const monday = weekStart(today);
  const lastWeek = Array.from({ length: CALENDAR_LOOKBACK_DAYS }, (_, index) =>
    shiftDate(today, index - CALENDAR_LOOKBACK_DAYS),
  ).filter((date) => date < monday);
  return [...lastWeek, ...WEEKDAY_ORDER.map((_, index) => shiftDate(monday, index))];
}

// The day the dashboard's form is for: the `day` parameter when it names a day of the calendar, otherwise today.
// Only a value from that list is returned, so the raw parameter never reaches the page.
export function selectedDate(day: string | null, today: string): string {
  return calendarDates(today).find((date) => date === day) ?? today;
}

// D1-D4: the latest proposed day before today, if it is recent enough. Whether it is already answered does not
// matter: an answer can be corrected (D5), and no older day is asked about instead. The same holds when that day has
// an own workout: the workout is its session, so there is nothing to ask.
export function askableDate(
  proposalDates: readonly string[],
  ownWorkoutDates: readonly string[],
  today: string,
): string | null {
  const earliest = shiftDate(today, -SESSION_LOOKBACK_DAYS);
  let latest: string | null = null;
  for (const date of proposalDates) {
    if (date < earliest || date >= today) continue;
    if (latest === null || date > latest) latest = date;
  }
  return latest !== null && ownWorkoutDates.includes(latest) ? null : latest;
}

export interface PastSessionsInput {
  proposals: readonly ProposedDay[];
  answers: readonly StoredAnswer[];
  ownWorkouts: readonly OwnWorkout[];
  // The plan for this week: what each day asks for now, with `null` for rest.
  week: TodayWeek;
  // The plan for last week, in the same form. Only last week's days in the calendar that were never opened use it.
  lastWeekPlan: TodayWeek;
  today: string;
  // The local date of `survey_completed_at`: the app does not know what was planned before it.
  surveyDate: string;
}

export function pastSessions({
  proposals,
  answers,
  ownWorkouts,
  week,
  lastWeekPlan,
  today,
  surveyDate,
}: PastSessionsInput): {
  previous: PreviousSession | null;
  marks: Partial<Record<Weekday, PastDay>>;
  lastWeek: LastWeekDay[];
  entries: LoggedWorkout[];
} {
  const slotOn = new Map(proposals.map((proposal) => [proposal.local_date, catalogueToSlot(proposal)]));
  const advisedRest = new Set(
    proposals.filter((proposal) => proposal.rest_reason !== null).map((proposal) => proposal.local_date),
  );
  const ownSlotOn = new Map(ownWorkouts.map((workout) => [workout.local_date, catalogueToSlot(workout)]));
  const answerOn = new Map(answers.map((answer) => [answer.local_date, answer.happened]));
  const askable = askableDate([...slotOn.keys()], [...ownSlotOn.keys()], today);

  const askableSlot = askable === null ? undefined : slotOn.get(askable);
  const previous =
    askable !== null && askableSlot !== undefined
      ? {
          date: askable,
          weekday: weekdayOf(askable),
          slot: askableSlot,
          happened: answerOn.get(askable) ?? null,
        }
      : null;

  // "What each day of the strip shows" in context/changes/week-reshaping/plan.md: the first match wins.
  const pastDay = (date: string, weekday: Weekday, plan: TodayWeek = week): PastDay => {
    const own = ownSlotOn.get(date);
    if (own !== undefined) return { slot: own, mark: "done" };
    if (advisedRest.has(date) && !answerOn.get(date)) return { slot: null, mark: null };
    const stored = slotOn.get(date);
    if (stored !== undefined) {
      const happened = answerOn.get(date);
      if (happened === undefined && date === askable) return { slot: stored, mark: null };
      return { slot: stored, mark: happened ? "done" : "no_session" };
    }
    const planned = plan[weekday];
    if (!planned) return { slot: null, mark: null };
    return { slot: planned.slot, mark: date >= surveyDate ? "no_session" : null };
  };

  const marks: Partial<Record<Weekday, PastDay>> = {};
  const todayIndex = WEEKDAY_ORDER.indexOf(weekdayOf(today));
  for (const [index, weekday] of WEEKDAY_ORDER.slice(0, todayIndex).entries()) {
    marks[weekday] = pastDay(shiftDate(today, index - todayIndex), weekday);
  }
  const ownToday = ownSlotOn.get(today);
  if (ownToday !== undefined) marks[weekdayOf(today)] = { slot: ownToday, mark: "done" };

  // S-09: last week's days in the calendar, by the same rules, with last week's plan for a day never opened.
  const monday = weekStart(today);
  const lastWeek = calendarDates(today)
    .filter((date) => date < monday)
    .map((date) => {
      const weekday = weekdayOf(date);
      return { date, weekday, ...pastDay(date, weekday, lastWeekPlan) };
    });

  const entries = [...ownSlotOn]
    .filter(([date]) => isLoggable(date, today))
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([date, slot]) => ({ date, weekday: weekdayOf(date), slot }));

  return { previous, marks, lastWeek, entries };
}

function readRecentProposals(supabase: SupabaseClient<Database>, userId: string, today: string) {
  return supabase
    .from("day_proposals")
    .select("local_date")
    .eq("user_id", userId)
    .gte("local_date", shiftDate(today, -SESSION_LOOKBACK_DAYS))
    .lt("local_date", today);
}

function readRecentOwnWorkouts(supabase: SupabaseClient<Database>, userId: string, today: string) {
  return supabase
    .from("own_workouts")
    .select("local_date")
    .eq("user_id", userId)
    .gte("local_date", shiftDate(today, -SESSION_LOOKBACK_DAYS))
    .lt("local_date", today);
}

export function parseSessionAnswer(form: FormData): StoredAnswer | null {
  const date = form.get("local_date");
  const happened = form.get("happened");
  if (typeof date !== "string" || !isIsoDate(date)) return null;
  if (happened !== "true" && happened !== "false") return null;
  return { local_date: date, happened: happened === "true" };
}

export type SaveSessionAnswerResult =
  | { kind: "saved" }
  // Neither of these two attempted a save.
  | { kind: "read_failed" }
  | { kind: "not_askable" }
  // The save failed or timed out, but may still have been stored.
  | { kind: "unconfirmed"; status: number; code: string | null };

export async function saveSessionAnswer(
  supabase: SupabaseClient<Database>,
  userId: string,
  answer: StoredAnswer,
  now: Date,
): Promise<SaveSessionAnswerResult> {
  // Check the data and not only `error`: despite its types, the client reports an empty reply as neither.
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", userId).single();
  if (!profile) return { kind: "read_failed" };

  const today = localDate(now, profile.timezone);
  const { data: proposals } = await readRecentProposals(supabase, userId, today);
  if (!proposals) return { kind: "read_failed" };

  const { data: ownWorkouts } = await readRecentOwnWorkouts(supabase, userId, today);
  if (!ownWorkouts) return { kind: "read_failed" };

  const askable = askableDate(
    proposals.map((proposal) => proposal.local_date),
    ownWorkouts.map((workout) => workout.local_date),
    today,
  );
  if (answer.local_date !== askable) return { kind: "not_askable" };

  const {
    data: saved,
    error,
    status,
  } = await supabase
    .from("session_confirmations")
    .upsert(
      {
        user_id: userId,
        local_date: answer.local_date,
        happened: answer.happened,
        answered_at: now.toISOString(),
      },
      { onConflict: "user_id,local_date" },
    )
    .select("local_date, happened")
    .single();
  // The returned row is the only proof of a save.
  if (saved?.local_date !== answer.local_date || saved.happened !== answer.happened) {
    return { kind: "unconfirmed", status, code: error?.code ?? null };
  }
  return { kind: "saved" };
}
