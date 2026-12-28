import { createSlot, updateSlot } from "./issued-operation-fixtures";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Query, Timestamp, Transaction } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { slotSchema } from "../lib/schedule";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");

describe.skipIf(!enabled)("indexed trainer overlap checks", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  afterEach(() => vi.restoreAllMocks());

  async function fixture() {
    // Never create these records outside the localhost demo emulator.
    const db = getFirestore(app);
    const studioId = `schedule-overlap-${randomUUID()}`;
    const root = `studios/${studioId}`;
    const principal: Principal = { uid: "owner", studioId, roles: ["owner"], workspace: "/studio", superAdmin: false, email: null };
    const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const input = (overrides: Record<string, unknown> = {}) => ({ classId: "class", localDate: date, startTime: "10:00", endTime: "11:00", trainerUid: "trainer", capacity: 8, status: "published", operationId: randomUUID(), ...overrides });
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "UTC" });
    batch.set(db.doc(`${root}/members/owner`), { studioId, status: "active", roles: ["owner"] });
    batch.set(db.doc(`${root}/members/staff`), { studioId, status: "active", roles: ["staff"] });
    for (const uid of ["trainer", "trainer-2"]) batch.set(db.doc(`${root}/members/${uid}`), { studioId, status: "active", roles: ["trainer"], displayName: uid });
    batch.set(db.doc(`${root}/classes/class`), { name: "Reformer", status: "active", durationMinutes: 60 });
    await batch.commit();
    async function seed(overrides: Record<string, unknown> = {}) {
      const values = input(overrides);
      const id = String(values.operationId);
      await db.doc(`${root}/slots/${id}`).set({ ...values, confirmedBookingCount: 0, timezone: "UTC", startsAt: Timestamp.fromDate(new Date(`${values.localDate}T${values.startTime}:00Z`)), endsAt: Timestamp.fromDate(new Date(`${values.localDate}T${values.endTime}:00Z`)) });
      return id;
    }
    return { db, root, studioId, principal, date, input, seed };
  }

  it("does not return historical or closed slots to the overlap validator", async () => {
    const f = await fixture();
    for (let offset = 0; offset < 700; offset += 350) {
      const batch = f.db.batch();
      for (let index = offset; index < offset + 350; index++) {
        const historical = index < 600;
        const starts = historical ? Date.now() - (1000 - index) * 86_400_000 : Date.parse(`${f.date}T10:00:00Z`);
        batch.set(f.db.doc(`${f.root}/slots/history-${index}`), { trainerUid: "trainer", status: historical ? index % 2 ? "draft" : "published" : index % 2 ? "cancelled" : "completed", startsAt: Timestamp.fromMillis(starts), endsAt: Timestamp.fromMillis(starts + 3_600_000) });
      }
      await batch.commit();
    }
    const reads = vi.spyOn(Transaction.prototype, "get");
    const id = await createSlot(f.principal, f.input());
    const queryResults = await Promise.all(reads.mock.calls.flatMap((args, index) => args[0] instanceof Query ? [(reads.mock.results[index] as { value: Promise<{ size: number }> }).value] : []));
    expect(queryResults).toHaveLength(1);
    expect(queryResults[0].size).toBe(0);
    expect((await f.db.doc(`${f.root}/slots/${id}`).get()).exists).toBe(true);
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()).toMatchObject({ scheduleRevision: 1, roles: ["trainer"], status: "active" });
  });

  it("allows exact adjacency while rejecting every interval overlap for the same trainer", async () => {
    const f = await fixture();
    await f.seed();
    await createSlot(f.principal, f.input({ startTime: "09:00", endTime: "10:00" }));
    await createSlot(f.principal, f.input({ startTime: "11:00", endTime: "12:00" }));
    for (const [startTime, endTime] of [["10:15", "10:45"], ["09:30", "10:30"], ["10:30", "11:30"], ["08:00", "13:00"], ["10:00", "11:00"]]) {
      await expect(createSlot(f.principal, f.input({ startTime, endTime }))).rejects.toThrow("TRAINER_SLOT_OVERLAP");
    }
    await createSlot(f.principal, f.input({ trainerUid: "trainer-2" }));
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(2);
  });

  it("detects long legacy intervals crossing midnight without a duration assumption", async () => {
    const f = await fixture();
    await f.db.doc(`${f.root}/slots/long-legacy`).set({ trainerUid: "trainer", status: "published", startsAt: Timestamp.fromMillis(Date.parse(`${f.date}T10:00:00Z`) - 36 * 3_600_000), endsAt: Timestamp.fromDate(new Date(`${f.date}T10:30:00Z`)) });
    await expect(createSlot(f.principal, f.input())).rejects.toThrow("TRAINER_SLOT_OVERLAP");
  });

  it("excludes the edited slot itself without missing a second overlapping result", async () => {
    const f = await fixture();
    const slotId = await createSlot(f.principal, f.input());
    const reads = vi.spyOn(Transaction.prototype, "get");
    const edit = { ...f.input(), slotId };
    await updateSlot(f.principal, edit);
    const results = await Promise.all(reads.mock.calls.flatMap((args, index) => args[0] instanceof Query ? [(reads.mock.results[index] as { value: Promise<{ size: number }> }).value] : []));
    expect(results.map(result => result.size)).toEqual([1]);
    reads.mockRestore();
    await f.seed({ startTime: "10:30", endTime: "11:30", status: "draft" });
    await expect(updateSlot(f.principal, { ...edit, operationId: randomUUID() })).rejects.toThrow("TRAINER_SLOT_OVERLAP");
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(2);
  });

  it("serializes competing creates in an initially empty interval", async () => {
    const f = await fixture();
    const inputs = [f.input(), f.input({ startTime: "10:30", endTime: "11:30" })];
    const actors = [f.principal, { ...f.principal, uid: "staff", roles: ["staff"] as Principal["roles"] }];
    const results = await Promise.allSettled(inputs.map(async (input, index) => {
      try { return await createSlot(actors[index], input); }
      catch (error) {
        // Existing emulator-only closed-transaction response; retry the SAME issued intent.
        if ((error as {code?:number}).code !== 3 || !(error as Error).message.includes("Transaction is invalid or closed")) throw error;
        return createSlot(actors[index], input);
      }
    }));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason.message).toBe("TRAINER_SLOT_OVERLAP");
    expect((await f.db.collection(`${f.root}/slots`).get()).size).toBe(1);
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(1);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(1);
  }, 30_000);

  it("serializes two edits moving different slots into the same free period", async () => {
    const f = await fixture();
    const a = await f.seed({ startTime: "08:00", endTime: "09:00" });
    const b = await f.seed({ startTime: "14:00", endTime: "15:00" });
    const results = await Promise.allSettled([
      updateSlot(f.principal, { ...f.input(), slotId: a }),
      updateSlot(f.principal, { ...f.input({ startTime: "10:30", endTime: "11:30" }), slotId: b }),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason.message).toBe("TRAINER_SLOT_OVERLAP");
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(1);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(1);
  }, 30_000);

  it("coordinates reassignment and a simultaneous create for the target trainer", async () => {
    const f = await fixture();
    const slotId = await f.seed({ startTime: "08:00", endTime: "09:00" });
    const results = await Promise.allSettled([
      updateSlot(f.principal, { ...f.input({ trainerUid: "trainer-2" }), slotId }),
      createSlot(f.principal, f.input({ trainerUid: "trainer-2", startTime: "10:30", endTime: "11:30" })),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect((results.find(result => result.status === "rejected") as PromiseRejectedResult).reason.message).toBe("TRAINER_SLOT_OVERLAP");
    expect((await f.db.collection(`${f.root}/slots`).where("trainerUid", "==", "trainer-2").get()).size).toBe(1);
  }, 30_000);

  it("allows adjacent creates after a concurrent attempt and safe request retry", async () => {
    const f = await fixture();
    const inputs = [f.input(), f.input({ startTime: "11:00", endTime: "12:00" })];
    const results = await Promise.allSettled(inputs.map(input => createSlot(f.principal, input)));
    for (const [index, result] of results.entries()) {
      if (result.status === "fulfilled") continue;
      // The local emulator sometimes closes a contended transaction with code 3
      // instead of the retryable ABORTED code. Simulate the existing UI's retry
      // with the same operation ID; never accept an overlap/business rejection.
      expect(result.reason.code).toBe(3);
      expect(result.reason.message).toContain("Transaction is invalid or closed");
      await createSlot(f.principal, inputs[index]);
    }
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(2);
    expect((await f.db.collection(`${f.root}/slots`).get()).size).toBe(2);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(2);
  }, 30_000);

  it("does not repeat the revision or audit on operation retries", async () => {
    const f = await fixture();
    const input = f.input();
    const slotId = await createSlot(f.principal, input);
    expect(await createSlot(f.principal, input)).toBe(slotId);
    const edit = { ...f.input(), slotId };
    await updateSlot(f.principal, edit);
    await updateSlot(f.principal, edit);
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(2);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(2);
  });

  it("preserves booked-slot capacity and experience guards while allowing a capacity increase", async () => {
    const f = await fixture();
    const slotId = await f.seed();
    await f.db.doc(`${f.root}/slots/${slotId}`).update({ confirmedBookingCount: 2 });
    const edit = (overrides: Record<string, unknown> = {}) => ({ ...f.input(overrides), slotId });
    await expect(updateSlot(f.principal, edit({ capacity: 1 }))).rejects.toThrow("CAPACITY_BELOW_BOOKINGS");
    for (const change of [{ startTime: "11:00", endTime: "12:00" }, { trainerUid: "trainer-2" }, { status: "draft" }]) {
      await expect(updateSlot(f.principal, edit(change))).rejects.toThrow("SLOT_HAS_BOOKINGS");
    }
    await updateSlot(f.principal, edit({ capacity: 9 }));
    expect((await f.db.doc(`${f.root}/slots/${slotId}`).get()).data()).toMatchObject({ capacity: 9, confirmedBookingCount: 2, startTime: "10:00", endTime: "11:00", trainerUid: "trainer" });
    expect((await f.db.doc(`${f.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(1);
  });

  it("checks current actor, trainer, studio and class eligibility inside the mutation", async () => {
    const f = await fixture();
    const actor = f.db.doc(`${f.root}/members/owner`);
    const trainer = f.db.doc(`${f.root}/members/trainer`);
    await actor.update({ status: "inactive" });
    await expect(createSlot(f.principal, f.input())).rejects.toThrow("MEMBERSHIP_INACTIVE");
    await actor.update({ status: "active", roles: ["customer"] });
    await expect(createSlot(f.principal, f.input())).rejects.toThrow("FORBIDDEN_SCHEDULE");
    await actor.update({ roles: ["owner"] });
    await trainer.update({ status: "inactive" });
    await expect(createSlot(f.principal, f.input())).rejects.toThrow("TRAINER_NOT_ELIGIBLE");
    await trainer.update({ status: "active" });
    await f.db.doc(f.root).update({ status: "deactivated" });
    await expect(createSlot(f.principal, f.input())).rejects.toThrow("INACTIVE_STUDIO");
    await f.db.doc(f.root).update({ status: "active" });
    await f.db.doc(`${f.root}/classes/class`).update({ status: "retired" });
    await expect(createSlot(f.principal, f.input())).rejects.toThrow("CLASS_UNAVAILABLE");
    expect((await f.db.collection(`${f.root}/slots`).get()).empty).toBe(true);
    expect((await trainer.get()).data()?.scheduleRevision).toBeUndefined();
  });

  it("keeps identical trainer and slot IDs independent across studios and rejects path-shaped IDs", async () => {
    const a = await fixture();
    const b = await fixture();
    const input = a.input();
    expect(await createSlot(a.principal, input)).toBe(input.operationId);
    expect(await createSlot(b.principal, input)).toBe(input.operationId);
    expect((await a.db.doc(`${a.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(1);
    expect((await b.db.doc(`${b.root}/members/trainer`).get()).data()?.scheduleRevision).toBe(1);
    expect(slotSchema.safeParse(a.input({ trainerUid: "../other-studio" })).success).toBe(false);
    await expect(createSlot(a.principal, a.input({ classId: "class/nested/id" }))).rejects.toThrow();
  });
});
