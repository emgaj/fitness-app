import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/database.types";
import type { DayPaths, Slot } from "@/lib/services/coaching-week";
import { isIsoDate, localDate } from "@/lib/services/local-date";
import type { OwnWorkout } from "@/lib/services/own-workout";
import { readAnswers, readOwnWorkouts } from "@/lib/services/recorded-sessions";
import type { ProposalOrigin, StoredAnswer } from "@/lib/services/session-confirmation";
import {
  buildProposal,
  completeProfile,
  deriveDay,
  readCatalogue,
  readProfile,
  readProposals,
  sameOrigin,
  storeProposal,
  type DayProposalRow,
} from "@/lib/services/todays-pick";

// D1-D10: context/changes/unplanned-day-paths/plan.md.

// A choice repeats the offer that the person saw, so that an offer that has changed since is never stored.
export type DayPathChoice =
  | { action: "move"; local_date: string; slot: Slot; moved_from: string }
  | { action: "one_off"; local_date: string; slot: Slot };

export type DayPathChange = DayPathChoice | { action: "undo"; local_date: string };

const isSlot = (value: FormDataEntryValue | null): value is Slot =>
  typeof value === "string" && /^[CS]-[LMI]$/.test(value);

export function parseDayPathChange(form: FormData): DayPathChange | null {
  const date = form.get("local_date");
  if (typeof date !== "string" || !isIsoDate(date)) return null;

  const action = form.get("action");
  const slot = form.get("slot");
  const movedFrom = form.get("moved_from");
  if (action === "undo") return slot === null && movedFrom === null ? { action, local_date: date } : null;

  if (!isSlot(slot)) return null;
  if (action === "one_off") return movedFrom === null ? { action, local_date: date, slot } : null;
  if (action !== "move" || typeof movedFrom !== "string" || !isIsoDate(movedFrom)) return null;
  return { action, local_date: date, slot, moved_from: movedFrom };
}

export type ChangeDayPathResult =
  | { kind: "done" }
  // Nothing was attempted.
  | { kind: "read_failed" }
  // Nothing of this request was saved: the dashboard does not offer it now, or another tab stored something else.
  | { kind: "offer_changed" }
  // The write failed or timed out, but may still have been stored.
  | { kind: "unconfirmed"; status: number; code: string | null };

export function changeDayPath(
  supabase: SupabaseClient<Database>,
  userId: string,
  change: DayPathChange,
  now: Date,
): Promise<ChangeDayPathResult> {
  return change.action === "undo"
    ? undoPath(supabase, userId, change.local_date, now)
    : choosePath(supabase, userId, change, now);
}

// D3. It needs no survey or offer, so a choice can be undone whatever today looks like now.
async function undoPath(
  supabase: SupabaseClient<Database>,
  userId: string,
  date: string,
  now: Date,
): Promise<ChangeDayPathResult> {
  // Check the data and not only `error`: despite its types, the client reports an empty reply as neither.
  const { data: profile } = await supabase.from("profiles").select("timezone").eq("id", userId).single();
  if (!profile) return { kind: "read_failed" };
  if (date !== localDate(now, profile.timezone)) return { kind: "offer_changed" };

  const {
    data: removed,
    error,
    status,
  } = await supabase
    .from("day_proposals")
    .delete()
    .eq("user_id", userId)
    .eq("local_date", date)
    .neq("origin", "planned")
    .select("local_date");
  // An empty list is a success, because there is no choice left. A missing list proves nothing.
  return Array.isArray(removed) ? { kind: "done" } : { kind: "unconfirmed", status, code: error?.code ?? null };
}

async function choosePath(
  supabase: SupabaseClient<Database>,
  userId: string,
  choice: DayPathChoice,
  now: Date,
): Promise<ChangeDayPathResult> {
  let prepared: PreparedChoice;
  try {
    prepared = await prepareChoice(supabase, userId, choice, now);
  } catch {
    // The rules throw for a stored survey they cannot use, and the dashboard shows its load error for it.
    return { kind: "read_failed" };
  }
  if (prepared.kind !== "ready") return prepared;

  const stored = await storeProposal(supabase, userId, choice.local_date, prepared.todayRow, prepared.proposal);
  switch (stored.kind) {
    case "stored":
      return { kind: "done" };
    case "other_session":
      return { kind: "offer_changed" };
    case "unconfirmed":
      return stored;
  }
}

type PreparedChoice =
  | Exclude<ChangeDayPathResult, { kind: "unconfirmed" }>
  | {
      kind: "ready";
      // A planned row can be left from before today became unplanned. It is updated.
      todayRow: DayProposalRow | undefined;
      proposal: NonNullable<ReturnType<typeof buildProposal>>;
    };

const originOf = (choice: DayPathChoice): ProposalOrigin =>
  choice.action === "move" ? { origin: "moved", movedFrom: choice.moved_from } : { origin: "one_off" };

function isOffered({ move, oneOffSlot }: DayPaths, choice: DayPathChoice): boolean {
  if (choice.action === "one_off") return choice.slot === oneOffSlot;
  return move.kind === "available" && move.from === choice.moved_from && move.slot === choice.slot;
}

// Everything before the write: is this what the dashboard offers now, and which videos go with it?
async function prepareChoice(
  supabase: SupabaseClient<Database>,
  userId: string,
  choice: DayPathChoice,
  now: Date,
): Promise<PreparedChoice> {
  const { data: profileRow } = await readProfile(supabase, userId);
  if (!profileRow) return { kind: "read_failed" };
  const profile = completeProfile(profileRow);
  if (!profile) return { kind: "offer_changed" };

  const date = localDate(now, profile.timezone);
  if (choice.local_date !== date) return { kind: "offer_changed" };

  const [rowsResult, answersResult, ownWorkoutsResult] = await Promise.all([
    readProposals(supabase, userId, date),
    readAnswers(supabase, userId, date),
    readOwnWorkouts(supabase, userId, date),
  ]);
  // Despite its types, the client gives no data and no error for an empty reply.
  const rows: DayProposalRow[] | null = rowsResult.data;
  const answers: StoredAnswer[] | null = answersResult.data;
  const ownWorkouts: OwnWorkout[] | null = ownWorkoutsResult.data;
  if (!rows || !answers || !ownWorkouts) return { kind: "read_failed" };

  // `deriveDay` leaves this check to its caller.
  if (ownWorkouts.some((workout) => workout.local_date === date)) return { kind: "offer_changed" };

  const { day } = deriveDay(profile, { proposals: rows, answers, ownWorkouts }, date);
  const origin = originOf(choice);
  if (day.kind === "chosen") {
    // The same button pressed twice. The offer may differ by now, but the choice is stored.
    const isStored = day.session.slot === choice.slot && sameOrigin(day.session.origin, origin);
    return { kind: isStored ? "done" : "offer_changed" };
  }
  if (day.kind === "planned" || !isOffered(day.paths, choice)) return { kind: "offer_changed" };

  const { data: videos } = await readCatalogue(supabase);
  if (!videos) return { kind: "read_failed" };
  const session = { slot: choice.slot, restReason: null, origin };
  const proposal = buildProposal({ profile, session, videos, rows, date, now });
  if (!proposal) return { kind: "read_failed" };

  return { kind: "ready", todayRow: rows.find((row) => row.local_date === date), proposal };
}
