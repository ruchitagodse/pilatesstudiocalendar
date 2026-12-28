import { fixedLocalDate } from "./fixed-schedule-contracts";
import { zonedParts } from "./subscription-lifecycle-logic";

export function studioDate(now: Date, timezone: string) {
  const p = zonedParts(now, timezone);
  return `${p.year.toString().padStart(4,"0")}-${p.month.toString().padStart(2,"0")}-${p.day.toString().padStart(2,"0")}`;
}
export function shiftLocalDate(value: string, days: number) {
  fixedLocalDate.parse(value);
  const d = new Date(`${value}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0,10);
}
/** Enumerate possible offsets; never choose an arbitrary fold or shift a gap. */
export function reviewedLocalInstant(localDate: string, time: string, timezone: string) {
  fixedLocalDate.parse(localDate);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("INVALID_LOCAL_TIME");
  const wall = new Date(`${localDate}T${time}:00Z`).getTime(), candidates = new Set<number>();
  for (let hours = -48; hours <= 48; hours += 6) {
    const sample = new Date(wall + hours * 3600000), p = zonedParts(sample, timezone);
    const offset = Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second) - sample.getTime();
    const candidate = wall - offset, resolved = zonedParts(new Date(candidate), timezone);
    if (studioDate(new Date(candidate),timezone) === localDate && `${String(resolved.hour).padStart(2,"0")}:${String(resolved.minute).padStart(2,"0")}` === time) candidates.add(candidate);
  }
  if (candidates.size !== 1) throw new Error(candidates.size ? "AMBIGUOUS_STUDIO_TIME" : "NONEXISTENT_STUDIO_TIME");
  return new Date([...candidates][0]);
}
