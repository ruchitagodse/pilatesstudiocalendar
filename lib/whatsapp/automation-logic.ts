import { z } from "zod";
import { studioLocalInstant } from "@/lib/schedule-time";
import type { AutomationKey } from "./automation-settings";

export type AutomationKind = Exclude<AutomationKey, "enabled">;
export function reminderDueAt(startsAtMs: number, timezone: string): number {
  const target = startsAtMs - 4 * 3600000;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(target).map(p => [p.type, p.value]));
  const hour = Number(parts.hour);
  if (hour >= 8 && hour < 21) return target;
  let localDate = `${parts.year}-${parts.month}-${parts.day}`;
  if (hour < 8) {
    const previous = new Date(`${localDate}T12:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 1);
    localDate = previous.toISOString().slice(0, 10);
  }
  return studioLocalInstant(localDate, "20:00", timezone).getTime();
}

export function normalizeAutomationPhone(raw: string): string {
  const number = raw.trim().replace(/[\s()+-]/g, "");
  const normalized = /^\d{10}$/.test(number) ? `91${number}` : number;
  if (!/^[1-9]\d{7,14}$/.test(normalized)) throw new Error("Enter a valid international WhatsApp number.");
  return normalized;
}

export const contactSchema = z.object({
  requestId: z.uuid(), phone: z.string().max(40), consent: z.boolean(),
}).strict().superRefine((value, ctx) => {
  if (value.consent) {
    try { normalizeAutomationPhone(value.phone); }
    catch { ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid international WhatsApp number." }); }
  }
});

export const consentVersion = "studio-whatsapp-v2";
export const consentText = "I agree to receive booking confirmations, changes, cancellations, waitlist updates, class reminders, membership activation, renewal, pause and resume confirmations, and membership expiry reminders from my studio on WhatsApp using its message templates. I can withdraw permission here or reply STOP.";

export function contactAllowed(contact: Record<string, unknown> | undefined, suppression: Record<string, unknown> | undefined) {
  if (contact?.consent !== true || contact?.consentVersion !== consentVersion || typeof contact.phone !== "string" || !/^[1-9]\d{7,14}$/.test(contact.phone)) return false;
  if (suppression?.optedOut !== true) return true;
  const millis = (value: unknown) => typeof (value as { toMillis?: unknown })?.toMillis === "function" ? (value as { toMillis(): number }).toMillis() : 0;
  return millis(contact.renewedAfterStopAt) > millis(suppression.updatedAt);
}

export function automationMessage(kind: AutomationKind, data: { className: string; startsAtMs: number; timezone: string; studioName: string; cancellationMessage?: string; creditOutcome?: string }) {
  if (kind === "classCancellationAlerts") return `${data.studioName}: ${data.cancellationMessage}`.slice(0, 950);
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: data.timezone, dateStyle: "medium", timeStyle: "short" }).format(data.startsAtMs);
  const detail = `${data.className} at ${data.studioName} on ${time} (${data.timezone}).`;
  const body = kind === "bookingReminders" ? `Reminder: you are booked for ${detail}` : kind === "bookingConfirmations" ? `Your booking is confirmed for ${detail}` : kind === "rescheduleConfirmations" ? `Your booking has been rescheduled to ${detail}` : kind === "customerCancellationConfirmations" ? `Your booking for ${detail} has been cancelled. ${data.creditOutcome === "released" ? "Your reserved session was returned to its original membership." : data.creditOutcome === "expired" ? "The reserved session has expired and is no longer available." : "The reserved session was consumed under the late-cancellation policy."}` : `Your waitlisted place is now confirmed for ${detail} No reply is needed to accept.`;
  // Template parameter text stays on one line; the approved template supplies layout.
  return `${body} Open the studio app to view or manage your booking.`.slice(0, 950);
}

export function membershipMessage(kind: AutomationKind, data: { studioName: string; planName: string; endsAtMs: number; timezone: string; creditAllocation?: number; pauseEndsAtMs?: number; days?: number }) {
  const date = (value: number) => new Intl.DateTimeFormat("en-IN", { timeZone: data.timezone, dateStyle: "medium" }).format(value);
  const plan = `${data.planName} at ${data.studioName}`;
  if (kind === "expiryReminders") return `Your ${plan} membership expires on ${date(data.endsAtMs)} (${data.timezone}), in ${data.days} ${data.days === 1 ? "day" : "days"}. Please contact your studio if you would like to renew.`.slice(0, 950);
  if (kind === "membershipPauses") return `Your ${plan} membership is paused${data.pauseEndsAtMs ? ` until ${date(data.pauseEndsAtMs)}` : ""}. Its updated validity ends on ${date(data.endsAtMs)} (${data.timezone}).`.slice(0, 950);
  if (kind === "membershipResumptions") return `Your ${plan} membership has resumed. Its validity ends on ${date(data.endsAtMs)} (${data.timezone}).`.slice(0, 950);
  return `Your ${plan} membership has been ${kind === "membershipRenewals" ? "renewed" : "activated"} with ${data.creditAllocation} sessions. Valid until ${date(data.endsAtMs)} (${data.timezone}). Open the studio app to view your membership.`.slice(0, 950);
}
