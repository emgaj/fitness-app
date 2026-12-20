import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/db/database.types";
import {
  catalogueToSlot,
  isRestReason,
  progressionWeek,
  slotToCatalogue,
  weekPlan,
  weekTemplate,
  type CatalogueSlot,
  type DayAnswer,
  type RestReason,
  type Slot,
} from "@/lib/services/coaching-week";
import { localDate, previousDate, shiftDate, weekdayOf, weekStart } from "@/lib/services/local-date";
import type { OwnWorkout } from "@/lib/services/own-workout";
import { readAnswers, readOwnWorkouts, recordedHistory } from "@/lib/services/recorded-sessions";
import { pastSessions, type StoredAnswer } from "@/lib/services/session-confirmation";
import {
  WEEKDAY_ORDER,
  NO_PREFERENCE,
  SURVEY_BLOCKING_FIELDS,
  type CatalogueVideo,
  type NextSession,
  type PastSessions,
  type SurveyAnswers,
  type SurveySessionMinutes,
  type TodayProposal,
  type TodayResult,
  type TodayWeek,
  type Weekday,
} from "@/types";

// Recently proposed videos rank lower (plan Q6, key 3); only this many days of rows are read.
export const HISTORY_DAYS = 28;

const MAX_PROPOSALS = 3;

// Minutes per session_minutes answer; `60_plus` has no limit (video-catalogue-rubric.md §Duration).
const SESSION_LIMIT: Record<SurveySessionMinutes, number> = {
  "20": 20,
  "30": 30,
  "45": 45,
  "60_plus": Number.POSITIVE_INFINITY,
};

export type DayProposalRow = Pick<
  Tables<"day_proposals">,
  | "local_date"
  | "type"
  | "intensity"
  | "rest_reason"
  | "pick_video_id"
  | "alt_1_video_id"
  | "alt_2_video_id"
  | "generated_at"
>;

export interface ProposalHistory {
  excludeVideoId: string | null;
  lastProposedOn: Map<string, string>;
}

// Plan Q5 and Q6 key 3, from the person's rows before today: yesterday's stored pick (if any) is excluded,
// and every video in a row counts as proposed on that row's date.
export function proposalHistory(rows: readonly DayProposalRow[], today: string): ProposalHistory {
  const yesterday = previousDate(today);
  let excludeVideoId: string | null = null;
  const lastProposedOn = new Map<string, string>();

  for (const row of rows) {
    if (row.local_date >= today) continue;
    if (row.local_date === yesterday) excludeVideoId = row.pick_video_id;
    for (const id of [row.pick_video_id, row.alt_1_video_id, row.alt_2_video_id]) {
      if (id === null) continue;
      const previous = lastProposedOn.get(id);
      if (previous === undefined || row.local_date > previous) lastProposedOn.set(id, row.local_date);
    }
  }

  return { excludeVideoId, lastProposedOn };
}

export interface RankVideosInput {
  slot: Slot;
  // Active videos only: the caller reads the active catalogue.
  videos: readonly CatalogueVideo[];
  impactAllowed: boolean;
  sessionMinutes: SurveySessionMinutes;
  preferredTrainers: readonly string[];
  excludeVideoId: string | null;
  lastProposedOn: ReadonlyMap<string, string>;
}

const compareStrings = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Plan Q5/Q6. Hard filters: slot match, no high impact unless allowed, not yesterday's pick. Then:
// 1) fits session_minutes (a yes/no bucket: length is not a sort key, so rotation still varies the
// picks of a person whom no video fits), 2) preferred trainer,
// 3) least recently proposed (never proposed first), 4) video id. Deterministic: no randomness, no clock.
export function rankVideos({
  slot,
  videos,
  impactAllowed,
  sessionMinutes,
  preferredTrainers,
  excludeVideoId,
  lastProposedOn,
}: RankVideosInput): CatalogueVideo[] {
  const { type, intensity } = slotToCatalogue(slot);
  const limit = SESSION_LIMIT[sessionMinutes];
  const preferred = new Set(preferredTrainers.filter((trainer) => trainer !== NO_PREFERENCE));

  const fits = (video: CatalogueVideo) => video.duration_minutes <= limit;

  return videos
    .filter(
      (video) =>
        video.type === type &&
        video.intensity === intensity &&
        (impactAllowed || !video.high_impact) &&
        video.id !== excludeVideoId,
    )
    .sort((a, b) => {
      const fitA = fits(a);
      const fitB = fits(b);
      if (fitA !== fitB) return fitA ? -1 : 1;

      const preferredA = preferred.has(a.trainer_id);
      const preferredB = preferred.has(b.trainer_id);
      if (preferredA !== preferredB) return preferredA ? -1 : 1;

      const lastA = lastProposedOn.get(a.id);
      const lastB = lastProposedOn.get(b.id);
      if (lastA !== lastB) {
        if (lastA === undefined) return -1;
        if (lastB === undefined) return 1;
        return compareStrings(lastA, lastB);
      }

      return compareStrings(a.id, b.id);
    });
}

export interface TodayRowActionInput {
  todayRow: DayProposalRow | undefined;
  surveyCompletedAt: string;
  todaySlot: CatalogueSlot;
  // Set when the rules advise rest today; the row then holds the light videos on offer.
  restReason: RestReason | null;
  // The whole catalogue, retired videos included.
  videosById: ReadonlyMap<string, CatalogueSlot & { is_active: boolean }>;
}

// Q1: the first open of the day creates the row. Q10: a survey saved later than the row was generated rebuilds
// it. So does a stored slot or rest reason that no longer matches today's answer (review F1: once the progression
// week or the recorded history changes, the text and the videos must not disagree), or a stored video that has since been
// retired or removed (review F6) or re-tagged to another type or intensity. Anything else keeps the row, so
// the plan survives a reload. An empty alternative is valid (Q6). Earlier rows are never touched.
export function todayRowAction({
  todayRow,
  surveyCompletedAt,
  todaySlot,
  restReason,
  videosById,
}: TodayRowActionInput): "create" | "rebuild" | "keep" {
  if (!todayRow) return "create";

  const matchesSlot = ({ type, intensity }: CatalogueSlot) =>
    type === todaySlot.type && intensity === todaySlot.intensity;
  const isUsable = (id: string) => {
    const video = videosById.get(id);
    return video !== undefined && video.is_active && matchesSlot(video);
  };

  const stale =
    Date.parse(surveyCompletedAt) > Date.parse(todayRow.generated_at) ||
    !matchesSlot(todayRow) ||
    todayRow.rest_reason !== restReason ||
    [todayRow.pick_video_id, todayRow.alt_1_video_id, todayRow.alt_2_video_id].some(
      (id) => id !== null && !isUsable(id),
    );
  return stale ? "rebuild" : "keep";
}

type ProfileRow = Pick<
  Tables<"profiles">,
  (typeof SURVEY_BLOCKING_FIELDS)[number] | "preferred_trainers" | "timezone" | "survey_completed_at"
>;

type CompleteProfile = SurveyAnswers & { timezone: string | null; survey_completed_at: string };

function completeProfile(profile: ProfileRow): CompleteProfile | null {
  const {
    goal,
    activity_last_month,
    cardio_experience,
    strength_experience,
    training_days,
    intense_days,
    session_minutes,
    impact_allowed,
    survey_completed_at,
  } = profile;
  if (
    survey_completed_at === null ||
    goal === null ||
    activity_last_month === null ||
    cardio_experience === null ||
    strength_experience === null ||
    training_days === null ||
    intense_days === null ||
    session_minutes === null ||
    impact_allowed === null
  ) {
    return null;
  }
  return {
    goal,
    activity_last_month,
    cardio_experience,
    strength_experience,
    training_days,
    intense_days,
    session_minutes,
    impact_allowed,
    preferred_trainers: profile.preferred_trainers ?? [NO_PREFERENCE],
    timezone: profile.timezone,
    survey_completed_at,
  };
}

type StoredVideos = Pick<DayProposalRow, "pick_video_id" | "alt_1_video_id" | "alt_2_video_id">;

type VideoWithTrainer = CatalogueVideo & { is_active: boolean; trainers: { display_name: string } | null };

function toProposal(video: VideoWithTrainer | undefined): TodayProposal | null {
  if (!video?.trainers) return null;
  return {
    id: video.id,
    title: video.title,
    url: video.url,
    duration_minutes: video.duration_minutes,
    trainer_display_name: video.trainers.display_name,
  };
}

// The stored videos in display order, or `null` when one of them cannot be shown.
function storedVideos(row: StoredVideos, byId: ReadonlyMap<string, VideoWithTrainer>): TodayProposal[] | null {
  const proposals: TodayProposal[] = [];
  for (const id of [row.pick_video_id, row.alt_1_video_id, row.alt_2_video_id]) {
    if (id === null) continue;
    const proposal = toProposal(byId.get(id));
    if (!proposal) return null;
    proposals.push(proposal);
  }
  return proposals;
}

interface PastRows {
  proposals: readonly DayProposalRow[];
  answers: readonly StoredAnswer[];
  ownWorkouts: readonly OwnWorkout[];
}

type WeekAnswers = Record<Weekday, DayAnswer | null>;

function toWeek(answers: WeekAnswers): TodayWeek {
  const week = {} as TodayWeek;
  for (const weekday of WEEKDAY_ORDER) {
    const answer = answers[weekday];
    week[weekday] = answer?.kind === "session" ? { kind: "session", slot: answer.slot } : null;
  }
  return week;
}

// This week as the recorded history reshapes it, and everything the dashboard derives from it.
function deriveWeek(profile: CompleteProfile, rows: PastRows, today: string) {
  const { sessions, declined, sessionDates } = recordedHistory({ ...rows, today });
  const planFor = (weekOf: string) =>
    weekPlan({ answers: profile, w: progressionWeek(sessionDates, weekOf), sessions, declined, weekOf });

  const answers = planFor(today);
  const week = toWeek(answers);

  // The first coming day with a session. Next week is planned only when this week has none left, so there is no
  // later session of this week to assume done.
  const next = (): NextSession | null => {
    const nextMonday = shiftDate(weekStart(today), 7);
    const comingDays = WEEKDAY_ORDER.slice(WEEKDAY_ORDER.indexOf(weekdayOf(today)) + 1);
    for (const [plan, days] of [
      [() => week, comingDays],
      [() => toWeek(planFor(nextMonday)), WEEKDAY_ORDER],
    ] as const) {
      const planned = plan();
      for (const weekday of days) {
        const session = planned[weekday];
        if (session) return { weekday, slot: session.slot };
      }
    }
    return null;
  };

  const surveyDate = localDate(new Date(profile.survey_completed_at), profile.timezone);
  const past: PastSessions = { kind: "loaded", ...pastSessions({ ...rows, week, today, surveyDate }) };
  const usual = weekTemplate(profile, progressionWeek(sessionDates, today));
  return { todayAnswer: answers[weekdayOf(today)], usualToday: usual[weekdayOf(today)], week, past, next };
}

// One call for the dashboard. Never throws: every failure, including an unexpected exception, is { kind: "error" }.
export async function getToday(supabase: SupabaseClient<Database>, userId: string, now: Date): Promise<TodayResult> {
  try {
    return await loadToday(supabase, userId, now);
  } catch {
    return { kind: "error" };
  }
}

async function loadToday(supabase: SupabaseClient<Database>, userId: string, now: Date): Promise<TodayResult> {
  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select(
      "goal, activity_last_month, cardio_experience, strength_experience, training_days, intense_days, session_minutes, impact_allowed, preferred_trainers, timezone, survey_completed_at",
    )
    .eq("id", userId)
    .single();
  if (profileError) return { kind: "error" };

  const profile = completeProfile(profileRow);
  if (!profile) return { kind: "survey_incomplete" };

  const date = localDate(now, profile.timezone);
  const isTrainingDay = profile.training_days.includes(weekdayOf(date));

  // A rest day never reads the catalogue.
  const [videosResult, rowsResult, answersResult, ownWorkoutsResult] = await Promise.all([
    isTrainingDay
      ? supabase
          .from("videos")
          .select(
            "id, trainer_id, title, url, duration_minutes, type, intensity, high_impact, is_active, trainers(display_name)",
          )
          .order("id")
      : null,
    supabase
      .from("day_proposals")
      .select("local_date, type, intensity, rest_reason, pick_video_id, alt_1_video_id, alt_2_video_id, generated_at")
      .eq("user_id", userId)
      .gte("local_date", shiftDate(date, -HISTORY_DAYS))
      .lte("local_date", date),
    readAnswers(supabase, userId, date),
    readOwnWorkouts(supabase, userId, date),
  ]);

  // Despite its types, the client gives no data and no error for an empty reply, so `null` is any read that failed.
  const rows: DayProposalRow[] | null = rowsResult.data;
  const answers: StoredAnswer[] | null = answersResult.data;
  const ownWorkouts: OwnWorkout[] | null = ownWorkoutsResult.data;

  // D8: with any of the three missing, the week cannot be derived.
  const derived =
    rows && answers && ownWorkouts ? deriveWeek(profile, { proposals: rows, answers, ownWorkouts }, date) : null;
  const base = { date, week: derived?.week ?? null, past: derived?.past ?? ({ kind: "unavailable" } as const) };

  // D5. It needs no videos, so nothing below can take it away.
  const loggedToday = ownWorkouts?.find((workout) => workout.local_date === date);
  if (loggedToday) {
    return { kind: "logged", ...base, slot: catalogueToSlot(loggedToday), next: derived?.next() ?? null };
  }

  if (!isTrainingDay) return { kind: "rest_day", ...base, next: derived?.next() ?? null };

  const videos: VideoWithTrainer[] | null | undefined = videosResult?.data;
  if (!videos || !rows) return { kind: "error" };
  const todayRow = rows.find((row) => row.local_date === date);
  const byId = new Map(videos.map((video) => [video.id, video]));

  if (!derived) {
    // D8: today's row stays only if nothing else that is known has made it outdated. Nothing is written.
    if (!todayRow) return { kind: "error" };
    const restReason = isRestReason(todayRow.rest_reason) ? todayRow.rest_reason : null;
    const action = todayRowAction({
      todayRow,
      surveyCompletedAt: profile.survey_completed_at,
      todaySlot: todayRow,
      restReason,
      videosById: byId,
    });
    if (action !== "keep") return { kind: "error" };
    return showDay(storedVideos(todayRow, byId), base, catalogueToSlot(todayRow), restReason, false);
  }

  const { todayAnswer, usualToday } = derived;
  if (!todayAnswer) return { kind: "error" };
  const restReason = todayAnswer.kind === "rest" ? todayAnswer.reason : null;
  const slot = todayAnswer.kind === "rest" ? todayAnswer.offer : todayAnswer.slot;
  const catalogueSlot = slotToCatalogue(slot);
  const action = todayRowAction({
    todayRow,
    surveyCompletedAt: profile.survey_completed_at,
    todaySlot: catalogueSlot,
    restReason,
    videosById: byId,
  });

  // A fresh row is rendered as read; only a write needs the read-back (review F2).
  let storedRow: StoredVideos | undefined = action === "keep" ? todayRow : undefined;

  if (!storedRow) {
    const { excludeVideoId, lastProposedOn } = proposalHistory(rows, date);
    const ranked = rankVideos({
      slot,
      videos: videos.filter((video) => video.is_active),
      impactAllowed: profile.impact_allowed,
      sessionMinutes: profile.session_minutes,
      preferredTrainers: profile.preferred_trainers,
      excludeVideoId,
      lastProposedOn,
    });
    // The catalogue coverage bar guarantees at least one candidate; fewer than three leaves alternatives empty.
    if (ranked.length === 0) return { kind: "error" };
    const [pick, ...alternatives] = ranked.slice(0, MAX_PROPOSALS).map((video) => video.id);

    const proposal = {
      ...catalogueSlot,
      rest_reason: restReason,
      pick_video_id: pick,
      alt_1_video_id: alternatives.at(0) ?? null,
      alt_2_video_id: alternatives.at(1) ?? null,
      generated_at: now.toISOString(),
    };

    // Two tabs may race: the insert ignores a duplicate and the guarded update is idempotent, so both
    // requests read back whichever row was stored.
    const { error: writeError } = todayRow
      ? await supabase
          .from("day_proposals")
          .update(proposal)
          .eq("user_id", userId)
          .eq("local_date", date)
          // Only the row this request read: a racing tab that rebuilt first leaves this update a no-op.
          .eq("generated_at", todayRow.generated_at)
      : await supabase
          .from("day_proposals")
          .upsert(
            { user_id: userId, local_date: date, ...proposal },
            { onConflict: "user_id,local_date", ignoreDuplicates: true },
          );
    if (writeError) return { kind: "error" };

    const { data: rereadRow, error: readError } = await supabase
      .from("day_proposals")
      .select("type, intensity, rest_reason, pick_video_id, alt_1_video_id, alt_2_video_id")
      .eq("user_id", userId)
      .eq("local_date", date)
      .single();
    if (readError) return { kind: "error" };
    // Another tab may have stored a row for a different answer, around a survey edit or a logged workout. Its videos must not
    // appear under this request's label; the next load repairs the row.
    if (
      rereadRow.type !== catalogueSlot.type ||
      rereadRow.intensity !== catalogueSlot.intensity ||
      rereadRow.rest_reason !== restReason
    ) {
      return { kind: "error" };
    }
    storedRow = rereadRow;
  }

  return showDay(storedVideos(storedRow, byId), base, slot, restReason, slot !== usualToday?.slot);
}

function showDay(
  videos: TodayProposal[] | null,
  base: Pick<Extract<TodayResult, { kind: "training_day" }>, "date" | "week" | "past">,
  slot: Slot,
  restReason: RestReason | null,
  adjusted: boolean,
): TodayResult {
  if (!videos) return { kind: "error" };
  if (restReason) return { kind: "advised_rest", ...base, reason: restReason, videos };
  const [pick, ...alternatives] = videos;
  return { kind: "training_day", ...base, slot, adjusted, pick, alternatives };
}
