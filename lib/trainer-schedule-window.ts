import { shiftCalendarDate } from "./customer-calendar";
import { scheduleWindow } from "./schedule-window";
import { studioLocalInstant } from "./schedule-time";
import { trainerDateKey } from "./trainer-display";

export type TrainerPeriod = "today" | "tomorrow" | "week" | "upcoming" | "history";

/** Calendar bounds use studio time; history and upcoming exclude today. */
export function trainerScheduleWindow(period: TrainerPeriod, timezone: string, now = new Date()) {
  const today = trainerDateKey(now, timezone);
  const tomorrow = shiftCalendarDate(today, 1);
  let first = today;
  let last: string | null = tomorrow;
  if (period === "tomorrow") { first = tomorrow; last = shiftCalendarDate(tomorrow, 1); }
  if (period === "week") {
    const week = scheduleWindow(today, today, "week");
    first = week.start; last = week.end;
  }
  if (period === "upcoming") { first = tomorrow; last = null; }
  return {
    today,
    start: period === "history" ? null : studioLocalInstant(first, "00:00", timezone),
    end: period === "history" ? studioLocalInstant(today, "00:00", timezone) : last ? studioLocalInstant(last, "00:00", timezone) : null,
    direction: period === "history" ? "desc" as const : "asc" as const,
  };
}
