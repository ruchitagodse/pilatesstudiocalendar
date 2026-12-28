import "server-only";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { commercialAssignmentSchema, commercialPlanNames, commercialSnapshot, commercialTemplateInputSchema, parseCommercialTemplate } from "./commercial-logic";
import { operationTransactions } from "./operation-receipts";

export async function readCommercialPlatformActor(tx: Transaction, principal: Principal) {
  if (!principal.superAdmin || principal.workspace !== "/super-admin" ||
    (await tx.get(getAdminDb().doc(`platformAdmins/${principal.uid}`))).data()?.status !== "active") {
    throw new Error("FORBIDDEN_SUPER_ADMIN");
  }
}

export async function saveCommercialTemplate(principal: Principal, raw: unknown) {
  const input = commercialTemplateInputSchema.parse(raw), db = getAdminDb();
  return withFirestoreQuota(() => operationTransactions(principal, "commercial.template.save", input).runTransaction(async tx => {
    const ref = db.doc(`platformPlans/${input.planId}`), snapshot = await tx.get(ref);
    const before = snapshot.exists ? parseCommercialTemplate(input.planId, snapshot.data()) : null;
    if ((before?.version ?? 0) !== input.expectedVersion) throw new Error("COMMERCIAL_STALE_VERSION");
    const after = { schemaVersion: 1, planId: input.planId, name: commercialPlanNames[input.planId], status: input.status, version: input.expectedVersion + 1, defaults: input.defaults };
    tx.set(ref, { ...after, ...(!snapshot.exists ? { createdAt: FieldValue.serverTimestamp(), createdBy: principal.uid } : {}), updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }, { merge: true });
    tx.create(db.doc(`platformAuditEvents/commercial-${input.operationId}`), {
      action: "commercial.template_saved", actorUid: principal.uid, planId: input.planId,
      before, after, result: "success", createdAt: FieldValue.serverTimestamp(),
    });
    return { planId: input.planId, version: after.version };
  }));
}

export async function assignStudioCommercialPlan(principal: Principal, raw: unknown) {
  const input = commercialAssignmentSchema.parse(raw), db = getAdminDb();
  return withFirestoreQuota(() => operationTransactions(principal, "commercial.studio.assign", input).runTransaction(async tx => {
    const studioRef = db.doc(`studios/${input.studioId}`);
    const [studio, templateDoc] = await Promise.all([tx.get(studioRef), tx.get(db.doc(`platformPlans/${input.planId}`))]);
    if (!studio.exists) throw new Error("STUDIO_NOT_FOUND");
    if (!templateDoc.exists) throw new Error("COMMERCIAL_TEMPLATE_NOT_FOUND");
    const template = parseCommercialTemplate(input.planId, templateDoc.data()), before = studio.data()?.commercial ?? null;
    if ((before?.revision ?? 0) !== input.expectedRevision || template.version !== input.expectedTemplateVersion) throw new Error("COMMERCIAL_STALE_VERSION");
    // Tracking/enforcement cutover is a later phase, never a side effect of assignment.
    if (before?.enforcementEnabled === true) throw new Error("COMMERCIAL_ENFORCEMENT_NOT_SUPPORTED");
    const after = commercialSnapshot(template, input.overrides, input.expectedRevision + 1);
    tx.update(studioRef, { commercial: { ...after, assignedAt: FieldValue.serverTimestamp(), assignedBy: principal.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid } });
    tx.create(db.doc(`platformAuditEvents/commercial-${input.operationId}`), {
      action: "commercial.studio_assigned", actorUid: principal.uid, studioId: input.studioId,
      before, after, reason: input.reason, result: "success", createdAt: FieldValue.serverTimestamp(),
    });
    return { studioId: input.studioId, revision: after.revision };
  }));
}

/** Three bounded records; missing templates remain visibly unconfigured, without seeding writes. */
export async function listCommercialTemplates(principal: Principal) {
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    await readCommercialPlatformActor(tx, principal);
    const docs = await tx.getAll(...Object.keys(commercialPlanNames).map(id => getAdminDb().doc(`platformPlans/${id}`)));
    return docs.map(doc => doc.exists ? parseCommercialTemplate(doc.id, doc.data()) : null).filter(value => value !== null);
  }));
}
