import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/db/database.types";
import { catalogueToSlot } from "@/lib/services/coaching-week";
import { isIsoDate, localDate, shiftDate, weekdayOf } from "@/lib/services/local-date";
import { WEEKDAY_ORDER, type PastDay, type PreviousSession, type TodayWeek, type Weekday } from "@/types";

// D1-D8 and the marks table: the session-confirmation plan. The rule about own workouts is D3 in
// context/changes/week-reshaping/plan.md.

// D4: a session can be answered from the next local day until this many days later.
export const SESSION_LOOKBACK_DAYS = 6;

export type ProposedDay = Pick<Tables<"day_proposals">, "local_date" | "type" | "intensity">;
export type StoredAnswer = Pick<Tables<"session_confirmations">, "local_date" | "happened">;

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
  ownWorkoutDates: readonly string[];
  week: TodayWeek;
  today: string;
  // The local date of `survey_completed_at`: the app does not know what was planned before it.
  surveyDate: string;
}

export function pastSessions({ proposals, answers, ownWorkoutDates, week, today, surveyDate }: PastSessionsInput): {
  previous: PreviousSession | null;
  marks: Partial<Record<Weekday, PastDay>>;
} {
  const slotOn = new Map(proposals.map((proposal) => [proposal.local_date, catalogueToSlot(proposal)]));
  const answerOn = new Map(answers.map((answer) => [answer.local_date, answer.happened]));
  const askable = askableDate([...slotOn.keys()], ownWorkoutDates, today);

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

  const pastDay = (date: string, weekday: Weekday): PastDay => {
    const stored = slotOn.get(date);
    if (stored !== undefined) {
      const happened = answerOn.get(date);
      if (happened === undefined && date === askable) return { slot: stored, mark: null };
      return { slot: stored, mark: happened ? "done" : "no_session" };
    }
    const planned = week[weekday];
    if (!planned) return { slot: null, mark: null };
    return { slot: planned.slot, mark: date >= surveyDate ? "no_session" : null };
  };

  const marks: Partial<Record<Weekday, PastDay>> = {};
  const todayIndex = WEEKDAY_ORDER.indexOf(weekdayOf(today));
  for (const [index, weekday] of WEEKDAY_ORDER.slice(0, todayIndex).entries()) {
    marks[weekday] = pastDay(shiftDate(today, index - todayIndex), weekday);
  }

  return { previous, marks };
}

export function readRecentProposals(supabase: SupabaseClient<Database>, userId: string, today: string) {
  return supabase
    .from("day_proposals")
    .select("local_date, type, intensity")
    .eq("user_id", userId)
    .gte("local_date", shiftDate(today, -SESSION_LOOKBACK_DAYS))
    .lt("local_date", today);
}

// A request of its own, never embedded in the proposals read: a failure here must not take today's answer away.
export function readRecentAnswers(supabase: SupabaseClient<Database>, userId: string, today: string) {
  return supabase
    .from("session_confirmations")
    .select("local_date, happened")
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
