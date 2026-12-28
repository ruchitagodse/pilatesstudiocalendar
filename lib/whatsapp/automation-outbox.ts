import "server-only";
import { Timestamp, type Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { keyFor } from "./logic";
import { reminderDueAt, type AutomationKind } from "./automation-logic";

export const automationJobId = (kind: AutomationKind, bookingId: string, noticeId = "") => keyFor(`${kind}:${bookingId}:${noticeId}`);

/** Staging only: source callers own transaction authority and all prior reads. */
export function stageAutomation(tx: Transaction, input: {
  studioId: string; bookingId: string; customerUid: string; slotId: string;
  kind: AutomationKind; startsAtMs: number; timezone: string; noticeId?: string; sourceOperationId?: string; creditOutcome?: string;
}) {
  const now = Date.now();
  // Legacy fixture Slots can lack a timezone; never let messaging prevent booking.
  let dueAtMs = now;
  if (input.kind === "bookingReminders") {
    try { dueAtMs = reminderDueAt(input.startsAtMs, input.timezone); } catch { return; }
    if (!Number.isFinite(dueAtMs) || dueAtMs <= now) return;
  }
  const id = automationJobId(input.kind, input.bookingId, input.noticeId);
  tx.create(getAdminDb().doc(`studios/${input.studioId}/whatsappAutomationJobs/${id}`), {
    ...input, mode: input.kind === "bookingReminders" ? "scheduled" : "event", schemaVersion: 1, state: "pending", createdAtMs: now, dueAtMs,
    expiresAtMs: input.kind === "bookingReminders" ? Math.min(input.startsAtMs, dueAtMs + 15 * 60000) : input.kind === "waitlistConfirmations" ? input.startsAtMs : now + 86400000,
  });
}

export function stageMembershipAutomation(tx: Transaction, input: {
  studioId: string; customerUid: string; subscriptionId: string; kind: AutomationKind;
  sourceOperationId: string; endsAtMs: number; timezone: string; planName: string;
  creditAllocation?: number; pauseEndsAtMs?: number; days?: number; expiresAtMs?: number;
}) {
  const now = Date.now();
  const jobId = automationJobId(input.kind, input.subscriptionId, input.sourceOperationId);
  tx.create(getAdminDb().doc(`studios/${input.studioId}/whatsappAutomationJobs/${jobId}`), {
    ...input, schemaVersion: 1, state: "pending", mode: input.kind === "expiryReminders" ? "daily" : "event",
    createdAtMs: now, dueAtMs: now, expiresAtMs: input.expiresAtMs ?? now + 86400000,
  });
  if (input.kind === "expiryReminders") tx.create(getAdminDb().doc(`studios/${input.studioId}/auditEvents/automation-${jobId}-queued`), {
    action: "whatsapp.expiry_reminder_queued", studioId: input.studioId, actorUid: "system:whatsapp-expiry",
    targetId: jobId, result: "pending", createdAt: Timestamp.fromMillis(now),
    after: { subscriptionId: input.subscriptionId, endsAtMs: input.endsAtMs, days: input.days },
  });
}
