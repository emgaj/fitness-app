import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import { catalogueToSlot, type RecordedSession } from "@/lib/services/coaching-week";
import type { OwnWorkout } from "@/lib/services/own-workout";
import { askableDate, proposalOrigin, type ProposedDay, type StoredAnswer } from "@/lib/services/session-confirmation";

export interface RecordedHistoryInput {
  // The recent rows the app reads, not necessarily all of them.
  proposals: readonly ProposedDay[];
  answers: readonly StoredAnswer[];
  ownWorkouts: readonly OwnWorkout[];
  today: string;
  // Today's row, when it is a path the person chose and that still stands. It then counts as done (P8).
  chosenToday?: ProposedDay | null;
}

export interface RecordedHistory {
  sessions: RecordedSession[];
  // P10: answered "No", and no own workout on that day.
  declined: string[];
  // Every date with an answered or logged session, including those whose proposal is too old to have been read: the progression week
  // needs only the date.
  sessionDates: string[];
}

const proposedSession = (proposal: ProposedDay): RecordedSession => ({
  date: proposal.local_date,
  slot: catalogueToSlot(proposal),
  ...proposalOrigin(proposal),
});

// What the person did, in the form the coaching rules use. An own workout is that day's session, whatever was
// proposed or answered (D3 in context/changes/week-reshaping/plan.md). The day still being asked about counts as done
// as shown until it is answered (P8), so that a yes never changes the plan. Any other unanswered proposal says nothing.
export function recordedHistory({
  proposals,
  answers,
  ownWorkouts,
  today,
  chosenToday = null,
}: RecordedHistoryInput): RecordedHistory {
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
    if (proposal) history.sessions.push(proposedSession(proposal));
  }

  const asked = askableDate([...proposalOn.keys()], [...ownDates], today);
  const pending = asked === null ? undefined : proposalOn.get(asked);
  // An advised rest has only a light offer, which nobody is expected to take.
  const isAnswered = (date: string) => answers.some((answer) => answer.local_date === date);
  if (pending?.rest_reason === null && !isAnswered(pending.local_date)) {
    history.sessions.push(proposedSession(pending));
  }
  // Today can already have an answer, after a change to an earlier time zone.
  if (chosenToday && !ownDates.has(today) && !isAnswered(today)) history.sessions.push(proposedSession(chosenToday));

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
