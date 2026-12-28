import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { assignStudioCommercialPlan, saveCommercialTemplate } from "../lib/commercial";
import { issueOperation, operationReceiptPath } from "../lib/operation-receipts";
import { emptyCommercialOverrides } from "../lib/commercial-logic";
import { provisionStudio } from "../lib/provisioning";
import { runCommercialDryRun } from "../scripts/migrate-commercial-usage.mjs";

vi.mock("../lib/firebase/admin", async () => {
  const { getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  return { getAdminDb: () => getFirestore(getApps()[0]), getAdminAuth: () => ({ getUser: async (uid: string) => ({ uid, email: "owner@example.com" }), createUser: async () => ({ uid: randomUUID(), email: "owner@example.com" }), generatePasswordResetLink: async () => "https://example.test/recovery" }) };
});

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const limits = { maxCustomers: 12, maxTrainers: 2, maxMonthlyBookings: 60 };
describe.skipIf(!enabled)("Phase 1 commercial transactions (local emulator only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), uid = `admin-${randomUUID()}`, studioId = `commercial-${randomUUID()}`;
    const principal: Principal = { uid, email: null, superAdmin: true, workspace: "/super-admin", studioId: "ignored-studio-membership", roles: ["owner"] };
    await db.doc(`platformAdmins/${uid}`).set({ status: "active" });
    await db.doc(`studios/${studioId}`).set({ status: "active", timezone: "Asia/Kolkata" });
    for (const id of ["starter", "growth", "pro"]) await db.doc(`platformPlans/${id}`).delete();
    return { db, studioId, principal };
  }
  async function template(p: Principal, planId = "growth", expectedVersion = 0, defaults: typeof limits | null = limits) {
    const input = { planId, expectedVersion, defaults, status: defaults ? "active" : "draft" };
    const operationId = await issueOperation(p, "commercial.template.save", input);
    return { input: { ...input, operationId }, result: await saveCommercialTemplate(p, { ...input, operationId }) };
  }
  async function assignment(p: Principal, studioId: string, planId = "growth", expectedRevision = 0, expectedTemplateVersion = 1) {
    const input = { studioId, planId, expectedRevision, expectedTemplateVersion, overrides: { ...emptyCommercialOverrides(), maxTrainers: 4 }, reason: "Reviewed configuration" };
    const operationId = await issueOperation(p, "commercial.studio.assign", input);
    return { input: { ...input, operationId }, result: await assignStudioCommercialPlan(p, { ...input, operationId }) };
  }
  it("assigns each template with overrides; edits never propagate and receipts replay exactly once", async () => {
    const { db, principal, studioId } = await fixture();
    for (const planId of ["starter", "growth", "pro"]) await template(principal, planId);
    let revision = 0;
    for (const planId of ["starter", "growth", "pro"]) await assignment(principal, studioId, planId, revision++);
    const saved = await assignment(principal, studioId, "growth", revision);
    const before = (await db.doc(`studios/${studioId}`).get()).data()?.commercial;
    await template(principal, "growth", 1, { ...limits, maxCustomers: 99 });
    expect((await db.doc(`studios/${studioId}`).get()).data()?.commercial).toEqual(before);
    expect(before).toMatchObject({ planId: "growth", templateVersion: 1, limits: { ...limits, maxTrainers: 4 }, enforcementEnabled: false, migrationState: "pending_migration" });
    expect(await assignStudioCommercialPlan(principal, saved.input)).toEqual(saved.result);
    expect((await db.collection("platformAuditEvents").where("studioId", "==", studioId).get()).size).toBe(4);
    expect((await db.doc(operationReceiptPath({ studioId: null }, saved.input.operationId)).get()).exists).toBe(true);
    await expect(assignStudioCommercialPlan(principal, { ...saved.input, reason: "Changed intent" })).rejects.toThrow("OPERATION_INTENT_CONFLICT");
  });
  it("rejects stale concurrent template edits without modifying the assigned studio", async () => {
    const { principal } = await fixture();
    await template(principal);
    const inputs = await Promise.all([20, 30].map(async maxCustomers => {
      const input = { planId: "growth", expectedVersion: 1, status: "active", defaults: { ...limits, maxCustomers } };
      return { ...input, operationId: await issueOperation(principal, "commercial.template.save", input) };
    }));
    const results = await Promise.allSettled(inputs.map(input => saveCommercialTemplate(principal, input)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
  });
  it("denies owners/staff and revoked Super Admins, including replay, without writes", async () => {
    const { principal, db } = await fixture();
    const saved = await template(principal);
    for (const role of ["owner", "staff"] as const) {
      await expect(saveCommercialTemplate({ ...principal, superAdmin: false, workspace: "/studio", roles: [role] }, saved.input)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    }
    await db.doc(`platformAdmins/${principal.uid}`).update({ status: "inactive" });
    await expect(saveCommercialTemplate(principal, saved.input)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    expect((await db.doc("platformPlans/growth").get()).data()?.version).toBe(1);
  });
  it("provisions without final numbers, accepts draft selection, and seeds exact membership counts", async () => {
    const { principal, db } = await fixture();
    await template(principal, "starter", 0, null);
    for (const commercialPlanId of [undefined, "starter"] as const) {
      const result = await provisionStudio(principal.uid, { name: "Phase 1 Studio", timezone: "Asia/Kolkata", ownerMode: "assign", ownerUid: randomUUID(), commercialPlanId });
      expect((await db.doc(`studios/${result.studioId}`).get()).data()?.commercial).toMatchObject({ planId: commercialPlanId ?? null, limits: null, migrationState: "pending_migration", enforcementEnabled: false });
      expect((await db.doc(`studios/${result.studioId}/usage/current`).get()).data()).toMatchObject({ schemaVersion: 1, activeCustomers: 0, activeTrainers: 0, membershipState: "ready" });
    }
  });
  it("assigns a draft without guessing limits and requires explicit update to apply new defaults", async () => {
    const { principal, studioId, db } = await fixture();
    await template(principal, "growth", 0, null);
    await assignment(principal, studioId);
    await template(principal, "growth", 1);
    expect((await db.doc(`studios/${studioId}`).get()).data()?.commercial.limits).toBeNull();
    await assignment(principal, studioId, "growth", 1, 2);
    expect((await db.doc(`studios/${studioId}`).get()).data()?.commercial.limits).toEqual({ ...limits, maxTrainers: 4 });
  });
  it("keeps stale assignment attempts and missing issued receipts from changing configuration", async () => {
    const { principal, studioId, db } = await fixture();
    await template(principal);
    await assignment(principal, studioId);
    const before = (await db.doc(`studios/${studioId}`).get()).data();
    await expect(assignment(principal, studioId)).rejects.toThrow("COMMERCIAL_STALE_VERSION");
    const raw = { studioId, planId: "growth", expectedRevision: 1, expectedTemplateVersion: 1, overrides: emptyCommercialOverrides(), reason: "Unissued operation", operationId: randomUUID() };
    await expect(assignStudioCommercialPlan(principal, raw)).rejects.toThrow("LEGACY_OPERATION_INTENT_UNVERIFIABLE");
    expect((await db.doc(`studios/${studioId}`).get()).data()).toEqual(before);
  });
  it("runs paginated dry-run reads without changing the studio or creating counters", async () => {
    const { studioId, db } = await fixture();
    const studio = db.doc(`studios/${studioId}`), batch = db.batch();
    for (let i = 0; i < 205; i++) batch.set(studio.collection("members").doc(`member-${i}`), { status: "active", roles: ["customer"] });
    await batch.commit();
    const before = (await studio.get()).data();
    const report = await runCommercialDryRun(["--dry-run", "--project=demo-studioflow", `--studio=${studioId}`], { ...process.env, FIREBASE_PROJECT_ID: "demo-studioflow" });
    expect(report).toMatchObject({ mode: "dry-run", activeCustomers: 205, monthlyActiveBookings: {}, enforcementEnabled: false });
    expect((await studio.get()).data()).toEqual(before);
    expect((await studio.collection("usage").get()).empty).toBe(true);
    expect((await studio.collection("commercialMigrations").get()).empty).toBe(true);
  });
});
