import { randomUUID } from "node:crypto";
import { initializeApp,deleteApp,type App } from "firebase-admin/app";
import { getFirestore,Timestamp } from "firebase-admin/firestore";
import { beforeAll,afterAll,afterEach,describe,it,expect,vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { cancelSubscription } from "./issued-operation-fixtures";
import * as recovery from "../lib/waitlist-recovery";
const enabled=/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST??"");
describe.skipIf(!enabled)("R-13 measured existing cancellation envelope",()=>{
 let app:App;beforeAll(()=>{app=initializeApp({projectId:"demo-studioflow"});});afterAll(async()=>{await deleteApp(app);});afterEach(()=>vi.restoreAllMocks());
 it("atomically cancels 128 reservations once, preserves original history and durably queues recovery",async()=>{
  // Isolate financial volume from post-commit queue draining; durable tasks are asserted below.
  vi.spyOn(recovery,"tryRecoverWaitlistSlot").mockResolvedValue(undefined);
  const db=getFirestore(app),studioId=`volume-${randomUUID()}`,root=`studios/${studioId}`,count=128,sub=db.doc(`${root}/subscriptions/sub`),batch=db.batch();
  const staff:Principal={uid:"staff",studioId,roles:["staff"],workspace:"/studio",email:null,superAdmin:false};
  batch.set(db.doc(root),{status:"active",timezone:"Asia/Kolkata"});batch.set(db.doc(`${root}/members/staff`),{status:"active",roles:["staff"]});batch.set(db.doc(`${root}/members/customer`),{status:"active",roles:["customer"],activeSubscriptionId:"sub",latestSubscriptionId:"sub"});batch.set(sub,{customerUid:"customer",status:"active",availableCredits:0,reservedCredits:count,endsAt:Timestamp.fromMillis(Date.now()+30*86400000)});
  for(let n=0;n<count;n++){const slotId=randomUUID(),bookingId=randomUUID(),op=randomUUID(),start=Timestamp.fromMillis(Date.now()+(n+2)*86400000);batch.set(db.doc(`${root}/slots/${slotId}`),{status:"published",capacity:8,confirmedBookingCount:1,startsAt:start,endsAt:Timestamp.fromMillis(start.toMillis()+3600000)});batch.set(db.doc(`${root}/bookings/${bookingId}`),{customerUid:"customer",slotId,subscriptionId:"sub",reservationLedgerId:`reservation-${op}`,operationId:op,status:"confirmed",slotStartsAt:start,slotEndsAt:Timestamp.fromMillis(start.toMillis()+3600000)});batch.set(sub.collection("ledger").doc(`reservation-${op}`),{action:"reservation",amount:-1,referenceId:bookingId,slotId,createdAt:Timestamp.now()});}await batch.commit();
  const original=(await sub.collection("ledger").get()).docs.map(d=>({id:d.id,data:d.data()})),operationId=randomUUID(),input={subscriptionId:"sub",mode:"immediate",reason:"Measured cancellation envelope",operationId},start=Date.now();await cancelSubscription(staff,input);const elapsedMs=Date.now()-start;
  expect((await sub.get()).data()).toMatchObject({status:"inactive",availableCredits:0,reservedCredits:0});expect((await db.collection(`${root}/bookings`).where("status","==","voided").get()).size).toBe(count);expect((await db.collection(`${root}/slots`).where("confirmedBookingCount","==",0).get()).size).toBe(count);expect((await db.collection(`${root}/waitlistRecovery`).get()).size).toBe(count);
  const ledger=await sub.collection("ledger").get();expect(ledger.size).toBe(257);expect(ledger.docs.filter(d=>d.data().action==="expiry").map(d=>d.data().amount)).toEqual([-128]);for(const row of original)expect((await sub.collection("ledger").doc(row.id).get()).data()).toEqual(row.data);
  const before=ledger.docs.map(d=>({id:d.id,data:d.data()}));await cancelSubscription(staff,input);expect((await sub.collection("ledger").get()).docs.map(d=>({id:d.id,data:d.data()}))).toEqual(before);expect((await db.doc(`${root}/members/customer`).get()).data()?.bookingPlacementRevision).toBe(count);
  console.info(`R-13 LOCAL envelope: ${count} reservations, ${elapsedMs}ms cancellation, ${ledger.size} total ledger rows, ${count} durable recovery tasks; no production throughput claim.`);
 },120000);
});
