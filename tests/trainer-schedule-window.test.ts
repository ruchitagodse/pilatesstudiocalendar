import { describe, expect, it } from "vitest";
import { trainerScheduleWindow } from "../lib/trainer-schedule-window";

describe("trainer schedule calendar bounds", () => {
  it("uses studio midnight when the UTC and studio dates differ", () => {
    const now = new Date("2026-11-04T20:00:00Z");
    const today = trainerScheduleWindow("today", "Asia/Kolkata", now);
    expect(today.today).toBe("2026-11-05");
    expect(today.start?.toISOString()).toBe("2026-11-04T18:30:00.000Z");
    expect(today.end?.toISOString()).toBe("2026-11-05T18:30:00.000Z");
    expect(trainerScheduleWindow("history", "Asia/Kolkata", now).end).toEqual(today.start);
    expect(trainerScheduleWindow("upcoming", "Asia/Kolkata", now).start).toEqual(today.end);
  });

  it("uses a Monday week and crosses year boundaries without changing the timezone", () => {
    const week = trainerScheduleWindow("week", "Asia/Kolkata", new Date("2027-01-01T12:00:00Z"));
    expect(week.start?.toISOString()).toBe("2026-12-27T18:30:00.000Z");
    expect(week.end?.toISOString()).toBe("2027-01-03T18:30:00.000Z");
    const tomorrow = trainerScheduleWindow("tomorrow", "Asia/Kolkata", new Date("2026-12-31T12:00:00Z"));
    expect(tomorrow.start?.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });

  it("uses calendar midnights across both daylight saving transitions", () => {
    for (const [date, hours] of [["2026-03-08T12:00:00Z", 23], ["2026-11-01T12:00:00Z", 25]] as const) {
      const window = trainerScheduleWindow("today", "America/New_York", new Date(date));
      expect((window.end!.getTime() - window.start!.getTime()) / 3_600_000).toBe(hours);
    }
  });
});
