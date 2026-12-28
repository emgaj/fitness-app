import type { SurveyAnswers } from "./survey";

// The dates and names that the dashboard's calendar shows for a person whose today is not Warsaw's. Worked out from the
// date in the browser's zone, the zone the survey sends.

// As the survey sends them, from Monday, and as the calendar and the form heading show them.
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const now = new Date();
const weekdayIn = (timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now).toLowerCase();

// As in main-path.spec.ts: the browser gets a zone where it is another day than in Europe/Warsaw, the app's fallback.
// A day link built in the wrong zone then points at another date.
const fallbackToday = weekdayIn("Europe/Warsaw");
export const timezoneId =
  ["Pacific/Kiritimati", "Pacific/Pago_Pago"].find((zone) => weekdayIn(zone) !== fallbackToday) ?? "Pacific/Kiritimati";
const today = weekdayIn(timezoneId);
export const todayIndex = WEEKDAYS.indexOf(today);

// The person's local date (YYYY-MM-DD), and yesterday's, worked out on the calendar date alone.
const todayDate = new Intl.DateTimeFormat("en-CA", { timeZone: timezoneId }).format(now);
const yesterdayAt = new Date(Date.parse(`${todayDate}T00:00:00Z`) - 24 * 60 * 60 * 1000);
export const yesterdayDate = yesterdayAt.toISOString().slice(0, 10);
// getUTCDay counts from Sunday; WEEKDAYS from Monday.
const yesterdayIndex = (yesterdayAt.getUTCDay() + 6) % 7;
// Only on a Monday is yesterday in last week.
const yesterdayInLastWeek = todayIndex === 0;

// A day link's name starts with its short weekday; last week's add ", last week" for screen readers. On a Monday this
// week's Sunday has the same short name, so a this-week name must not go on with ", last week". The browser puts a space
// before the comma, because the hidden words are a box of their own.
export const dayLinkName = (label: string, inLastWeek: boolean) =>
  new RegExp(`^${label}${inLastWeek ? "\\s*, last week" : "(?!\\s*, last week)"}\\b`);
export const yesterdayName = dayLinkName(LABELS[yesterdayIndex], yesterdayInLastWeek);
export const yesterdayHeading = yesterdayInLastWeek ? `${NAMES[yesterdayIndex]}, last week` : NAMES[yesterdayIndex];

// Today trains and Warsaw's day does not.
const [second, third, fourth, fifth] = WEEKDAYS.filter((day) => day !== today && day !== fallbackToday);
export const todayTrains: SurveyAnswers = {
  goal: "weight_loss",
  activity_last_month: "3_4",
  cardio_experience: "regular_under_6m",
  strength_experience: "regular_6m_plus",
  training_days: [today, second, third, fourth, fifth],
  intense_days: [second, fourth],
  session_minutes: "45",
  impact_allowed: "false",
  timezone: timezoneId,
};
