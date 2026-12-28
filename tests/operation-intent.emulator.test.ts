import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { issueOperation, operationReceiptPath, promotionReceipt } from "../lib/operation-receipts";
import * as admin from "../lib/firebase/admin";
import { createTeamInvitation, reissueTeamInvitation } from "../lib/team";
import { joinWaitlist, withdrawWaitlist } from "../lib/waitlist";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking } from "../lib/bookings";
import { adjustCredits, pauseSubscription, resumeSubscription, renewSubscription } from "../lib/entitlements";
import { markAttendance } from "../lib/attendance";
import { updateSlot } from "../lib/schedule";
import { bookingDocumentId } from "../lib/booking-logic";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222", c = "33333333-3333-4333-8333-333333333333";
describe.skipIf(!enabled)("R-02-B issued operation intent", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `intent-${randomUUID()}`, root = `studios/${studioId}`;
    const customer: Principal = { uid: "customer", studioId, roles: ["customer"], workspace: "/customer", email: null, superAdmin: false };
    const staff: Principal = { ...customer, uid: "staff", roles: ["staff"], workspace: "/studio" };
    const batch = db.batch(); batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    for (const [uid, roles] of [["customer", ["customer"]], ["other", ["customer"]], ["staff", ["staff"]], ["trainer", ["trainer"]]] as const) {
      batch.set(db.doc(`${root}/members/${uid}`), { studioId, roles: [...roles], status: "active", activeSubscriptionId: uid });
    }
    for (const uid of ["customer", "other"]) batch.set(db.doc(`${root}/subscriptions/${uid}`), { customerUid: uid, status: "active", availableCredits: 8, reservedCredits: 0, pauseDaysUsed: 0, endsAt: Timestamp.fromMillis(Date.now() + 30 * 86400000), historicalTerms: { durationMonths: 2 } });
    batch.set(db.doc(`${root}/plans/plan`), { name: "Next", status: "active", creditAllocation: 8, validityDays: 30, pricePaise: 0 });
    for (const id of [a,b,c]) batch.set(db.doc(`${root}/slots/${id}`), { status: "published", capacity: 8, confirmedBookingCount: 0, trainerUid: "trainer", startsAt: Timestamp.fromMillis(Date.now() + 3 * 86400000), endsAt: Timestamp.fromMillis(Date.now() + 3 * 86400000 + 3600000) });
    await batch.commit(); return { db, root, customer, staff };
  }
  async function book(f: Awaited<ReturnType<typeof fixture>>, slotId=a) {
    const operationId = await issueOperation(f.customer, "booking.create", { slotId });
    return { input: { slotId, operationId }, result: await createBooking(f.customer, { slotId, operationId }) };
  }
  it("server issues a fresh ID, commits it with one effect and replays the same intent", async () => {
    const f=await fixture(), made=await book(f);
    expect(await createBooking(f.customer,made.input)).toEqual({ ...made.result,idempotent:true });
    expect((await f.db.doc(operationReceiptPath(f.customer,made.input.operationId)).get()).data()).toMatchObject({ status:"committed",kind:"booking.create",context:{subscriptionId:"customer"} });
    expect((await f.db.collection(`${f.root}/subscriptions/customer/ledger`).get()).size).toBe(1);
  });
  it("rejects a changed Slot and preserves R-02-A's typed collision", async()=>{
    const f=await fixture(), made=await book(f);
    await expect(createBooking(f.customer,{...made.input,slotId:b})).rejects.toMatchObject({code:"RESERVATION_OPERATION_CONFLICT"});
    expect((await f.db.doc(`${f.root}/slots/${b}`).get()).data()?.confirmedBookingCount).toBe(0);
  });
  it("keeps original funding after renewal, and cannot spend the ID on the new subscription",async()=>{
    const f=await fixture(), made=await book(f);
    await f.db.doc(`${f.root}/subscriptions/customer`).update({endsAt:Timestamp.fromMillis(Date.now()-1000)});
    const op=await issueOperation(f.staff,"subscription.renew",{customerUid:"customer",planId:"plan"});
    const id=await renewSubscription(f.staff,{customerUid:"customer",planId:"plan",operationId:op});
    expect(await createBooking(f.customer,made.input)).toMatchObject({bookingId:made.result.bookingId,idempotent:true});
    await expect(createBooking(f.customer,{...made.input,slotId:b})).rejects.toMatchObject({code:"RESERVATION_OPERATION_CONFLICT"});
    expect((await f.db.doc(`${f.root}/subscriptions/${id}`).get()).data()).toMatchObject({availableCredits:8,reservedCredits:0});
  });
  it("rejects another customer, another Studio and another operation type",async()=>{
    const f=await fixture(), other=await fixture(), made=await book(f);
    await expect(createBooking({...f.customer,uid:"other"},made.input)).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    await expect(createBooking(other.customer,made.input)).rejects.toMatchObject({code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"});
    await expect(cancelCustomerBooking(f.customer,{bookingId:made.result.bookingId,operationId:made.input.operationId})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
  });
  it("binds cancellation to the original Booking and replays its recorded financial outcome",async()=>{
    const f=await fixture(), first=await book(f), second=await book(f,b);
    const op=await issueOperation(f.customer,"booking.cancel",{bookingId:first.result.bookingId});
    const input={bookingId:first.result.bookingId,operationId:op};
    const result=await cancelCustomerBooking(f.customer,input);
    expect(await cancelCustomerBooking(f.customer,input)).toEqual({...result,idempotent:true});
    await expect(cancelCustomerBooking(f.customer,{...input,bookingId:second.result.bookingId})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    expect((await f.db.doc(`${f.root}/bookings/${second.result.bookingId}`).get()).data()?.status).toBe("confirmed");
  });
  it("binds both reschedule source and destination without another reservation",async()=>{
    const f=await fixture(), first=await book(f), second=await book(f,c);
    const op=await issueOperation(f.customer,"booking.reschedule",{bookingId:first.result.bookingId,targetSlotId:b});
    const input={bookingId:first.result.bookingId,targetSlotId:b,operationId:op};
    const result=await rescheduleCustomerBooking(f.customer,input);
    expect(await rescheduleCustomerBooking(f.customer,input)).toEqual({...result,idempotent:true});
    await expect(rescheduleCustomerBooking(f.customer,{...input,targetSlotId:c})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    await expect(rescheduleCustomerBooking(f.customer,{...input,bookingId:second.result.bookingId})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.reservedCredits).toBe(2);
  });
  it("rejects unknown unissued IDs without first treating absence as fresh intent",async()=>{
    const f=await fixture();
    await expect(createBooking(f.customer,{slotId:a,operationId:randomUUID()})).rejects.toMatchObject({code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"});
    expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);
  });
  it("adopts complete legacy evidence but refuses incomplete legacy history",async()=>{
    const f=await fixture(), op=randomUUID(), id=bookingDocumentId(a,"customer",op), ledger=`reservation-${op}`;
    await f.db.doc(`${f.root}/bookings/${id}`).set({operationId:op,customerUid:"customer",slotId:a,subscriptionId:"customer",reservationLedgerId:ledger,status:"confirmed"});
    await f.db.doc(`${f.root}/subscriptions/customer/ledger/${ledger}`).set({action:"reservation",referenceId:id,slotId:a,actorUid:"customer",amount:-1});
    expect(await createBooking(f.customer,{slotId:a,operationId:op})).toMatchObject({bookingId:id,idempotent:true});
    expect((await f.db.doc(operationReceiptPath(f.customer,op)).get()).data()?.provenance).toBe("verified_legacy");
    await expect(updateSlot(f.staff,{slotId:b,operationId:randomUUID(),localDate:"2027-01-01",startTime:"09:00",endTime:"10:00",trainerUid:"trainer",capacity:8,status:"published"})).rejects.toMatchObject({code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"});
  });
  it("serializes identical retries and conflicting target intents on one receipt",async()=>{
    const f=await fixture(), op=await issueOperation(f.customer,"booking.create",{slotId:a}), input={slotId:a,operationId:op};
    const outcomes=await Promise.allSettled([createBooking(f.customer,input),createBooking(f.customer,input),createBooking(f.customer,{...input,slotId:b})]);
    expect(outcomes.filter(o=>o.status==="fulfilled")).toHaveLength(2);
    expect(outcomes.filter(o=>o.status==="rejected").map(o=>o.reason.code)).toEqual(["RESERVATION_OPERATION_CONFLICT"]);
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({availableCredits:7,reservedCredits:1});
    expect((await f.db.collection(`${f.root}/subscriptions/customer/ledger`).get()).size).toBe(1);
  });
  it("binds adjustment amount, reason and subscription",async()=>{
    const f=await fixture(), request={subscriptionId:"customer",amount:2,reason:"Correction"};
    const op=await issueOperation(f.staff,"credit.adjust",request), input={...request,operationId:op};
    await adjustCredits(f.staff,input); await adjustCredits(f.staff,input);
    for (const change of [{amount:3},{reason:"Other"},{subscriptionId:"other"}]) await expect(adjustCredits(f.staff,{...input,...change})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.availableCredits).toBe(10);
  });
  it("binds attendance outcome and preserves one consumption",async()=>{
    const f=await fixture(), made=await book(f);
    await f.db.doc(`${f.root}/slots/${a}`).update({startsAt:Timestamp.fromMillis(Date.now()-1000),endsAt:Timestamp.fromMillis(Date.now()+3600000)});
    const request={slotId:a,bookingId:made.result.bookingId,outcome:"attended"};
    const op=await issueOperation(f.staff,"attendance.mark",request), input={...request,operationId:op};
    await markAttendance(f.staff,input); expect(await markAttendance(f.staff,input)).toMatchObject({idempotent:true});
    await expect(markAttendance(f.staff,{...input,outcome:"no-show"})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    expect((await f.db.collection(`${f.root}/subscriptions/customer/ledger`).where("action","==","consumption").get()).size).toBe(1);
  });
  it("preserves pause/resume accounting and binds pause days",async()=>{
    const f=await fixture(), op=await issueOperation(f.customer,"subscription.pause",{subscriptionId:"customer",pauseDays:2});
    const input={subscriptionId:"customer",pauseDays:2,operationId:op};
    await pauseSubscription(f.customer,input); await pauseSubscription(f.customer,input);
    await expect(pauseSubscription(f.customer,{...input,pauseDays:3})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    const resume=await issueOperation(f.customer,"subscription.resume",{subscriptionId:"customer"});
    await resumeSubscription(f.customer,{subscriptionId:"customer",operationId:resume});
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({status:"active",availableCredits:8,reservedCredits:0});
  });
  it("rejects a funding change between issuance and execution without a ledger effect", async () => {
    const f = await fixture();
    const operationId = await issueOperation(f.customer, "booking.create", { slotId: a });
    const original = (await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()!;
    await f.db.doc(`${f.root}/subscriptions/renewed`).set(original);
    await f.db.doc(`${f.root}/members/customer`).update({ activeSubscriptionId: "renewed" });
    await expect(createBooking(f.customer, { operationId, slotId: a })).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
    expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);
    expect((await f.db.collection(`${f.root}/subscriptions/renewed/ledger`).get()).empty).toBe(true);
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toEqual(original);
  });
  it("does not let an old withdrawal retry withdraw a new waitlist cycle", async () => {
    const f = await fixture();
    await f.db.doc(`${f.root}/slots/${a}`).update({ confirmedBookingCount: 8 });
    const first = await issueOperation(f.customer, "waitlist.join", { slotId: a });
    await joinWaitlist(f.customer, { slotId: a, operationId: first });
    const withdrawal = await issueOperation(f.customer, "waitlist.withdraw", { slotId: a });
    await withdrawWaitlist(f.customer, { slotId: a, operationId: withdrawal });
    const next = await issueOperation(f.customer, "waitlist.join", { slotId: a });
    await joinWaitlist(f.customer, { slotId: a, operationId: next });
    await withdrawWaitlist(f.customer, { slotId: a, operationId: withdrawal });
    expect((await f.db.doc(`${f.root}/waitlists/${a}_customer`).get()).data()).toMatchObject({ status: "active", operationId: next });
    expect((await f.db.collection(`${f.root}/subscriptions/customer/ledger`).get()).empty).toBe(true);
  });
  it("binds system promotion identity to the original queue cycle and subscription", async () => {
    const f = await fixture(), operationId = "waitlist-promotion-test-cycle";
    const context = { entryId: "entry", cycle: "cycle", customerUid: "customer", slotId: a, subscriptionId: "customer" };
    await f.db.runTransaction(async tx => { const commit = await promotionReceipt(tx, f.customer.studioId!, operationId, context); commit!("booking"); });
    expect(await f.db.runTransaction(tx => promotionReceipt(tx, f.customer.studioId!, operationId, context))).toBeNull();
    await expect(f.db.runTransaction(tx => promotionReceipt(tx, f.customer.studioId!, operationId, { ...context, subscriptionId: "other" }))).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
  });
  it("replays invitation metadata without secrets, token rotation, or another account lookup", async () => {
    const f = await fixture(), owner: Principal = { ...f.staff, roles: ["owner"] };
    await f.db.doc(`${f.root}/members/staff`).update({ roles: ["owner"] });
    const lookup = vi.fn().mockRejectedValue({ code: "auth/user-not-found" });
    const authSpy = vi.spyOn(admin, "getAdminAuth").mockReturnValue({ getUserByEmail: lookup } as unknown as ReturnType<typeof admin.getAdminAuth>);
    try {
      const request = { email: "customer@example.com", displayName: "Customer", roles: ["customer"] };
      const operationId = await issueOperation(owner, "invitation.create", request);
      const input = { ...request, operationId };
      const first = await createTeamInvitation(owner, input);
      expect(first.secret).toBeTypeOf("string");
      const path = `${f.root}/invitations/${operationId}`, original = (await f.db.doc(path).get()).data()!;
      expect(await createTeamInvitation(owner, input)).toMatchObject({ secret: null, secretUnavailable: true });
      expect(lookup).toHaveBeenCalledTimes(1);
      expect((await f.db.doc(path).get()).data()).toEqual(original);
      await expect(createTeamInvitation(owner, { ...input, roles: ["staff"] })).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
      const reissueId = await issueOperation(owner, "invitation.reissue", { invitationId: operationId });
      const reissue = { invitationId: operationId, operationId: reissueId };
      expect((await reissueTeamInvitation(owner, reissue)).secret).toBeTypeOf("string");
      const renewed = (await f.db.doc(path).get()).data();
      expect(await reissueTeamInvitation(owner, reissue)).toMatchObject({ secret: null, secretUnavailable: true });
      expect((await f.db.doc(path).get()).data()).toEqual(renewed);
      const receipt = (await f.db.doc(operationReceiptPath(owner, reissueId)).get()).data();
      expect(receipt?.result).toBeNull();
      expect(receipt).not.toHaveProperty("secret");
    } finally { authSpy.mockRestore(); }
  });
  it("rejects incomplete historical reservations and never overwrites their ledger history", async () => {
    const f = await fixture(), operationId = randomUUID(), ledgerId = `reservation-${operationId}`;
    const bookingId = bookingDocumentId(a, "customer", operationId);
    const original = { action: "reservation", amount: -1, referenceId: bookingId }; // missing Slot and actor
    const ref = f.db.doc(`${f.root}/subscriptions/customer/ledger/${ledgerId}`);
    await ref.set(original);
    await f.db.doc(`${f.root}/bookings/${bookingId}`).set({ operationId, customerUid: "customer", slotId: a, subscriptionId: "customer", reservationLedgerId: ledgerId, status: "confirmed" });
    await expect(createBooking(f.customer, { slotId: a, operationId })).rejects.toMatchObject({ code: "LEGACY_OPERATION_INTENT_UNVERIFIABLE" });
    expect((await ref.get()).data()).toEqual(original);
    expect((await f.db.doc(operationReceiptPath(f.customer, operationId)).get()).exists).toBe(false);
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
  });
  it("rechecks a trainer's Slot assignment before replaying attendance", async () => {
    const f = await fixture(), made = await book(f);
    await f.db.doc(`${f.root}/slots/${a}`).update({ startsAt: Timestamp.fromMillis(Date.now()-1000), endsAt: Timestamp.fromMillis(Date.now()+3600000) });
    const trainer: Principal = { ...f.customer, uid: "trainer", roles: ["trainer"], workspace: "/trainer" };
    const request = { slotId: a, bookingId: made.result.bookingId, outcome: "attended" };
    const operationId = await issueOperation(trainer, "attendance.mark", request);
    await markAttendance(trainer, { ...request, operationId });
    await f.db.doc(`${f.root}/slots/${a}`).update({ trainerUid: "another-trainer" });
    await expect(markAttendance(trainer, { ...request, operationId })).rejects.toThrow("FORBIDDEN_ATTENDANCE");
    expect((await f.db.collection(`${f.root}/subscriptions/customer/ledger`).where("action","==","consumption").get()).size).toBe(1);
  });
  it("does not trust an occupied ledger just because a new receipt was issued", async () => {
    const f = await fixture(), request = { subscriptionId: "customer", amount: 2, reason: "Correction" };
    const operationId = await issueOperation(f.staff, "credit.adjust", request);
    const ref = f.db.doc(`${f.root}/subscriptions/customer/ledger/adjustment-${operationId}`);
    const historical = { action: "manual_adjustment", amount: 9, actorUid: "someone-else", referenceId: "customer", reason: "Older operation" };
    await ref.set(historical);
    await expect(adjustCredits(f.staff, { ...request, operationId })).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
    expect((await ref.get()).data()).toEqual(historical);
    expect((await f.db.doc(operationReceiptPath(f.staff, operationId)).get()).data()?.status).toBe("issued");
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.availableCredits).toBe(8);
  });
  it("does not let an uncommitted renewal intent renew a later subscription term", async () => {
    const f = await fixture(), request = { customerUid: "customer", planId: "plan" };
    await f.db.doc(`${f.root}/subscriptions/customer`).update({ endsAt: Timestamp.fromMillis(Date.now()-1000) });
    const stale = await issueOperation(f.staff, "subscription.renew", request);
    const replacement = await issueOperation(f.staff, "subscription.renew", request);
    const renewed = await renewSubscription(f.staff, { ...request, operationId: replacement });
    await f.db.doc(`${f.root}/subscriptions/${renewed}`).update({ endsAt: Timestamp.fromMillis(Date.now()-1000), effectiveEndsAt: Timestamp.fromMillis(Date.now()-1000) });
    await expect(renewSubscription(f.staff, { ...request, operationId: stale })).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
    expect((await f.db.doc(`${f.root}/subscriptions/${stale}`).get()).exists).toBe(false);
    expect((await f.db.doc(`${f.root}/subscriptions/${renewed}`).get()).data()).toMatchObject({ availableCredits: 8 });
  });
});
