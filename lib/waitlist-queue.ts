import "server-only";
import { FieldPath, FieldValue, type DocumentSnapshot } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";

/** Caller has verified authority for this tenant; only the numeric rank leaves this helper. */
export async function waitlistPosition(studioId: string, entry: DocumentSnapshot) {
  const data = entry.data()!;
  const predecessors = await readQuery(getAdminDb().collection(`studios/${studioId}/waitlists`)
    .where("slotId", "==", data.slotId).where("status", "==", "active")
    .orderBy("createdAt", "asc").orderBy(FieldPath.documentId(), "asc")
    .endBefore(data.createdAt, entry.id).count());
  return predecessors.data().count + 1;
}

/** Close only the viewed entries, including entries beyond the worker's first batch. */
export async function expireViewedWaitlistEntries(studioId: string, slotId: string, actorUid: string, ids: string[]) {
  const db = getAdminDb();
  await withFirestoreQuota(() => db.runTransaction(async tx => {
    const [studio, slot, actor, ...entries] = await Promise.all([
      tx.get(db.doc(`studios/${studioId}`)), tx.get(db.doc(`studios/${studioId}/slots/${slotId}`)),
      tx.get(db.doc(`studios/${studioId}/members/${actorUid}`)),
      ...ids.map(id => tx.get(db.doc(`studios/${studioId}/waitlists/${id}`))),
    ]);
    const startsAt = slot.data()?.startsAt?.toDate();
    const roles = actor.data()?.roles;
    if (actor.data()?.status !== "active" || !Array.isArray(roles)) throw new Error("FORBIDDEN_WAITLIST");
    const staff = roles.includes("owner") || roles.includes("staff");
    if (!staff && (!roles.includes("customer") || entries.some(entry => entry.data()?.customerUid !== actorUid))) throw new Error("FORBIDDEN_WAITLIST");
    if (studio.data()?.status !== "active" || slot.data()?.status !== "published" || !startsAt || startsAt > new Date()) return;
    for (const entry of entries) {
      const data = entry.data();
      if (data?.status !== "active" || data.slotId !== slotId) continue;
      tx.update(entry.ref, { status: "expired-at-class-start", terminalAt: FieldValue.serverTimestamp(), terminalReason: "class_started", updatedAt: FieldValue.serverTimestamp() });
      tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-expired-${entry.id}-${String(data.operationId ?? data.createdAt?.toMillis() ?? "legacy")}`), {
        action: "waitlist.expired_at_class_start", actorUid, targetId: entry.id, result: "success", createdAt: FieldValue.serverTimestamp(),
      });
    }
  }));
}
