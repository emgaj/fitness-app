import { WEEKDAY_ORDER, type CatalogueVideo, type SurveyAnswers, type SurveyExperience, type Weekday } from "@/types";

// Template placement (T1-T4) and intensity gates (G1, G2, G4, G5) of context/foundation/coaching-week-spec.md,
// ported from the reference implementation in scripts/week-check.mjs (placeTemplate, gateOf, applyGates).

type SlotType = "C" | "S";
type SlotIntensity = "L" | "M" | "I";

export type Slot = `${SlotType}-${SlotIntensity}`;

export type WeekSlot = { kind: "session"; slot: Slot } | null;

export type WeekTemplateAnswers = Pick<
  SurveyAnswers,
  "activity_last_month" | "cardio_experience" | "strength_experience" | "training_days" | "intense_days"
>;

export type CatalogueSlot = Pick<CatalogueVideo, "type" | "intensity">;

// Progression week w (D7): 1 + the earlier Mon-Sun weeks with a recorded session. Sessions are recorded in
// session_confirmations, but nothing computes the week from them until S-04, so every person is in week 1 for now.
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

export function weekTemplate(answers: WeekTemplateAnswers, w: number): Record<Weekday, WeekSlot> {
  const training = answers.training_days.map((day) => WEEKDAY_ORDER.indexOf(day));
  const intense = answers.intense_days.map((day) => WEEKDAY_ORDER.indexOf(day));
  if (intense.length !== 2) throw new Error(`expected two intense days, got ${answers.intense_days.join()}`);
  const slots = applyGates(placeTemplate(training, intense), gateOf(answers, w));

  const week = {} as Record<Weekday, WeekSlot>;
  for (const [index, weekday] of WEEKDAY_ORDER.entries()) {
    const slot = slots.get(index);
    week[weekday] = slot ? { kind: "session", slot: `${slot.type}-${slot.intensity}` } : null;
  }
  return week;
}

const CATALOGUE_TYPE = { C: "cardio", S: "strength" } as const satisfies Record<SlotType, CatalogueSlot["type"]>;
const CATALOGUE_INTENSITY = { L: "light", M: "moderate", I: "intense" } as const satisfies Record<
  SlotIntensity,
  CatalogueSlot["intensity"]
>;

export function slotToCatalogue(slot: Slot): CatalogueSlot {
  const [type, intensity] = slot.split("-") as [SlotType, SlotIntensity];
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
