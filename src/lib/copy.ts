import { slotToCatalogue, type Slot } from "@/lib/services/coaching-week";
import type { Weekday } from "@/types";

// Approved display strings shared by the survey and the dashboard (context/changes/todays-pick/plan.md, Approved copy).

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const TYPE_LABELS = { cardio: "Cardio", strength: "Strength" } as const;

// `Cardio · moderate`
export function slotLine(slot: Slot): string {
  const { type, intensity } = slotToCatalogue(slot);
  return `${TYPE_LABELS[type]} · ${intensity}`;
}
