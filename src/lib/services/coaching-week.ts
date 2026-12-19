import { previousDate, shiftDate, weekdayOf, weekStart } from "@/lib/services/local-date";
import { WEEKDAY_ORDER, type CatalogueVideo, type SurveyAnswers, type SurveyExperience, type Weekday } from "@/types";

// The rules of context/foundation/coaching-week-spec.md, ported from the reference implementation in
// scripts/week-check.mjs: template placement (T1-T4), intensity gates (G1, G2, G4, G5), the counterbalancing
// map (M1-M12) and the recompute (P2-P5, P7, P10).

type SlotType = "C" | "S";
type SlotIntensity = "L" | "M" | "I";

export type Slot = `${SlotType}-${SlotIntensity}`;

export type WeekSlot = { kind: "session"; slot: Slot } | null;

export type WeekTemplateAnswers = Pick<
  SurveyAnswers,
  "activity_last_month" | "cardio_experience" | "strength_experience" | "training_days" | "intense_days"
>;

export type CatalogueSlot = Pick<CatalogueVideo, "type" | "intensity">;

// The dashboard still uses this fixed week. It is replaced by progressionWeek in phase 4 of
// context/changes/week-reshaping/plan.md.
export const PROGRESSION_WEEK = 1;

const SLOT_TYPES: readonly SlotType[] = ["C", "S"];
const REGULAR_EXPERIENCE: readonly SurveyExperience[] = ["regular_under_6m", "regular_6m_plus"];

interface Gate {
  budget: number;
  capped: Record<SlotType, boolean>;
}

interface PlacedSlot {
  type: SlotType;
  intensity: SlotIntensity;
}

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
    capped: {
      C: answers.cardio_experience === "none" && w <= 4,
      S: answers.strength_experience === "none" && w <= 4,
    },
  };
}

// T1-T4: S-I and C-I on the intense days, S-M by the T3 ranking, C-M on the rest.
function placeTemplate(training: readonly number[], intense: readonly number[]): Map<number, PlacedSlot> {
  const [first, second] = intense;
  const assignments: [number, number][] =
    cdist(first, second) === 1
      ? [successor(first) === second ? [first, second] : [second, first]]
      : [
          [first, second],
          [second, first],
        ];
  let best: { strongDay: number; cardioDay: number; k: number; dist: number } | null = null;
  for (const [strongDay, cardioDay] of assignments) {
    for (const k of training) {
      if (intense.includes(k) || cdist(k, strongDay) < 2 || k === successor(cardioDay)) continue;
      const candidate = { strongDay, cardioDay, k, dist: cdist(k, strongDay) };
      const better =
        !best ||
        candidate.dist > best.dist ||
        (candidate.dist === best.dist &&
          (candidate.strongDay < best.strongDay || (candidate.strongDay === best.strongDay && candidate.k < best.k)));
      if (better) best = candidate;
    }
  }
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

function baseSlots(answers: WeekTemplateAnswers, w: number): Map<number, PlacedSlot> {
  const training = answers.training_days.map((day) => WEEKDAY_ORDER.indexOf(day));
  const intense = answers.intense_days.map((day) => WEEKDAY_ORDER.indexOf(day));
  if (intense.length !== 2) throw new Error(`expected two intense days, got ${answers.intense_days.join()}`);
  return applyGates(placeTemplate(training, intense), gateOf(answers, w));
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

export type DayAnswer = { kind: "session"; slot: Slot } | { kind: "rest"; reason: RestReason; offer: "C-L" };

// `planned`: the proposed session was done. `own`: a workout the person logged, on any day.
export interface RecordedSession {
  date: string;
  slot: Slot;
  origin: "planned" | "own";
}

export interface WeekPlanInput {
  answers: WeekTemplateAnswers;
  w: number;
  sessions: readonly RecordedSession[];
  // P10: days whose planned session the person said did not happen, and which hold no recorded session.
  declined: readonly string[];
  // Any date in the week to plan.
  weekOf: string;
}

interface HistorySession extends PlacedSlot {
  date: string;
  offPlan: boolean;
}

interface PlanContext {
  base: ReadonlyMap<number, PlacedSlot>;
  gate: Gate;
  declined: ReadonlySet<string>;
}

const INTENSITY_RANK: Record<SlotIntensity, number> = { L: 0, M: 1, I: 2 };

const weekdayIndex = (date: string) => WEEKDAY_ORDER.indexOf(weekdayOf(date));
const baseOn = (context: PlanContext, date: string) => context.base.get(weekdayIndex(date));

function parseSlot(slot: Slot): PlacedSlot {
  const [type, intensity] = slot.split("-") as [SlotType, SlotIntensity];
  return { type, intensity };
}

// An own workout on a planned day is that day's session. On any other day it is off-plan.
const isOffPlan = (context: PlanContext, { origin, date }: RecordedSession) =>
  origin === "own" && !baseOn(context, date);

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

function laterPlanned(context: PlanContext, date: string): string[] {
  const end = shiftDate(weekStart(date), 6);
  const days: string[] = [];
  for (let day = shiftDate(date, 1); day <= end; day = shiftDate(day, 1)) {
    if (baseOn(context, day)) days.push(day);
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
  const monday = weekStart(date);
  const earlierThisWeek = history.filter((session) => session.date >= monday && session.date < date);
  const on = (day: string, matches: (session: HistorySession) => boolean) =>
    history.some((session) => session.date === day && matches(session));
  const later = laterPlanned(context, date);

  const strengthBefore = earlierThisWeek.filter((session) => session.type === "S").length;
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

  const intenseLeft = context.gate.budget - earlierThisWeek.filter((session) => session.intensity === "I").length;
  const sameTypeIntenseYesterday = on(yesterday, (session) => session.type === type && session.intensity === "I");
  if (context.gate.capped[type] || intenseLeft <= 0 || sameTypeIntenseYesterday) cap("M"); // M10
  const intenseCardioLater = later.some((day) => {
    const slot = baseOn(context, day);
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
    const base = baseOn(context, date);
    if (date <= anchor || !base) continue;
    const answer = mapAnswer(context, history, date, base);
    plan.set(date, answer);
    if (answer.kind === "session") history.push({ date, ...parseSlot(answer.slot), offPlan: false });
  }
  return plan;
}

// The plan for one Mon-Sun week: for each weekday its answer, or null when it is not a planned day. A day's
// answer follows from the latest deviation strictly before it (P3), so a later session never changes it (P5).
export function weekPlan({ answers, w, sessions, declined, weekOf }: WeekPlanInput): Record<Weekday, DayAnswer | null> {
  const context: PlanContext = {
    base: baseSlots(answers, w),
    gate: gateOf(answers, w),
    declined: new Set(declined),
  };
  const recorded = sessions.map((session) => ({
    date: session.date,
    ...parseSlot(session.slot),
    offPlan: isOffPlan(context, session),
  }));

  const monday = weekStart(weekOf);
  const days = WEEKDAY_ORDER.map((_weekday, index) => shiftDate(monday, index));
  const plan = {} as Record<Weekday, DayAnswer | null>;
  let current = recompute(context, recorded, previousDate(monday), days); // P7

  for (const [index, date] of days.entries()) {
    const answer = current.get(date) ?? null;
    plan[WEEKDAY_ORDER[index]] = answer;
    // P2: a session that differs from the day's answer, or any session on a day without one.
    const deviates = sessions.some(
      (session) => session.date === date && (answer?.kind !== "session" || answer.slot !== session.slot),
    );
    if (deviates) current = recompute(context, recorded, date, days);
  }
  return plan;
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
