import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import { automationAccessChangeSchema, resolveAutomationAccess } from "./automation-access";

export async function changeAutomationAccess(principal: Principal, raw: unknown) {
  const input = automationAccessChangeSchema.parse(raw);
  if (!principal.superAdmin || principal.workspace !== "/super-admin" || !principal.uid || principal.uid.includes("/")) throw new Error("FORBIDDEN_SUPER_ADMIN");
  const db = getAdminDb();
  return withFirestoreQuota(() => db.runTransaction(async tx => {
    const studioRef = db.doc(`studios/${input.studioId}`), operation = db.doc(`platformWhatsAppAccessOperations/${input.requestId}`);
    const [admin, studio, prior] = await Promise.all([tx.get(db.doc(`platformAdmins/${principal.uid}`)), tx.get(studioRef), tx.get(operation)]);
    if (admin.data()?.status !== "active") throw new Error("FORBIDDEN_SUPER_ADMIN");
    if (!studio.exists) throw new Error("STUDIO_NOT_FOUND");
    const before = resolveAutomationAccess(studio.data()), fingerprint = JSON.stringify(input);
    if (prior.exists) {
      if (prior.data()?.fingerprint !== fingerprint || prior.data()?.actorUid !== principal.uid) throw new Error("Request ID already used.");
      return { studioId: input.studioId, access: before };
    }
    if (before.revision !== input.revision) throw new Error("Settings changed. Refresh before making another change.");
    const now = Timestamp.now();
    const access = { enabled: input.enabled, revision: before.revision + 1, enabledSinceMs: input.enabled && !before.enabled ? now.toMillis() : before.enabledSinceMs };
    tx.update(studioRef, { whatsappAutomationAccess: { ...access, updatedAt: now, updatedBy: principal.uid } });
    tx.create(operation, { fingerprint, actorUid: principal.uid, studioId: input.studioId, createdAt: now });
    const audit = { action: "whatsapp.automation_access_updated", actorUid: principal.uid, studioId: input.studioId, targetId: input.studioId, before, after: access, createdAt: now, result: "success" };
    tx.create(db.doc(`platformAuditEvents/whatsapp-access-${input.requestId}`), audit);
    tx.create(studioRef.collection("auditEvents").doc(`whatsapp-access-${input.requestId}`), audit);
    return { studioId: input.studioId, access };
  }));
}
