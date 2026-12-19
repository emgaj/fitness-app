import type { SupabaseClient } from "@supabase/supabase-js";
import { Constants, type Database, type Tables } from "@/db/database.types";
import { isIsoDate, localDate, shiftDate } from "@/lib/services/local-date";
import { SESSION_LOOKBACK_DAYS } from "@/lib/services/session-confirmation";

// D2-D4: context/changes/week-reshaping/plan.md.

export type OwnWorkout = Pick<Tables<"own_workouts">, "local_date" | "type" | "intensity">;

export type OwnWorkoutChange =
  { action: "save"; workout: OwnWorkout } | { action: "remove"; local_date: OwnWorkout["local_date"] };

const { workout_type: TYPES, workout_intensity: INTENSITIES } = Constants.public.Enums;

// D2: today and the days that can still be answered.
export function isLoggable(date: string, today: string): boolean {
  return date >= shiftDate(today, -SESSION_LOOKBACK_DAYS) && date <= today;
}

export function parseOwnWorkoutChange(form: FormData): OwnWorkoutChange | null {
  const date = form.get("local_date");
  if (typeof date !== "string" || !isIsoDate(date)) return null;

  const action = form.get("action");
  if (action === "remove") return { action, local_date: date };
  if (action !== "save") return null;

  const type = TYPES.find((value) => value === form.get("type"));
  const intensity = INTENSITIES.find((value) => value === form.get("intensity"));
  if (!type || !intensity) return null;
  return { action, workout: { local_date: date, type, intensity } };
}

export type ChangeOwnWorkoutResult =
  | { kind: "done" }
  // Neither of these two attempted a write.
  | { kind: "read_failed" }
  | { kind: "outside_window" }
  // The write failed or timed out, but may still have been stored.
  | { kind: "unconfirmed"; status: number; code: string | null };

export async function changeOwnWorkout(
  supabase: SupabaseClient<Database>,
  userId: string,
  change: OwnWorkoutChange,
  now: Date,
): Promise<ChangeOwnWorkoutResult> {
  // Check the data and not only `error`: despite its types, the client reports an empty reply as neither.
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", userId).single();
  if (!profile) return { kind: "read_failed" };

  const date = change.action === "save" ? change.workout.local_date : change.local_date;
  if (!isLoggable(date, localDate(now, profile.timezone))) return { kind: "outside_window" };

  if (change.action === "remove") {
    const {
      data: removed,
      error,
      status,
    } = await supabase.from("own_workouts").delete().eq("user_id", userId).eq("local_date", date).select("local_date");
    // An empty list is a success, because the entry is already gone. A missing list proves nothing.
    return Array.isArray(removed) ? { kind: "done" } : { kind: "unconfirmed", status, code: error?.code ?? null };
  }

  const { type, intensity } = change.workout;
  const {
    data: saved,
    error,
    status,
  } = await supabase
    .from("own_workouts")
    .upsert(
      { user_id: userId, local_date: date, type, intensity, logged_at: now.toISOString() },
      { onConflict: "user_id,local_date" },
    )
    .select("local_date, type, intensity")
    .single();
  // The returned row is the only proof of a save.
  if (saved?.local_date !== date || saved.type !== type || saved.intensity !== intensity) {
    return { kind: "unconfirmed", status, code: error?.code ?? null };
  }
  return { kind: "done" };
}
