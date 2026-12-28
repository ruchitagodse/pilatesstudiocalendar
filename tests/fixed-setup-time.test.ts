import { describe,expect,it } from "vitest";
import { reviewedLocalInstant,shiftLocalDate,studioDate } from "../lib/fixed-setup-time";
describe("Slice 2 studio-local weekly dates",()=>{
  it("converts ordinary local times and retains studio dates across UTC boundaries",()=>{
    expect(reviewedLocalInstant("2026-11-27","06:00","Asia/Kolkata").toISOString()).toBe("2026-11-27T00:30:00.000Z");
    expect(studioDate(new Date("2026-11-27T23:00:00Z"),"Asia/Kolkata")).toBe("2026-11-28");
    expect(shiftLocalDate("2026-12-31",1)).toBe("2027-01-01");
    expect(shiftLocalDate("2028-02-28",1)).toBe("2028-02-29");
  });
  it.each([["2026-03-08","02:30","America/New_York"],["2026-10-04","02:15","Australia/Lord_Howe"]])("requires review of nonexistent %s %s %s",(date,time,tz)=>expect(()=>reviewedLocalInstant(date,time,tz)).toThrow("NONEXISTENT_STUDIO_TIME"));
  it.each([["2026-11-01","01:30","America/New_York"],["2026-04-05","01:45","Australia/Lord_Howe"]])("requires review of ambiguous %s %s %s",(date,time,tz)=>expect(()=>reviewedLocalInstant(date,time,tz)).toThrow("AMBIGUOUS_STUDIO_TIME"));
});
