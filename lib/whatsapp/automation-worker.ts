import "server-only";
import { resolveAutomationAccess } from "./automation-access";
import { randomUUID } from "node:crypto";
import { Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import { accountForStudio } from "./config";
import { automationEnabled, automationKindSchema } from "./automation-settings";
import { automationMessage, membershipMessage, contactAllowed, reminderDueAt } from "./automation-logic";
import { calendarDayDifference } from "@/lib/subscription-lifecycle-logic";
import { sendAutomationTemplate, type AutomationOutcome } from "./automation-provider";
import { keyFor } from "./logic";
import { automationJobId, stageAutomation } from "./automation-outbox";

const id = z.string().min(1).max(1500).refine(value => !/[\/\\\x00-\x1f]/.test(value) && value !== "." && value !== "..");
const jobSchema = z.object({ studioId: id, bookingId: id.optional(), customerUid: id, slotId: id.optional(),
  kind: automationKindSchema, subscriptionId: id.optional(), sourceOperationId: id.optional(),
  endsAtMs: z.number().finite().optional(), planName: z.string().max(300).optional(),
  creditAllocation: z.number().optional(), pauseEndsAtMs: z.number().optional(), days: z.number().optional(), creditOutcome: z.string().optional(),
  schemaVersion: z.literal(1), createdAtMs: z.number().finite(), expiresAtMs: z.number().finite(), noticeId: id.optional(),
});
const transaction = <T>(fn: (tx: Transaction) => Promise<T>) => withFirestoreQuota(() => getAdminDb().runTransaction(fn));

async function context(tx: Transaction, ref: DocumentReference, job: z.infer<typeof jobSchema>) {
  if (ref.path !== `studios/${job.studioId}/whatsappAutomationJobs/${ref.id}`) throw new Error("INVALID_AUTOMATION_SCOPE");
  const db = getAdminDb(), root = `studios/${job.studioId}`;
  const membershipJob = ["membershipActivations", "membershipRenewals", "membershipPauses", "membershipResumptions", "expiryReminders"].includes(job.kind);
  const [studio, settings, member, membership, contact, booking, slot, notice, subscription, receipt] = await Promise.all([
    tx.get(db.doc(root)), tx.get(db.doc(`${root}/settings/whatsappAutomation`)),
    tx.get(db.doc(`${root}/members/${job.customerUid}`)), tx.get(db.doc(`userMemberships/${job.customerUid}`)),
    tx.get(db.doc(`${root}/whatsappContacts/${job.customerUid}`)), job.bookingId ? tx.get(db.doc(`${root}/bookings/${job.bookingId}`)) : null,
    job.slotId ? tx.get(db.doc(`${root}/slots/${job.slotId}`)) : null, job.noticeId ? tx.get(db.doc(`${root}/bookingNotices/${job.noticeId}`)) : null,
    job.subscriptionId ? tx.get(db.doc(`${root}/subscriptions/${job.subscriptionId}`)) : null,
    membershipJob && job.kind !== "expiryReminders" && job.sourceOperationId ? tx.get(db.doc(`${root}/operationReceipts/${keyFor(job.sourceOperationId)}`)) : null,
  ]);
  const phone = String(contact.data()?.phone || "");
  const suppression = /^[1-9]\d{7,14}$/.test(phone) ? await tx.get(db.doc(`${root}/festivalRecipients/${keyFor(phone)}`)) : null;
  const now = Date.now(), s = settings.data(), b = booking?.data(), sl = slot?.data(), n = notice?.data(), sub = subscription?.data();
  let reason = "";
  if (studio.data()?.status !== "active" || member.data()?.status !== "active" || !Array.isArray(member.data()?.roles) || !member.data()?.roles.includes("customer") || membership.data()?.studioId !== job.studioId || membership.data()?.status !== "active" || !Array.isArray(membership.data()?.roles) || !membership.data()?.roles.includes("customer")) reason = "inactive_access";
  else if (!resolveAutomationAccess(studio.data()).enabled) reason = "platform_access_disabled";
  else if (job.createdAtMs < resolveAutomationAccess(studio.data()).enabledSinceMs) reason = "predates_platform_access";
  else if (!automationEnabled(s, job.kind)) reason = "switch_off";
  else if (now >= job.expiresAtMs) reason = "expired";
  else if (!contactAllowed(contact.data(), suppression?.data())) reason = "permission_unavailable";
  else if (membershipJob ? !sub || sub.customerUid !== job.customerUid || member.data()?.activeSubscriptionId !== job.subscriptionId : !b || b.customerUid !== job.customerUid || b.slotId !== job.slotId || !sl) reason = "source_unavailable";
  else if (!["bookingReminders", "expiryReminders"].includes(job.kind) && job.createdAtMs < Math.max(s?.enabledSince?.enabled ?? Infinity, s?.enabledSince?.[job.kind] ?? Infinity)) reason = "predates_enablement";
  else if (membershipJob) {
    const end = sub?.effectiveEndsAt ?? sub?.endsAt;
    const endMs = typeof end?.toMillis === "function" ? end.toMillis() : 0;
    if (!job.subscriptionId || job.bookingId || !endMs || endMs <= now || endMs !== job.endsAtMs || !["active", "paused"].includes(sub?.status)) reason = "source_changed";
    else if (job.kind === "expiryReminders") {
      if (sub?.status !== "active" || ![15, 7, 1].includes(job.days || 0) || calendarDayDifference(new Date(now), new Date(endMs), String(studio.data()?.timezone)) !== job.days) reason = "expiry_changed";
    } else {
      const kinds: Record<string, string> = { membershipActivations: "subscription.assign", membershipRenewals: "subscription.renew", membershipPauses: "subscription.pause", membershipResumptions: "subscription.resume" };
      const r = receipt?.data();
      if (!r || r.status !== "committed" || r.studioId !== job.studioId || r.operationId !== job.sourceOperationId || r.kind !== kinds[job.kind] || r.context?.subscriptionId !== job.subscriptionId) reason = "source_changed";
      else if (job.kind === "membershipPauses" && (sub?.status !== "paused" || sub?.pauseOperationId !== job.sourceOperationId)) reason = "source_changed";
      else if (job.kind === "membershipResumptions" && (sub?.status !== "active" || sub?.resumeOperationId !== job.sourceOperationId)) reason = "source_changed";
    }
  }
  else if (job.kind === "classCancellationAlerts") {
    if (b?.status !== "voided" || b?.voidReason !== "studio_cancelled" || sl?.status !== "cancelled" || !n || n.customerUid !== job.customerUid || n.bookingId !== job.bookingId || n.slotId !== job.slotId || n.studioId !== job.studioId || n.operationId !== b?.studioClosureOperationId) reason = "source_changed";
  } else if (job.kind === "customerCancellationConfirmations") {
    if (!["cancelled-free", "cancelled-late"].includes(b?.status) || b?.cancellationOperationId !== job.sourceOperationId || b?.creditOutcome !== job.creditOutcome) reason = "source_changed";
  } else if (b?.status !== "confirmed" || sl?.status !== "published" || sl?.fixedClosure != null || typeof sl?.startsAt?.toMillis !== "function" || sl.startsAt.toMillis() <= now) reason = "source_changed";
  else if (job.kind === "waitlistConfirmations" && !String(b?.operationId || "").startsWith("waitlist-promotion-")) reason = "source_changed";
  else if (["bookingConfirmations", "rescheduleConfirmations"].includes(job.kind) && b?.operationId !== job.sourceOperationId) reason = "source_changed";
  else if (job.kind === "rescheduleConfirmations" && !b?.rescheduledFromBookingId) reason = "source_changed";
  else if (job.kind === "bookingReminders") {
    const due = reminderDueAt(sl!.startsAt.toMillis(), String(studio.data()?.timezone));
    if (now < due || now >= due + 15 * 60000 || job.createdAtMs >= due) reason = "reminder_no_longer_due";
  }
  const account = accountForStudio(job.studioId);
  if (!reason && !account) reason = "connection_unavailable";
  const message = reason ? "" : membershipJob ? membershipMessage(job.kind, {
    studioName: String(studio.data()?.name || "Your studio"), planName: job.planName || "Membership", endsAtMs: job.endsAtMs!, timezone: String(studio.data()?.timezone),
    ...(job.creditAllocation === undefined ? {} : { creditAllocation: job.creditAllocation }), ...(job.pauseEndsAtMs === undefined ? {} : { pauseEndsAtMs: job.pauseEndsAtMs }), ...(job.days === undefined ? {} : { days: job.days }),
  }) : automationMessage(job.kind, {
    className: String(sl?.className || "Class"), startsAtMs: sl?.startsAt?.toMillis?.() || 0,
    timezone: String(studio.data()?.timezone), studioName: String(studio.data()?.name || "Your studio"), cancellationMessage: String(n?.message || ""), creditOutcome: job.creditOutcome,
  });
  return { reason, phone, name: String(member.data()?.displayName || "Studio member").replace(/[\r\n\t]/g, " ").slice(0, 100), message, account };
}

function audit(tx: Transaction, ref: DocumentReference, action: string, result: string) {
  tx.create(ref.parent.parent!.collection("auditEvents").doc(`automation-${ref.id}-${action}`), {
    action: `whatsapp.automation_${action}`, actorUid: "system:whatsapp-automation", studioId: ref.parent.parent!.id,
    targetId: ref.id, createdAt: Timestamp.now(), result,
  });
}

export async function deliverAutomation(ref: DocumentReference): Promise<string> {
  const claim = await transaction(async tx => {
    const row = await tx.get(ref), raw = row.data();
    if (!raw || !["pending", "sending"].includes(raw.state) || raw.dueAtMs > Date.now()) return null;
    const job = jobSchema.parse(raw);
    if (ref.path !== `studios/${job.studioId}/whatsappAutomationJobs/${ref.id}`) throw new Error("INVALID_AUTOMATION_SCOPE");
    if (raw.state === "sending") {
      const messageRef = typeof raw.conversationId === "string" && /^[a-f0-9]{64}$/.test(raw.conversationId)
        ? ref.parent.parent!.collection("whatsappConversations").doc(raw.conversationId).collection("messages").doc(ref.id) : null;
      const message = messageRef ? await tx.get(messageRef) : null;
      tx.update(ref, { state: "unknown", code: "interrupted_dispatch", completedAt: Timestamp.now() });
      if (message?.exists) tx.update(messageRef!, { status: "unknown", error: "interrupted_dispatch" });
      audit(tx, ref, "completed", "unknown"); return null;
    }
    const c = await context(tx, ref, job);
    if (c.reason) {
      tx.update(ref, { state: "skipped", code: c.reason, completedAt: Timestamp.now() });
      audit(tx, ref, "skipped", c.reason); return null;
    }
    const token = randomUUID();
    tx.update(ref, { state: "sending", token, dueAtMs: Date.now() + 120000, phone: c.phone, claimedAt: Timestamp.now() });
    audit(tx, ref, "claimed", "sending");
    return { token, job, phone: c.phone };
  });
  if (!claim) return "not_sent";
  // A separate transaction immediately before submission rechecks switches,
  // permissions and source state after a claim or concurrent cancellation.
  const send = await transaction(async tx => {
    const row = await tx.get(ref);
    if (row.data()?.state !== "sending" || row.data()?.token !== claim.token || row.data()?.dueAtMs <= Date.now()) return null;
    const c = await context(tx, ref, claim.job);
    if (c.reason || c.phone !== claim.phone) {
      tx.update(ref, { state: "skipped", code: c.reason || "recipient_changed", completedAt: Timestamp.now() });
      audit(tx, ref, "skipped", c.reason || "recipient_changed"); return null;
    }
    const chat = ref.parent.parent!.collection("whatsappConversations").doc(keyFor(`${c.account!.phoneNumberId}:${c.phone}`));
    const summary = await tx.get(chat);
    const body = `Template: ${process.env.WHATSAPP_AUTOMATION_TEMPLATE || "auto_temp"}\n${c.name}\n${c.message}`;
    tx.create(chat.collection("messages").doc(ref.id), { direction: "outgoing", type: "template", body, status: "sending", createdAt: Timestamp.now(), automationKind: claim.job.kind });
    tx.set(chat, { phoneNumberId: c.account!.phoneNumberId, to: c.phone, name: summary.data()?.name || c.name,
      preview: c.message.slice(0, 200), updatedAt: Timestamp.now(), unread: summary.data()?.unread || 0 }, { merge: true });
    tx.update(ref, { conversationId: chat.id, dispatchedAt: Timestamp.now() });
    return { ...c, chat };
  });
  if (!send) return "skipped";
  const outcome: AutomationOutcome = await sendAutomationTemplate(send.account!, send.phone, send.name, send.message);
  await transaction(async tx => {
    const row = await tx.get(ref);
    if (row.data()?.state !== "sending" || row.data()?.token !== claim.token) return;
    tx.update(ref, { ...outcome, completedAt: Timestamp.now() });
    tx.update(send.chat.collection("messages").doc(ref.id), { status: outcome.state, ...(outcome.providerMessageId ? { providerMessageId: outcome.providerMessageId } : {}), ...(outcome.code ? { error: outcome.code } : {}) });
    audit(tx, ref, "completed", outcome.state);
  });
  return outcome.state;
}

export async function processAutomationStudio(studioId: string, deadline = Date.now() + 40000, mode?: "event" | "daily") {
  id.parse(studioId);
  let query = getAdminDb().collection(`studios/${id.parse(studioId)}/whatsappAutomationJobs`).where("state", "in", ["pending", "sending"]);
  if (mode) query = query.where("mode", "==", mode);
  const rows = await withFirestoreQuota(() => query.where("dueAtMs", "<=", Date.now()).orderBy("dueAtMs").limit(20).get());
  let processed = 0, failed = 0;
  for (const row of rows.docs) {
    if (Date.now() >= deadline - 16000) break;
    try { await deliverAutomation(row.ref); processed++; } catch { failed++; }
  }
  if (!mode && Date.now() < deadline - 5000) await seedUpcomingReminders(studioId, deadline);
  return { processed, failed, deferred: Math.max(0, rows.size - processed - failed), fullPage: rows.size === 20 };
}

/** Bounded rolling sweep also covers upcoming bookings made before rollout. */
async function seedUpcomingReminders(studioId: string, deadline: number) {
  const db = getAdminDb(), root = db.doc(`studios/${studioId}`);
  const marker = root.collection("settings").doc("whatsappReminderSweep");
  const [studio, settings, saved] = await Promise.all([root.get(), root.collection("settings").doc("whatsappAutomation").get(), marker.get()]);
  if (studio.data()?.status !== "active" || !resolveAutomationAccess(studio.data()).enabled || !automationEnabled(settings.data(), "bookingReminders")) return;
  const now = Date.now();
  let query = root.collection("bookings").where("status", "==", "confirmed")
    .where("slotStartsAt", ">", Timestamp.fromMillis(now)).where("slotStartsAt", "<=", Timestamp.fromMillis(now + 36 * 3600000))
    .orderBy("slotStartsAt").orderBy("__name__").limit(50);
  const cursor = saved.data();
  if (typeof cursor?.startsAtMs === "number" && cursor.startsAtMs > now && id.safeParse(cursor.bookingId).success)
    query = query.startAfter(Timestamp.fromMillis(cursor.startsAtMs), cursor.bookingId);
  const rows = await withFirestoreQuota(() => query.get());
  let last: typeof rows.docs[number] | undefined;
  for (const row of rows.docs) {
    if (Date.now() >= deadline - 2000) break;
    last = row;
    const b = row.data();
    if (!id.safeParse(b.customerUid).success || !id.safeParse(b.slotId).success || typeof b.slotStartsAt?.toMillis !== "function") continue;
    await transaction(async tx => {
      const ref = root.collection("whatsappAutomationJobs").doc(automationJobId("bookingReminders", row.id));
      if ((await tx.get(ref)).exists) return;
      stageAutomation(tx, { studioId, bookingId: row.id, customerUid: b.customerUid, slotId: b.slotId,
        kind: "bookingReminders", startsAtMs: b.slotStartsAt.toMillis(), timezone: String(studio.data()?.timezone) });
    });
  }
  const more = rows.size === 50 || last?.id !== rows.docs.at(-1)?.id;
  if (last || rows.empty) await marker.set(more && last ? { startsAtMs: last.data().slotStartsAt.toMillis(), bookingId: last.id } : { startsAtMs: null, bookingId: null });
}
