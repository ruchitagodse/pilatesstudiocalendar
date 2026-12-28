import { wakeFixedConfiguration } from "./fixed-booking-links";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import "server-only";

import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { provisionStudioSchema, studioLifecycleSchema, studioManagementSchema } from "@/lib/validation";
import type { z } from "zod";
import { commercialSnapshot, parseCommercialTemplate } from "./commercial-logic";
import { membershipContribution } from "./membership-usage-logic";

type ProvisionInput = z.infer<typeof provisionStudioSchema>;

export async function provisionStudio(actorUid: string, rawInput: ProvisionInput) {
  const input = provisionStudioSchema.parse(rawInput);
  const db = getAdminDb();
  if ((await readQuery(db.doc(`platformAdmins/${actorUid}`))).data()?.status !== "active") throw new Error("FORBIDDEN_SUPER_ADMIN");
  // Validate an explicit selection before creating a Firebase Auth account, and
  // reread it transactionally below so the snapshot cannot race a template edit.
  if (input.commercialPlanId) {
    const template = await readQuery(db.doc(`platformPlans/${input.commercialPlanId}`));
    if (!template.exists) throw new Error("COMMERCIAL_TEMPLATE_NOT_FOUND");
    parseCommercialTemplate(input.commercialPlanId, template.data());
  }
  const auth = getAdminAuth();
  const owner = input.ownerMode === "assign"
    ? await auth.getUser(input.ownerUid!)
    : await auth.createUser({ email: input.ownerEmail!, emailVerified: false, disabled: false });
  const studioId = `studio_${randomUUID()}`;

  await withFirestoreQuota(() => db.runTransaction(async (transaction) => {
    if ((await transaction.get(db.doc(`platformAdmins/${actorUid}`))).data()?.status !== "active") throw new Error("FORBIDDEN_SUPER_ADMIN");
    const membershipIndex = db.doc(`userMemberships/${owner.uid}`);
    if ((await transaction.get(membershipIndex)).exists) throw new Error("OWNER_ALREADY_HAS_STUDIO");
    const studioRef = db.doc(`studios/${studioId}`);
    const memberRef = db.doc(`studios/${studioId}/members/${owner.uid}`);
    const auditRef = db.doc(`platformAuditEvents/${randomUUID()}`);
    // Onboarding remains available before templates/numbers are finalized.
    const templateDoc = input.commercialPlanId ? await transaction.get(db.doc(`platformPlans/${input.commercialPlanId}`)) : null;
    if (templateDoc && !templateDoc.exists) throw new Error("COMMERCIAL_TEMPLATE_NOT_FOUND");
    const template = templateDoc ? parseCommercialTemplate(input.commercialPlanId!, templateDoc.data()) : null;
    const commercial = { ...commercialSnapshot(template), assignedAt: FieldValue.serverTimestamp(), assignedBy: actorUid, updatedAt: FieldValue.serverTimestamp(), updatedBy: actorUid };
    transaction.set(studioRef, { name: input.name, timezone: input.timezone, status: "active", commercial, bookingUsageState: { schemaVersion: 1, coverage: "complete", trackingStartedAt: FieldValue.serverTimestamp() }, settings: { theme: "ember-dark", allowOwnerThemeCustomization: false }, initialOwnerUid: owner.uid, initialOwnerEmail: owner.email ?? null, createdAt: FieldValue.serverTimestamp(), createdBy: actorUid });
    transaction.set(memberRef, { uid: owner.uid, email: owner.email ?? null, roles: ["owner"], status: "active", commercialContribution: membershipContribution({ status: "active", roles: ["owner"] }), createdAt: FieldValue.serverTimestamp(), createdBy: actorUid });
    transaction.create(db.doc(`studios/${studioId}/usage/current`), { schemaVersion: 1, activeCustomers: 0, activeTrainers: 0, revision: 1, membershipState: "ready", initializationSource: "provisioning", initializedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    transaction.set(membershipIndex, { studioId, roles: ["owner"], status: "active", updatedAt: FieldValue.serverTimestamp() });
    transaction.set(auditRef, { action: "studio.provisioned", actorUid, studioId, ownerUid: owner.uid, commercial: commercialSnapshot(template), createdAt: FieldValue.serverTimestamp() });
  }));

  const ownerRecoveryLink = input.ownerMode === "create" ? await auth.generatePasswordResetLink(input.ownerEmail!) : null;
  return { studioId, ownerUid: owner.uid, ownerEmail: owner.email ?? null, ownerRecoveryLink };
}

export async function updateStudioLifecycle(actorUid: string, rawInput: unknown) {
  const { studioId, status } = studioLifecycleSchema.parse(rawInput);
  const db = getAdminDb();
  await withFirestoreQuota(() => db.runTransaction(async (transaction) => {
    const studioRef = db.doc(`studios/${studioId}`);
    const studio = await transaction.get(studioRef);
    if (!studio.exists) throw new Error("STUDIO_NOT_FOUND");
    wakeFixedConfiguration(transaction,studioId);
    transaction.update(studioRef, { status, updatedAt: FieldValue.serverTimestamp(), updatedBy: actorUid });
    transaction.set(db.doc(`platformAuditEvents/${randomUUID()}`), { action: `studio.${status}`, actorUid, studioId, createdAt: FieldValue.serverTimestamp() });
  }));
}

export async function updateStudioManagement(actorUid: string, rawInput: unknown) {
  const { studioId, name, status } = studioManagementSchema.parse(rawInput); const db = getAdminDb();
  await withFirestoreQuota(() => db.runTransaction(async (transaction) => { const studioRef = db.doc(`studios/${studioId}`); const studio = await transaction.get(studioRef); if (!studio.exists) throw new Error("STUDIO_NOT_FOUND"); const before = studio.data()!; if(before.status!==status)wakeFixedConfiguration(transaction,studioId); transaction.update(studioRef, { name, status, updatedAt: FieldValue.serverTimestamp(), updatedBy: actorUid }); transaction.set(db.doc(`platformAuditEvents/${randomUUID()}`), { action: "studio.updated", actorUid, studioId, createdAt: FieldValue.serverTimestamp(), result: "success", before: { name: before.name, status: before.status }, after: { name, status } }); }));
}
