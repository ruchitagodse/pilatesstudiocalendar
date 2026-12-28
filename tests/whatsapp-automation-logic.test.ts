import { expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import { reminderDueAt, normalizeAutomationPhone, contactAllowed, consentVersion } from "@/lib/whatsapp/automation-logic";

it("uses four hours and moves quiet-period reminders to 8 PM before the quiet period", () => {
  const due = (time: string) => new Date(reminderDueAt(Date.parse(time), "Asia/Kolkata")).toISOString();
  expect(due("2026-12-10T18:00:00+05:30")).toBe("2026-12-10T08:30:00.000Z");
  expect(due("2026-12-10T06:00:00+05:30")).toBe("2026-12-09T14:30:00.000Z");
  expect(due("2027-01-01T06:00:00+05:30")).toBe("2026-12-31T14:30:00.000Z");
  expect(due("2026-12-10T12:00:00+05:30")).toBe("2026-12-10T02:30:00.000Z");
  expect(due("2026-12-10T01:00:00+05:30")).toBe("2026-12-09T14:30:00.000Z");
});
it("handles daylight saving using local 8 PM rather than a fixed offset", () => {
  expect(new Date(reminderDueAt(Date.parse("2027-03-14T07:00:00-04:00"), "America/New_York")).toISOString()).toBe("2027-03-14T01:00:00.000Z");
});
it("normalizes Indian and international numbers and requires explicit permission after STOP", () => {
  expect(normalizeAutomationPhone("98765 43210")).toBe("919876543210");
  expect(normalizeAutomationPhone("+44 7700 900123")).toBe("447700900123");
  expect(() => normalizeAutomationPhone("invalid")).toThrow();
  const contact = { consent: true, consentVersion, phone: "919876543210" };
  expect(contactAllowed(contact, undefined)).toBe(true);
  expect(contactAllowed({ ...contact, consent: false }, undefined)).toBe(false);
  expect(contactAllowed(contact, { optedOut: true, updatedAt: Timestamp.fromMillis(100) })).toBe(false);
  expect(contactAllowed({ ...contact, renewedAfterStopAt: Timestamp.fromMillis(101) }, { optedOut: true, updatedAt: Timestamp.fromMillis(100) })).toBe(true);
  expect(contactAllowed({ ...contact, renewedAfterStopAt: Timestamp.fromMillis(101) }, { optedOut: true, updatedAt: Timestamp.fromMillis(102) })).toBe(false);
});
