import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import { catalogueToSlot, type RecordedSession } from "@/lib/services/coaching-week";
import type { OwnWorkout } from "@/lib/services/own-workout";
import type { ProposedDay, StoredAnswer } from "@/lib/services/session-confirmation";

export interface RecordedHistoryInput {
  // The recent rows the app reads, not necessarily all of them.
  proposals: readonly Pick<ProposedDay, "local_date" | "type" | "intensity">[];
  answers: readonly StoredAnswer[];
  ownWorkouts: readonly OwnWorkout[];
  today: string;
}

export interface RecordedHistory {
  sessions: RecordedSession[];
  // P10: answered "No", and no own workout on that day.
  declined: string[];
  // Every date with a session, including those whose proposal is too old to have been read: the progression week
  // needs only the date.
  sessionDates: string[];
}

// What the person did, in the form the coaching rules use. An own workout is that day's session, whatever was
// proposed or answered (D3 in context/changes/week-reshaping/plan.md). An unanswered proposal says nothing.
export function recordedHistory({ proposals, answers, ownWorkouts, today }: RecordedHistoryInput): RecordedHistory {
  const history: RecordedHistory = { sessions: [], declined: [], sessionDates: [] };
  const ownDates = new Set<string>();

  for (const workout of ownWorkouts) {
    if (workout.local_date > today) continue;
    ownDates.add(workout.local_date);
    history.sessions.push({ date: workout.local_date, slot: catalogueToSlot(workout), origin: "own" });
    history.sessionDates.push(workout.local_date);
  }

  const proposalOn = new Map(proposals.map((proposal) => [proposal.local_date, proposal]));
  for (const { local_date: date, happened } of answers) {
    if (date > today || ownDates.has(date)) continue;
    if (!happened) {
      history.declined.push(date);
      continue;
    }
    history.sessionDates.push(date);
    const proposal = proposalOn.get(date);
    if (proposal) history.sessions.push({ date, slot: catalogueToSlot(proposal), origin: "planned" });
  }

  return history;
}

// Whole tables for one person, because the progression week counts every earlier week. Newest first, so that the
// API's row limit could only ever cut off the oldest days.
export function readAnswers(supabase: SupabaseClient<Database>, userId: string, today: string) {
  return supabase
    .from("session_confirmations")
    .select("local_date, happened")
    .eq("user_id", userId)
    .lte("local_date", today)
    .order("local_date", { ascending: false });
}

export function readOwnWorkouts(supabase: SupabaseClient<Database>, userId: string, today: string) {
  return supabase
    .from("own_workouts")
    .select("local_date, type, intensity")
    .eq("user_id", userId)
    .lte("local_date", today)
    .order("local_date", { ascending: false });
}
