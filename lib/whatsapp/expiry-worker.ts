import "server-only";
import { resolveAutomationAccess } from "./automation-access";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import { calendarDayDifference, addCalendarDays } from "@/lib/subscription-lifecycle-logic";
import { studioLocalInstant } from "@/lib/schedule-time";
import { validCursor } from "@/lib/firebase/pagination";
import { automationEnabled } from "./automation-settings";
import { stageMembershipAutomation, automationJobId } from "./automation-outbox";
import { processAutomationStudio } from "./automation-worker";

export async function processExpiryStudio(studioId: string, deadline = Date.now() + 200000) {
  if (!validCursor(studioId)) throw new Error("INVALID_STUDIO");
  const db = getAdminDb(), root = db.doc(`studios/${studioId}`), now = new Date();
  const [studio, settings] = await Promise.all([root.get(), root.collection("settings").doc("whatsappAutomation").get()]);
  if (studio.data()?.status !== "active" || !resolveAutomationAccess(studio.data()).enabled || !automationEnabled(settings.data(), "expiryReminders")) return { scanned: 0, queued: 0, processed: 0, failed: 0, complete: true };
  const timezone = String(studio.data()?.timezone), today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const midnight = studioLocalInstant(today, "00:00", timezone);
  const expiresAtMs = addCalendarDays(midnight, 1, timezone).getTime();
  const checkpoint = root.collection("settings").doc("whatsappExpirySweep");
  const saved = (await checkpoint.get()).data();
  let cursor: string | null = saved?.day === today ? validCursor(saved?.cursor) || null : null;
  let scanned = 0, queued = 0, complete = saved?.day === today && saved.complete === true;
  while (!complete && Date.now() < deadline - 90000) {
    let query = root.collection("members").where("status", "==", "active").where("roles", "array-contains", "customer").orderBy("__name__").limit(50);
    if (cursor) query = query.startAfter(cursor);
    const page = await withFirestoreQuota(() => query.get());
    for (const member of page.docs) {
      if (Date.now() >= deadline - 90000) break;
      const subId = validCursor(member.data().activeSubscriptionId);
      if (subId) {
        const staged = await withFirestoreQuota(() => db.runTransaction(async tx => {
          const [currentMember, sub, currentSettings, currentStudio] = await Promise.all([
            tx.get(member.ref), tx.get(root.collection("subscriptions").doc(subId)), tx.get(settings.ref), tx.get(root),
          ]);
          const data = sub.data(), end = data?.effectiveEndsAt ?? data?.endsAt;
          if (currentStudio.data()?.status !== "active" || !resolveAutomationAccess(currentStudio.data()).enabled || !automationEnabled(currentSettings.data(), "expiryReminders") || currentMember.data()?.status !== "active" || !Array.isArray(currentMember.data()?.roles) || !currentMember.data()?.roles.includes("customer") || currentMember.data()?.activeSubscriptionId !== subId || data?.customerUid !== member.id || data.status !== "active" || typeof end?.toMillis !== "function" || end.toMillis() <= Date.now()) return false;
          const days = calendarDayDifference(now, end.toDate(), timezone);
          if (![15, 7, 1].includes(days)) return false;
          const sourceOperationId = `expiry-${end.toMillis()}-${days}`;
          const job = root.collection("whatsappAutomationJobs").doc(automationJobId("expiryReminders", subId, sourceOperationId));
          if ((await tx.get(job)).exists) return false;
          stageMembershipAutomation(tx, { studioId, subscriptionId: subId, customerUid: member.id, kind: "expiryReminders", sourceOperationId,
            endsAtMs: end.toMillis(), timezone, planName: String(data.historicalTerms?.planName || "Membership"), days, expiresAtMs });
          return true;
        }));
        if (staged) queued++;
      }
      scanned++; cursor = member.id;
    }
    complete = page.size < 50 && (page.empty || cursor === page.docs.at(-1)?.id);
    await checkpoint.set({ day: today, cursor, complete, updatedAt: Timestamp.now() });
    if (complete) break;
    if (Date.now() >= deadline - 90000) break;
  }
  let processed = 0, failed = 0;
  while (Date.now() < deadline - 16000) {
    const result = await processAutomationStudio(studioId, deadline, "daily");
    processed += result.processed; failed += result.failed;
    if (result.deferred > 0 || result.fullPage && Date.now() >= deadline - 16000) complete = false;
    if (result.processed < 20) break;
  }
  return { scanned, queued, processed, failed, complete };
}
