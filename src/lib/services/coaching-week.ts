import { previousDate, shiftDate, weekdayOf, weekStart } from "@/lib/services/local-date";
import {
  WEEKDAY_ORDER,
  intenseDayCount,
  type CatalogueVideo,
  type SurveyAnswers,
  type SurveyExperience,
  type Weekday,
} from "@/types";

// The rules of context/foundation/coaching-week-spec.md, ported from the reference implementation in
// scripts/week-check.mjs: template placement (T1-T4, T8, T9), intensity gates (G1, G2, G4, G5), light strength after
// intense cardio (T10), the counterbalancing map (M1-M12), the recompute (P2-P7, P10) and the recommendation for an
// unplanned day (U1-U6, U8). Weeks of three, four and five training days.

type SlotType = "C" | "S";
type SlotIntensity = "L" | "M" | "I";

export type Slot = `${SlotType}-${SlotIntensity}`;

export type WeekSlot = { kind: "session"; slot: Slot } | null;

export type WeekTemplateAnswers = Pick<
  SurveyAnswers,
  "activity_last_month" | "cardio_experience" | "strength_experience" | "training_days" | "intense_days"
>;

export type CatalogueSlot = Pick<CatalogueVideo, "type" | "intensity">;

const SLOT_TYPES: readonly SlotType[] = ["C", "S"];
const REGULAR_EXPERIENCE: readonly SurveyExperience[] = ["regular_under_6m", "regular_6m_plus"];

interface Gate {
  budget: number;
  // The first two weeks of a person who is not regularly active.
  gateWeek: boolean;
  capped: Record<SlotType, boolean>;
}

interface PlacedSlot {
  type: SlotType;
  intensity: SlotIntensity;
}

const FULL_WEEK = 5;
const FOUR_DAYS = 4;
const THREE_DAYS = 3;

const cdist = (a: number, b: number) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b));
const successor = (index: number) => (index + 1) % 7;

// G1 regular-activity gate, G2 experience caps, G4 weekly I budget.
function gateOf(answers: WeekTemplateAnswers, w: number): Gate {
  const regular =
    ["3_4", "5_plus"].includes(answers.activity_last_month) &&
    (REGULAR_EXPERIENCE.includes(answers.cardio_experience) ||
      REGULAR_EXPERIENCE.includes(answers.strength_experience));
  let budget = 2;
  if (!regular) budget = w <= 2 ? 0 : w <= 4 ? 1 : 2;
  return {
    budget,
    gateWeek: !regular && w <= 2,
    capped: {
      C: answers.cardio_experience === "none" && w <= 4,
      S: answers.strength_experience === "none" && w <= 4,
    },
  };
}

// T9: two strength sessions and one cardio session. The single intense day is cardio when both other days can hold
// strength; otherwise it is strength, and the day furthest from it holds the other strength session.
function placeThreeDays(training: readonly number[], intenseDay: number): Map<number, PlacedSlot> {
  const others = training.filter((day) => day !== intenseDay);
  const [a, b] = others;
  const intenseCardio = new Map<number, PlacedSlot>([
    [intenseDay, { type: "C", intensity: "I" }],
    [a, { type: "S", intensity: "M" }],
    [b, { type: "S", intensity: "M" }],
  ]);
  if (cdist(a, b) >= 2 && !others.includes(successor(intenseDay))) return intenseCardio;
  const strengthDay = others
    .filter((day) => cdist(day, intenseDay) >= 2)
    .sort((x, y) => cdist(y, intenseDay) - cdist(x, intenseDay) || x - y)
    .at(0);
  // Three days in a row with the middle one intense. T10 makes the strength session after it light.
  if (strengthDay === undefined) return intenseCardio;
  const slots = new Map<number, PlacedSlot>(others.map((day) => [day, { type: "C", intensity: "M" }]));
  slots.set(intenseDay, { type: "S", intensity: "I" });
  slots.set(strengthDay, { type: "S", intensity: "M" });
  return slots;
}

// T1-T4, T8: S-I and C-I on the intense days, S-M by the T3 ranking, C-M on the rest. T9 places three days.
function placeTemplate(training: readonly number[], intense: readonly number[]): Map<number, PlacedSlot> {
  if (training.length === THREE_DAYS) return placeThreeDays(training, intense[0]);
  const [first, second] = intense;
  const assignments: [number, number][] =
    cdist(first, second) === 1
      ? [successor(first) === second ? [first, second] : [second, first]]
      : [
          [first, second],
          [second, first],
        ];
  const pick = (allowAfterCardio: boolean) => {
    let best: { strongDay: number; cardioDay: number; k: number; dist: number } | null = null;
    for (const [strongDay, cardioDay] of assignments) {
      for (const k of training) {
        if (intense.includes(k) || cdist(k, strongDay) < 2) continue;
        if (k === successor(cardioDay) && !allowAfterCardio) continue;
        const candidate = { strongDay, cardioDay, k, dist: cdist(k, strongDay) };
        const better =
          !best ||
          candidate.dist > best.dist ||
          (candidate.dist === best.dist &&
            (candidate.strongDay < best.strongDay || (candidate.strongDay === best.strongDay && candidate.k < best.k)));
        if (better) best = candidate;
      }
    }
    return best;
  };
  // T8: only a four-day week may put strength on the day after C-I, and only when nothing else fits.
  const best = pick(false) ?? (training.length === FOUR_DAYS ? pick(true) : null);
  if (!best) throw new Error(`no S-M candidate for training ${training.join()} intense ${intense.join()}`);
  const slots = new Map<number, PlacedSlot>(training.map((day) => [day, { type: "C", intensity: "M" }]));
  slots.set(best.strongDay, { type: "S", intensity: "I" });
  slots.set(best.cardioDay, { type: "C", intensity: "I" });
  slots.set(best.k, { type: "S", intensity: "M" });
  return slots;
}

// G5: keep the first B uncapped I slots in C-then-S order, demote every other I to M.
function applyGates(base: Map<number, PlacedSlot>, gate: Gate): Map<number, PlacedSlot> {
  const survivors: number[] = [];
  for (const type of SLOT_TYPES) {
    if (gate.capped[type]) continue;
    for (const [day, slot] of base) {
      if (slot.type === type && slot.intensity === "I") survivors.push(day);
    }
  }
  const keep = new Set(survivors.slice(0, gate.budget));
  const gated = new Map<number, PlacedSlot>();
  for (const [day, slot] of base) {
    gated.set(day, slot.intensity === "I" && !keep.has(day) ? { type: slot.type, intensity: "M" } : slot);
  }
  return gated;
}

// T10: in a shorter week, strength on the day after a C-I that survived the gates is light.
function lightenAfterCardio(base: Map<number, PlacedSlot>): Map<number, PlacedSlot> {
  const lightened = new Map(base);
  for (const [day, slot] of base) {
    const next = successor(day);
    if (slot.type === "C" && slot.intensity === "I" && base.get(next)?.type === "S") {
      lightened.set(next, { type: "S", intensity: "L" });
    }
  }
  return lightened;
}

function baseSlots(answers: WeekTemplateAnswers, w: number): Map<number, PlacedSlot> {
  const training = answers.training_days.map((day) => WEEKDAY_ORDER.indexOf(day));
  const intense = answers.intense_days.map((day) => WEEKDAY_ORDER.indexOf(day));
  if (training.length < THREE_DAYS || training.length > FULL_WEEK) {
    throw new Error(`expected three to five training days, got ${answers.training_days.join()}`);
  }
  const intenseCount = intenseDayCount(training.length);
  if (intense.length !== intenseCount) {
    throw new Error(`expected ${intenseCount} intense days, got ${answers.intense_days.join()}`);
  }
  const base = applyGates(placeTemplate(training, intense), gateOf(answers, w));
  return training.length < FULL_WEEK ? lightenAfterCardio(base) : base;
}

export function weekTemplate(answers: WeekTemplateAnswers, w: number): Record<Weekday, WeekSlot> {
  const slots = baseSlots(answers, w);
  const week = {} as Record<Weekday, WeekSlot>;
  for (const [index, weekday] of WEEKDAY_ORDER.entries()) {
    const slot = slots.get(index);
    week[weekday] = slot ? { kind: "session", slot: `${slot.type}-${slot.intensity}` } : null;
  }
  return week;
}

// Progression week w (D7): 1 + the Mon-Sun weeks before today's week that hold at least one session.
export function progressionWeek(sessionDates: readonly string[], today: string): number {
  const thisWeek = weekStart(today);
  return 1 + new Set(sessionDates.map(weekStart).filter((week) => week < thisWeek)).size;
}

export type RestReason = "off_plan_run_intense" | "off_plan_run_long";

export function isRestReason(value: string | null): value is RestReason {
  return value === "off_plan_run_intense" || value === "off_plan_run_long";
}

export type DayAnswer = { kind: "session"; slot: Slot } | { kind: "rest"; reason: RestReason; offer: "C-L" };

// `planned`: the proposed session was done. `own`: a workout the person logged, on any day. `one_off`: an extra
// session on an unplanned day. `moved`: the session of the later planned day `movedFrom`, taken on an unplanned day.
export type RecordedSession = { date: string; slot: Slot } & (
  { origin: "planned" | "own" | "one_off" } | { origin: "moved"; movedFrom: string }
);

export interface WeekPlanInput {
  answers: WeekTemplateAnswers;
  w: number;
  sessions: readonly RecordedSession[];
  // P10: days whose planned session the person said did not happen, and which hold no recorded session.
  declined: readonly string[];
  // Any date in the week to plan.
  weekOf: string;
}

// A session as far as P6 is concerned: its date, and the day it releases if it was moved.
interface ReleasingSession {
  date: string;
  movedFrom?: string;
}

interface HistorySession extends PlacedSlot, ReleasingSession {
  offPlan: boolean;
}

interface PlanContext {
  base: ReadonlyMap<number, PlacedSlot>;
  gate: Gate;
  declined: ReadonlySet<string>;
}

const INTENSITY_RANK: Record<SlotIntensity, number> = { L: 0, M: 1, I: 2 };

const weekdayIndex = (date: string) => WEEKDAY_ORDER.indexOf(weekdayOf(date));

// The base slot of a planned day. Undefined on an unplanned day: a weekday outside training_days, or a day that a
// moved session released (P6).
function plannedSlot(
  context: PlanContext,
  sessions: readonly ReleasingSession[],
  date: string,
): PlacedSlot | undefined {
  const released = sessions.some((session) => session.movedFrom === date && session.date <= date);
  return released ? undefined : context.base.get(weekdayIndex(date));
}

function parseSlot(slot: Slot): PlacedSlot {
  const [type, intensity] = slot.split("-") as [SlotType, SlotIntensity];
  return { type, intensity };
}

// A moved or one-off session is always off-plan. An own workout on a planned day is that day's session; on any other
// day it is off-plan.
const isOffPlan = (context: PlanContext, sessions: readonly RecordedSession[], { origin, date }: RecordedSession) =>
  origin === "moved" || origin === "one_off" || (origin === "own" && !plannedSlot(context, sessions, date));

// The unbroken block of days ending the day before `date`, each holding a session and none declined (P10).
// Returns the sessions of each day, so its length is the length in days.
function runEnding(
  context: PlanContext,
  history: readonly HistorySession[],
  date: string,
  counts: (onDay: readonly HistorySession[]) => boolean,
): HistorySession[][] {
  const days: HistorySession[][] = [];
  for (let day = previousDate(date); !context.declined.has(day); day = previousDate(day)) {
    const onDay = history.filter((session) => session.date === day);
    if (onDay.length === 0 || !counts(onDay)) break;
    days.push(onDay);
  }
  return days;
}

function laterPlanned(context: PlanContext, history: readonly HistorySession[], date: string): string[] {
  const end = shiftDate(weekStart(date), 6);
  const days: string[] = [];
  for (let day = shiftDate(date, 1); day <= end; day = shiftDate(day, 1)) {
    if (plannedSlot(context, history, day)) days.push(day);
  }
  return days;
}

// cap_S: how many strength sessions still fit after `date` without two on consecutive days.
function strengthCapacity(later: readonly string[]): number {
  let count = 0;
  let last: string | null = null;
  for (const day of later) {
    if (last !== null && day === shiftDate(last, 1)) continue;
    count += 1;
    last = day;
  }
  return count;
}

// The sessions of the date's Mon-Sun week before that date.
function earlierInWeek(history: readonly HistorySession[], date: string): HistorySession[] {
  const monday = weekStart(date);
  return history.filter((session) => session.date >= monday && session.date < date);
}

const strengthCount = (sessions: readonly HistorySession[]) =>
  sessions.filter((session) => session.type === "S").length;

// rb(d): the part of the week's intense budget that the sessions before the day have left.
const intenseBudgetLeft = (context: PlanContext, earlierThisWeek: readonly HistorySession[]) =>
  context.gate.budget - earlierThisWeek.filter((session) => session.intensity === "I").length;

// M1-M12 for one planned day, from its base slot and the sessions before it.
function mapAnswer(
  context: PlanContext,
  history: readonly HistorySession[],
  date: string,
  base: PlacedSlot,
): DayAnswer {
  const run = runEnding(context, history, date, () => true);
  const runOffPlan = run.flat().some((session) => session.offPlan);
  const runIntense = run.flat().some((session) => session.intensity === "I");
  if (runOffPlan && runIntense && run.length >= 3) {
    return { kind: "rest", reason: "off_plan_run_intense", offer: "C-L" }; // M1
  }
  if (runOffPlan && run.length >= 4) return { kind: "rest", reason: "off_plan_run_long", offer: "C-L" }; // M2

  const yesterday = previousDate(date);
  const dayBefore = previousDate(yesterday);
  const earlierThisWeek = earlierInWeek(history, date);
  const on = (day: string, matches: (session: HistorySession) => boolean) =>
    history.some((session) => session.date === day && matches(session));
  const later = laterPlanned(context, history, date);

  const strengthBefore = strengthCount(earlierThisWeek);
  const strengthYesterday = on(yesterday, (session) => session.type === "S");

  let type = base.type;
  if (type === "S") {
    if (strengthYesterday || strengthBefore >= 2) type = "C"; // M3, M4
  } else if (strengthBefore < 2 && !strengthYesterday) {
    const streak = runEnding(context, history, date, (onDay) => onDay.every((session) => session.type === "C"));
    const streakOffPlan = streak.flat().some((session) => session.offPlan);
    if (streak.length >= 3 && streakOffPlan) type = "S"; // M5
    if (strengthCapacity(later) < 2 - strengthBefore) type = "S"; // M6
  }

  let intensity = base.intensity;
  const cap = (ceiling: SlotIntensity) => {
    if (INTENSITY_RANK[intensity] > INTENSITY_RANK[ceiling]) intensity = ceiling;
  };
  if (type === "S" && on(yesterday, (session) => session.type === "C" && session.intensity === "I")) cap("L"); // M7
  if (strengthYesterday && on(dayBefore, (session) => session.type === "S")) cap("M"); // M8
  if (runOffPlan && runIntense && run.length >= 2) cap("L"); // M9

  const intenseLeft = intenseBudgetLeft(context, earlierThisWeek);
  const sameTypeIntenseYesterday = on(yesterday, (session) => session.type === type && session.intensity === "I");
  if (context.gate.capped[type] || intenseLeft <= 0 || sameTypeIntenseYesterday) cap("M"); // M10
  const intenseCardioLater = later.some((day) => {
    const slot = plannedSlot(context, history, day);
    return slot?.type === "C" && slot.intensity === "I";
  });
  if (type === "S" && intenseLeft === 1 && intenseCardioLater) cap("M"); // M11

  return { kind: "session", slot: `${type}-${intensity}` };
}

// P4: from the sessions up to the anchor, answer each later planned day and assume every answer done.
function recompute(
  context: PlanContext,
  recorded: readonly HistorySession[],
  anchor: string,
  days: readonly string[],
): Map<string, DayAnswer> {
  const history = recorded.filter((session) => session.date <= anchor);
  const plan = new Map<string, DayAnswer>();
  for (const date of days) {
    const base = plannedSlot(context, history, date);
    if (date <= anchor || !base) continue;
    const answer = mapAnswer(context, history, date, base);
    plan.set(date, answer);
    if (answer.kind === "session") history.push({ date, ...parseSlot(answer.slot), offPlan: false });
  }
  return plan;
}

function planContext({ answers, w, declined }: Pick<WeekPlanInput, "answers" | "w" | "declined">): PlanContext {
  return { base: baseSlots(answers, w), gate: gateOf(answers, w), declined: new Set(declined) };
}

function toHistory(context: PlanContext, sessions: readonly RecordedSession[]): HistorySession[] {
  return sessions.map((session) => ({
    date: session.date,
    ...parseSlot(session.slot),
    offPlan: isOffPlan(context, sessions, session),
    movedFrom: session.origin === "moved" ? session.movedFrom : undefined,
  }));
}

// The plan for one Mon-Sun week: for each weekday its answer, or null when it is not a planned day. A day's
// answer follows from the latest deviation strictly before it (P3), so a later session never changes it (P5).
export function weekPlan(input: WeekPlanInput): Record<Weekday, DayAnswer | null> {
  const { sessions, weekOf } = input;
  const context = planContext(input);
  const recorded = toHistory(context, sessions);

  const monday = weekStart(weekOf);
  const days = WEEKDAY_ORDER.map((_weekday, index) => shiftDate(monday, index));
  const plan = {} as Record<Weekday, DayAnswer | null>;
  let current = recompute(context, recorded, previousDate(monday), days); // P7

  for (const [index, date] of days.entries()) {
    const answer = current.get(date) ?? null;
    plan[WEEKDAY_ORDER[index]] = answer;
    // P2: a session that differs from the day's answer, or any session on a day without one. A moved or one-off
    // session always deviates (P6), also when its weekday has become a training day since.
    const deviates = sessions.some(
      (session) =>
        session.date === date &&
        (session.origin === "moved" ||
          session.origin === "one_off" ||
          answer?.kind !== "session" ||
          answer.slot !== session.slot),
    );
    if (deviates) current = recompute(context, recorded, date, days);
  }
  return plan;
}

// Why rest is recommended on an unplanned day. Never stored, unlike RestReason.
export type UnplannedRestReason = "after_intense" | "run_before_today" | "gate_week_recovery" | "weekly_cap";

export type MoveOffer =
  | { kind: "available"; from: string; slot: Slot }
  // `none_left`: no later planned day of the week has a session. `none_legal`: H1-H3 rule out all of them today.
  | { kind: "unavailable"; reason: "none_left" | "none_legal" };

export interface DayPaths {
  highlight: { path: "move" | "one_off" } | { path: "rest"; reason: UnplannedRestReason };
  // The one session U4 selects, whatever is highlighted (U7).
  move: MoveOffer;
  oneOffSlot: "C-L" | "C-M";
}

export type DayPathsInput = Omit<WeekPlanInput, "weekOf"> & { today: string };

const WEEKLY_SESSION_CAP = 6;

// U1-U6, U8: the three paths for today, which the caller knows to be an unplanned day. Only sessions before today count.
export function dayPaths({ answers, w, sessions, declined, today }: DayPathsInput): DayPaths {
  const context = planContext({ answers, w, declined });
  const before = sessions.filter((session) => session.date < today);
  const history = toHistory(context, before);
  const earlierThisWeek = earlierInWeek(history, today);
  const yesterday = history.filter((session) => session.date === previousDate(today));

  const plan = weekPlan({ answers, w, sessions: before, declined, weekOf: today });
  const later = WEEKDAY_ORDER.slice(weekdayIndex(today) + 1).flatMap((weekday, index) => {
    const answer = plan[weekday];
    return answer?.kind === "session" ? [{ from: shiftDate(today, index + 1), slot: answer.slot }] : [];
  });

  // U3: H1, then H2 and H3 for an intense session.
  const isLegal = (slot: Slot) => {
    const { type, intensity } = parseSlot(slot);
    if (type === "S" && strengthCount(yesterday) > 0) return false;
    if (intensity !== "I") return true;
    return (
      !yesterday.some((session) => session.type === type && session.intensity === "I") &&
      intenseBudgetLeft(context, earlierThisWeek) >= 1
    );
  };
  const candidates = later.filter(({ slot }) => isLegal(slot));

  // U4: the nearest session of the type the week lacks, else the nearest of any type.
  const corrective: SlotType = strengthCount(earlierThisWeek) < 2 ? "S" : "C";
  const selected = candidates.find(({ slot }) => parseSlot(slot).type === corrective) ?? candidates.at(0);
  const move: MoveOffer = selected
    ? { kind: "available", ...selected }
    : { kind: "unavailable", reason: later.length === 0 ? "none_left" : "none_legal" };

  // U8: a session still ahead takes up room in a shorter week, so that the app never makes it grow.
  const hasRoom =
    answers.training_days.length === FULL_WEEK
      ? earlierThisWeek.length < WEEKLY_SESSION_CAP
      : earlierThisWeek.length + later.length < answers.training_days.length;

  const highlight = (): DayPaths["highlight"] => {
    // U2
    if (yesterday.some((session) => session.intensity === "I")) return { path: "rest", reason: "after_intense" };
    if (runEnding(context, history, today, () => true).length >= 3) return { path: "rest", reason: "run_before_today" };
    if (context.gate.gateWeek && yesterday.length > 0) return { path: "rest", reason: "gate_week_recovery" };
    if (selected) return { path: "move" };
    if (hasRoom) return { path: "one_off" }; // U5
    return { path: "rest", reason: "weekly_cap" }; // U6
  };

  return { highlight: highlight(), move, oneOffSlot: yesterday.length > 0 ? "C-L" : "C-M" };
}

const CATALOGUE_TYPE = { C: "cardio", S: "strength" } as const satisfies Record<SlotType, CatalogueSlot["type"]>;
const CATALOGUE_INTENSITY = { L: "light", M: "moderate", I: "intense" } as const satisfies Record<
  SlotIntensity,
  CatalogueSlot["intensity"]
>;

export function slotToCatalogue(slot: Slot): CatalogueSlot {
  const { type, intensity } = parseSlot(slot);
  return { type: CATALOGUE_TYPE[type], intensity: CATALOGUE_INTENSITY[intensity] };
}

const SLOT_TYPE = { cardio: "C", strength: "S" } as const satisfies Record<CatalogueSlot["type"], SlotType>;
const SLOT_INTENSITY = { light: "L", moderate: "M", intense: "I" } as const satisfies Record<
  CatalogueSlot["intensity"],
  SlotIntensity
>;

// The inverse of slotToCatalogue.
export function catalogueToSlot({ type, intensity }: CatalogueSlot): Slot {
  return `${SLOT_TYPE[type]}-${SLOT_INTENSITY[intensity]}`;
}
