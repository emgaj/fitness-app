import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/db/database.types";
import {
  PROGRESSION_WEEK,
  slotToCatalogue,
  weekTemplate,
  type CatalogueSlot,
  type Slot,
} from "@/lib/services/coaching-week";
import {
  pastSessions,
  readRecentAnswers,
  readRecentProposals,
  type ProposedDay,
  type StoredAnswer,
} from "@/lib/services/session-confirmation";
import {
  NO_PREFERENCE,
  SURVEY_BLOCKING_FIELDS,
  WEEKDAY_ORDER,
  type CatalogueVideo,
  type PastSessions,
  type SurveyAnswers,
  type SurveySessionMinutes,
  type TodayProposal,
  type TodayResult,
  type TodayWeek,
  type Weekday,
} from "@/types";

// "Today" is the person's local calendar date (plan Q2). Profiles saved before the survey captured a zone,
// or with a zone this runtime does not know, use this one.
export const FALLBACK_TIMEZONE = "Europe/Warsaw";

// Recently proposed videos rank lower (plan Q6, key 3); only this many days of rows are read.
export const HISTORY_DAYS = 28;

const MAX_PROPOSALS = 3;
// Mirrors the length check on public.profiles.timezone, so a value that passes here never fails the save.
const MAX_TIMEZONE_LENGTH = 64;
const DAY_MS = 24 * 60 * 60 * 1000;

// Minutes per session_minutes answer; `60_plus` has no limit (video-catalogue-rubric.md §Duration).
const SESSION_LIMIT: Record<SurveySessionMinutes, number> = {
  "20": 20,
  "30": 30,
  "45": 45,
  "60_plus": Number.POSITIVE_INFINITY,
};

export function isValidTimezone(value: string): boolean {
  if (value.length === 0 || value.length > MAX_TIMEZONE_LENGTH) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function localDate(now: Date, timezone: string | null): string {
  const timeZone = timezone !== null && isValidTimezone(timezone) ? timezone : FALLBACK_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// ISO dates are calendar dates, so they are read and shifted in UTC to stay clear of DST.
function parseIsoDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

export function shiftDate(isoDate: string, days: number): string {
  return new Date(parseIsoDate(isoDate).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function weekdayOf(isoDate: string): Weekday {
  // getUTCDay counts from Sunday; WEEKDAY_ORDER starts on Monday.
  return WEEKDAY_ORDER[(parseIsoDate(isoDate).getUTCDay() + 6) % 7];
}

export function previousDate(isoDate: string): string {
  return shiftDate(isoDate, -1);
}

export type DayProposalRow = Pick<
  Tables<"day_proposals">,
  "local_date" | "type" | "intensity" | "pick_video_id" | "alt_1_video_id" | "alt_2_video_id" | "generated_at"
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
  // The whole catalogue, retired videos included.
  videosById: ReadonlyMap<string, CatalogueSlot & { is_active: boolean }>;
}

// Q1: the first open of the day creates the row. Q10: a survey saved later than the row was generated rebuilds
// it. So does a stored slot that no longer matches today's slot (review F1: once the progression week or the
// template changes, the slot line and the videos must not disagree), or a stored video that has since been
// retired or removed (review F6) or re-tagged to another type or intensity. Anything else keeps the row, so
// the plan survives a reload. An empty alternative is valid (Q6). Earlier rows are never touched.
export function todayRowAction({
  todayRow,
  surveyCompletedAt,
  todaySlot,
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

function nextPlanned(week: TodayWeek, date: string): { weekday: Weekday; slot: Slot } | null {
  for (let offset = 1; offset < 7; offset += 1) {
    const weekday = weekdayOf(shiftDate(date, offset));
    const planned = week[weekday];
    if (planned) return { weekday, slot: planned.slot };
  }
  return null;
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
  const week = weekTemplate(profile, PROGRESSION_WEEK);
  const todaySlot = week[weekdayOf(date)];

  // `null` is a read that failed or gave an empty reply: the past is then unavailable, and today's answer stays.
  const toPast = (proposals: ProposedDay[] | null, answers: StoredAnswer[] | null): PastSessions => {
    if (!proposals || !answers) return { kind: "unavailable" };
    const surveyDate = localDate(new Date(profile.survey_completed_at), profile.timezone);
    return { kind: "loaded", ...pastSessions({ proposals, answers, week, today: date, surveyDate }) };
  };

  if (!todaySlot) {
    const next = nextPlanned(week, date);
    if (!next) return { kind: "error" };
    const [proposalsResult, answersResult] = await Promise.all([
      readRecentProposals(supabase, userId, date),
      readRecentAnswers(supabase, userId, date),
    ]);
    return { kind: "rest_day", date, next, week, past: toPast(proposalsResult.data, answersResult.data) };
  }

  const [videosResult, rowsResult, answersResult] = await Promise.all([
    supabase
      .from("videos")
      .select(
        "id, trainer_id, title, url, duration_minutes, type, intensity, high_impact, is_active, trainers(display_name)",
      )
      .order("id"),
    supabase
      .from("day_proposals")
      .select("local_date, type, intensity, pick_video_id, alt_1_video_id, alt_2_video_id, generated_at")
      .eq("user_id", userId)
      .gte("local_date", shiftDate(date, -HISTORY_DAYS))
      .lte("local_date", date),
    readRecentAnswers(supabase, userId, date),
  ]);
  if (videosResult.error || rowsResult.error) return { kind: "error" };

  const videos: VideoWithTrainer[] = videosResult.data;
  const rows = rowsResult.data;
  const todayRow = rows.find((row) => row.local_date === date);
  const byId = new Map(videos.map((video) => [video.id, video]));
  const catalogueSlot = slotToCatalogue(todaySlot.slot);
  const action = todayRowAction({
    todayRow,
    surveyCompletedAt: profile.survey_completed_at,
    todaySlot: catalogueSlot,
    videosById: byId,
  });

  // A fresh row is rendered as read; only a write needs the read-back (review F2).
  let storedRow: Pick<DayProposalRow, "pick_video_id" | "alt_1_video_id" | "alt_2_video_id"> | undefined =
    action === "keep" ? todayRow : undefined;

  if (!storedRow) {
    const { excludeVideoId, lastProposedOn } = proposalHistory(rows, date);
    const ranked = rankVideos({
      slot: todaySlot.slot,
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
      .select("type, intensity, pick_video_id, alt_1_video_id, alt_2_video_id")
      .eq("user_id", userId)
      .eq("local_date", date)
      .single();
    if (readError) return { kind: "error" };
    // Another tab may have stored a row for a different slot around a survey edit. Its videos must not appear
    // under this request's label; the next load repairs the row.
    if (rereadRow.type !== catalogueSlot.type || rereadRow.intensity !== catalogueSlot.intensity) {
      return { kind: "error" };
    }
    storedRow = rereadRow;
  }

  const pick = toProposal(byId.get(storedRow.pick_video_id));
  if (!pick) return { kind: "error" };

  const alternatives: TodayProposal[] = [];
  for (const id of [storedRow.alt_1_video_id, storedRow.alt_2_video_id]) {
    if (id === null) continue;
    const alternative = toProposal(byId.get(id));
    if (!alternative) return { kind: "error" };
    alternatives.push(alternative);
  }

  const past = toPast(rows, answersResult.data);
  return { kind: "training_day", date, slot: todaySlot.slot, pick, alternatives, week, past };
}
