import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeAll, afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { issueOperation, operationReceiptPath } from "../lib/operation-receipts";
import { operationFields, type OperationKind } from "../lib/operation-intent";
import * as admin from "../lib/firebase/admin";
import * as bookings from "../lib/bookings";
import * as entitlements from "../lib/entitlements";
import * as attendance from "../lib/attendance";
import * as waitlist from "../lib/waitlist";
import * as schedule from "../lib/schedule";
import * as incidents from "../lib/incidents";
import * as team from "../lib/team";
import { createBrandPalette } from "../lib/brand-palettes";
import * as recovery from "../lib/waitlist-recovery";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222";
type Input = Record<string, unknown>;
type Service = (p: Principal, raw: unknown) => Promise<unknown>;

describe.skipIf(!enabled)("R-02 closure: operation-family conflicts and legacy replay", () => {
  let app: App;
  const roots: string[] = [];
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterEach(async () => {
    vi.restoreAllMocks();
    // Source follow-up tasks from fixtures must not leak into later global worker scans.
    for (const root of roots.splice(0)) {
      const tasks = await getFirestore(app).collection(`${root}/waitlistRecovery`).get();
      for (const task of tasks.docs) await task.ref.update({ state: "complete", leaseToken: FieldValue.delete() });
    }
  });
  afterAll(async () => { await deleteApp(app); });

  async function fixture() {
    const db = getFirestore(app), studioId = `closure-${randomUUID()}`, root = `studios/${studioId}`;
    roots.push(root);
    const customer: Principal = { uid: "customer", email: null, studioId, roles: ["customer"], workspace: "/customer", superAdmin: false };
    const owner: Principal = { ...customer, uid: `owner-${randomUUID()}`, roles: ["owner"], workspace: "/studio" };
    const other: Principal = { ...customer, uid: "other" };
    const platform: Principal = { ...owner, studioId: null, roles: [], superAdmin: true, workspace: "/super-admin" };
    const date = new Date(Date.now()+20*86400000).toISOString().slice(0,10);
    const batch = db.batch(); batch.set(db.doc(root), { status: "active", timezone: "UTC" });
    for (const p of [customer, other, owner]) batch.set(db.doc(`${root}/members/${p.uid}`), { status: "active", roles: p.roles, ...(p === owner ? {} : { activeSubscriptionId: p.uid, latestSubscriptionId: p.uid }) });
    batch.set(db.doc(`${root}/members/new-customer`), { status: "active", roles: ["customer"] });
    for (const uid of ["customer","other"]) batch.set(db.doc(`${root}/subscriptions/${uid}`), { customerUid: uid, status: "active", availableCredits: 8, reservedCredits: 0, pauseDaysUsed: 0, endsAt: Timestamp.fromMillis(Date.now()+60*86400000), historicalTerms: { durationMonths: 2, planId: "plan-a" } });
    for (const id of ["plan-a","plan-b"]) batch.set(db.doc(`${root}/plans/${id}`), { name: id, status: "active", creditAllocation: 8, pricePaise: 10000, durationMonths: 2 });
    for (const id of ["class-a","class-b"]) batch.set(db.doc(`${root}/classes/${id}`), { name: id, durationMinutes: 50, status: "active" });
    for (const uid of ["trainer","trainer-2"]) batch.set(db.doc(`${root}/members/${uid}`), { status: "active", roles: ["trainer"], displayName: uid });
    for (const id of [a,b]) batch.set(db.doc(`${root}/slots/${id}`), { status: "published", classId: "class-a", capacity: 1, confirmedBookingCount: 0, trainerUid: "trainer", startsAt: Timestamp.fromMillis(Date.now()+3*86400000), endsAt: Timestamp.fromMillis(Date.now()+3*86400000+3600000) });
    batch.set(db.doc(`platformAdmins/${owner.uid}`), { status: "active" });
    await batch.commit();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    return { db, studioId, root, customer, owner, other, platform, date };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function execute(f: Fixture, kind: OperationKind, input: Input, service: Service, p=f.owner) {
    const operationId = await issueOperation(p,kind,input), raw = {...input,operationId};
    return { raw, result: await service(p,raw) };
  }
  async function book(f: Fixture, slotId=a, p=f.customer) {
    return (await execute(f,"booking.create",{slotId},bookings.createBooking,p)).result as {bookingId:string};
  }
  async function snapshot(f: Fixture, paletteId?: string) {
    const names = ["members","bookings","subscriptions","plans","classes","slots","incidents","incidentPolicies","waitlists","invitations","auditEvents"];
    const groups = await Promise.all(names.map(async name => {
      const snap = await f.db.collection(`${f.root}/${name}`).get();
      return [name,snap.docs.map(d=>({id:d.id,data:d.data()}))] as const;
    }));
    const subs = await f.db.collection(`${f.root}/subscriptions`).get();
    const ledger = await Promise.all(subs.docs.map(async sub => ({id:sub.id,ledger:(await sub.ref.collection("ledger").get()).docs.map(d=>({id:d.id,data:d.data()}))})));
    return {groups,ledger,...(paletteId ? {
      palette:(await f.db.doc(`brandPalettes/${paletteId}`).get()).data(),
      platformAudit:(await f.db.collection("platformAuditEvents").where("actorUid","==",f.owner.uid).get()).docs.map(d=>({id:d.id,data:d.data()})),
    } : {})};
  }
  async function prepareAttendance(f: Fixture, correction=false) {
    const made = await book(f);
    await f.db.doc(`${f.root}/slots/${a}`).update({ startsAt:Timestamp.fromMillis(Date.now()-1000),endsAt:Timestamp.fromMillis(Date.now()+3600000) });
    if (correction) await execute(f,"attendance.mark",{slotId:a,bookingId:made.bookingId,outcome:"no-show"},attendance.markAttendance);
    return {slotId:a,bookingId:made.bookingId,outcome:"attended",...(correction?{reason:"Roster correction"}:{})};
  }
  async function prepareQueue(f: Fixture) {
    await book(f);
    const input = {slotId:a};
    await execute(f,"waitlist.join",input,waitlist.joinWaitlist,f.other);
    return `${a}_${f.other.uid}`;
  }
  async function prepareIncident(f: Fixture, reverse=false) {
    await f.db.doc(`${f.root}/bookings/incident-booking`).set({slotId:a,customerUid:"customer",subscriptionId:"customer",reservationLedgerId:"reservation-incident",status:"attended"});
    await f.db.doc(`${f.root}/incidents/incident-a`).set({customerUid:"customer",bookingId:"incident-booking",type:reverse?"no-show":"late-cancellation",status:"active",sourceTimestamp:Timestamp.now(),createdAt:Timestamp.now()});
    return {incidentId:"incident-a"};
  }
  type Case = {kind:OperationKind; service:Service; input:(f:Fixture)=>Input|Promise<Input>; changes:Input[]; actor?:(f:Fixture)=>Principal; legacy:"adopt"|"review"};
  // Handwritten intent examples, independent of operationFields. Mutations stay schema-valid.
  const cases: Case[] = [
    {kind:"subscription.assign",service:entitlements.assignSubscription,input:()=>({customerUid:"new-customer",planId:"plan-a"}),changes:[{customerUid:"other"},{planId:"plan-b"}],legacy:"adopt"},
    {kind:"subscription.renew",service:entitlements.renewSubscription,input:async f=>{await f.db.doc(`${f.root}/subscriptions/customer`).update({endsAt:Timestamp.fromMillis(Date.now()-1000)});return{customerUid:"customer",planId:"plan-a"};},changes:[{customerUid:"other"},{planId:"plan-b"}],legacy:"adopt"},
    {kind:"subscription.cancel",service:entitlements.cancelSubscription,input:()=>({subscriptionId:"customer",mode:"end_of_term",reason:"Term ending"}),changes:[{subscriptionId:"other"},{mode:"immediate"},{reason:"Changed reason"}],legacy:"review"},
    {kind:"subscription.pause",service:entitlements.pauseSubscription,input:()=>({subscriptionId:"customer",pauseDays:2}),changes:[{subscriptionId:"other"},{pauseDays:3}],legacy:"adopt"},
    {kind:"subscription.resume",service:entitlements.resumeSubscription,input:async f=>{await execute(f,"subscription.pause",{subscriptionId:"customer",pauseDays:2},entitlements.pauseSubscription);return{subscriptionId:"customer"};},changes:[{subscriptionId:"other"}],legacy:"review"},
    {kind:"credit.adjust",service:entitlements.adjustCredits,input:()=>({subscriptionId:"customer",amount:2,reason:"Correction"}),changes:[{subscriptionId:"other"},{amount:3},{reason:"Other correction"}],legacy:"adopt"},
    {kind:"plan.create",service:entitlements.createPlan,input:()=>({name:"Eight sessions",description:"Session plan",priceInr:100,creditAllocation:8,durationMonths:2,status:"active"}),changes:[{name:"Other plan"},{description:"Other description"},{priceInr:200},{creditAllocation:10},{durationMonths:3},{durationMonths:undefined,validityDays:30},{status:"draft"}],legacy:"review"},
    {kind:"attendance.mark",service:attendance.markAttendance,input:f=>prepareAttendance(f),changes:[{slotId:b},{bookingId:"other-booking"},{outcome:"no-show"}],legacy:"adopt"},
    {kind:"attendance.correct",service:attendance.correctAttendance,input:f=>prepareAttendance(f,true),changes:[{slotId:b},{bookingId:"other-booking"},{outcome:"no-show"},{reason:"Different reason"}],legacy:"adopt"},
    {kind:"waitlist.join",service:waitlist.joinWaitlist,input:async f=>{await book(f);return{slotId:a};},actor:f=>f.other,changes:[{slotId:b}],legacy:"adopt"},
    {kind:"waitlist.withdraw",service:waitlist.withdrawWaitlist,input:async f=>{await prepareQueue(f);return{slotId:a};},actor:f=>f.other,changes:[{slotId:b}],legacy:"adopt"},
    {kind:"waitlist.remove",service:waitlist.removeWaitlistEntry,input:async f=>({entryId:await prepareQueue(f),reason:"Not attending"}),changes:[{entryId:`${b}_other`},{reason:"Changed reason"}],legacy:"adopt"},
    {kind:"class.create",service:schedule.createClass,input:()=>({name:"Pilates class",description:"Reformer",durationMinutes:50,status:"active"}),changes:[{name:"Other class"},{description:"Other description"},{durationMinutes:60},{status:"draft"}],legacy:"review"},
    {kind:"slot.create",service:schedule.createSlot,input:f=>({classId:"class-a",localDate:f.date,startTime:"10:00",endTime:"11:00",trainerUid:"trainer",capacity:8,status:"published"}),changes:[{classId:"class-b"},{localDate:"2099-01-01"},{startTime:"10:15"},{endTime:"11:15"},{trainerUid:"trainer-2"},{capacity:9},{status:"draft"}],legacy:"review"},
    {kind:"slot.update",service:schedule.updateSlot,input:f=>({slotId:a,localDate:f.date,startTime:"10:00",endTime:"11:00",trainerUid:"trainer",capacity:8,status:"published"}),changes:[{slotId:b},{localDate:"2099-01-01"},{startTime:"10:15"},{endTime:"11:15"},{trainerUid:"trainer-2"},{capacity:9},{status:"draft"}],legacy:"review"},
    {kind:"incident.policy",service:incidents.saveIncidentPolicy,input:()=>({status:"active"}),changes:[{status:"inactive"}],legacy:"adopt"},
    {kind:"incident.waive",service:incidents.waiveIncident,input:async f=>({...await prepareIncident(f),reason:"Owner waiver"}),changes:[{incidentId:"incident-b"},{reason:"Other reason"}],legacy:"adopt"},
    {kind:"incident.reverse",service:incidents.reverseIncident,input:async f=>({...await prepareIncident(f,true),reason:"Corrected attendance"}),changes:[{incidentId:"incident-b"},{reason:"Other reason"}],legacy:"adopt"},
    {kind:"incident.review",service:incidents.acknowledgeIncidentReview,input:f=>prepareIncident(f),changes:[{incidentId:"incident-b"}],legacy:"adopt"},
    {kind:"invitation.create",service:team.createTeamInvitation,input:()=>{vi.spyOn(admin,"getAdminAuth").mockReturnValue({getUserByEmail:vi.fn().mockRejectedValue({code:"auth/user-not-found"})} as unknown as ReturnType<typeof admin.getAdminAuth>);return{email:"customer@example.com",displayName:"Customer",roles:["customer"]};},changes:[{email:"other@example.com"},{displayName:"Other name"},{roles:["staff"]}],legacy:"adopt"},
    {kind:"invitation.reissue",service:team.reissueTeamInvitation,input:async f=>{await f.db.doc(`${f.root}/invitations/invite-a`).set({status:"pending"});return{invitationId:"invite-a"};},changes:[{invitationId:"invite-b"}],legacy:"adopt"},
    {kind:"palette.create",service:createBrandPalette,actor:f=>f.platform,input:()=>({name:"Approved palette",background:"#F7F3EA",surface:"#FCFAF5",primary:"#163C35",accent:"#C7D8CE"}),changes:[{name:"Other palette"},{background:"#F8F3EA"},{surface:"#FDFBF5"},{primary:"#173C35"},{accent:"#C8D8CE"}],legacy:"review"},
  ];
  it("maps every registered kind to this matrix or existing targeted booking/provider suites", () => {
    // Commercial platform mutations have their own assignment/template emulator suite.
    const existing:OperationKind[]=["booking.create","booking.cancel","booking.reschedule","whatsapp.send","festival.mutate","commercial.template.save","commercial.studio.assign"];
    expect([...cases.map(c=>c.kind),...existing].sort()).toEqual(Object.keys(operationFields).sort());
  });
  it.each(cases)("$kind: rejects changed intent, replays and handles legacy proof without domain changes", async test => {
    const f=await fixture(), input=await test.input(f), p=test.actor?.(f)??f.owner;
    const operationId=await issueOperation(p,test.kind,input), raw={...input,operationId};
    await test.service(p,raw);
    const before=await snapshot(f,test.kind==="palette.create"?operationId:undefined);
    const ref=f.db.doc(operationReceiptPath(p,operationId)), receipt=(await ref.get()).data();
    for (const change of test.changes) await expect(test.service(p,{...raw,...change})).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    await test.service(p,raw);
    expect((await ref.get()).data()).toEqual(receipt);
    expect(await snapshot(f,test.kind==="palette.create"?operationId:undefined)).toEqual(before);
    // Local fixture only: remove metadata to model genuine pre-receipt data.
    await ref.delete();
    if(test.legacy==="adopt") {
      await test.service(p,raw); await test.service(p,raw);
      expect((await ref.get()).data()).toMatchObject({status:"committed",provenance:"verified_legacy"});
    } else {
      await expect(test.service(p,raw)).rejects.toMatchObject({code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"});
      expect((await ref.get()).exists).toBe(false);
    }
    expect(await snapshot(f,test.kind==="palette.create"?operationId:undefined)).toEqual(before);
  },30000);

  async function legacyCancellation(f:Fixture, kind:"free"|"late"="free", outcome:"released"|"expired"|"consumed"="released", missingKind=false) {
    const operationId=randomUUID(), bookingId="legacy-cancelled", ledgerId=`cancellation-${operationId}`;
    const batch=f.db.batch();
    batch.set(f.db.doc(`${f.root}/bookings/${bookingId}`),{slotId:a,customerUid:f.customer.uid,subscriptionId:"customer",reservationLedgerId:"reservation-original",status:kind==="free"?"cancelled-free":"cancelled-late",cancellationOperationId:operationId,creditOutcome:outcome,...(missingKind?{}:{cancellationKind:kind})});
    batch.set(f.db.doc(`${f.root}/subscriptions/customer/ledger/reservation-original`),{action:"reservation",amount:-1,slotId:a,referenceId:bookingId,actorUid:f.customer.uid});
    batch.set(f.db.doc(`${f.root}/subscriptions/customer/ledger/${ledgerId}`),{action:outcome==="released"?"release":outcome==="expired"?"expiry":"consumption",amount:outcome==="released"?1:0,slotId:a,referenceId:bookingId,actorUid:f.customer.uid});
    // Current time/subscription may differ: replay must retain the historical outcome.
    batch.update(f.db.doc(`${f.root}/slots/${a}`),{startsAt:Timestamp.fromMillis(Date.now()-86400000)});
    if(outcome==="expired") batch.update(f.db.doc(`${f.root}/subscriptions/customer`),{status:"inactive",availableCredits:0,endsAt:Timestamp.fromMillis(Date.now()-1000)});
    await batch.commit();
    return {raw:{bookingId,operationId},bookingRef:f.db.doc(`${f.root}/bookings/${bookingId}`),ledgerRef:f.db.doc(`${f.root}/subscriptions/customer/ledger/${ledgerId}`),receiptRef:f.db.doc(operationReceiptPath(f.customer,operationId))};
  }
  const outcomes = [
    {kind:"free",outcome:"released"},{kind:"free",outcome:"expired"},{kind:"late",outcome:"consumed"},
  ] as const;
  it.each(outcomes.flatMap(value=>[false,true].map(missingKind=>({...value,missingKind}))))("legacy cancellation $kind/$outcome missingKind=$missingKind replays safely",async ({kind,outcome,missingKind})=>{
    const f=await fixture(), legacy=await legacyCancellation(f,kind,outcome,missingKind), before=await snapshot(f);
    const expected={bookingId:legacy.raw.bookingId,kind,creditOutcome:outcome,idempotent:true};
    expect(await bookings.cancelCustomerBooking(f.customer,legacy.raw)).toEqual(expected);
    expect(await bookings.cancelCustomerBooking(f.customer,legacy.raw)).toEqual(expected);
    expect((await legacy.receiptRef.get()).data()).toMatchObject({provenance:"verified_legacy",result:expected});
    expect(await snapshot(f)).toEqual(before);
  });
  const invalid: {name:string;booking?:Input;ledger?:Input;removeBooking?:string;removeLedger?:string;code:string}[] = [
    {name:"contradictory kind",booking:{cancellationKind:"late"},code:"OPERATION_INTENT_CONFLICT"},
    {name:"invalid kind",booking:{cancellationKind:"unknown"},code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"null kind",booking:{cancellationKind:null},code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"invalid outcome",booking:{creditOutcome:"unknown"},code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"missing outcome",removeBooking:"creditOutcome",code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"free consumed",booking:{creditOutcome:"consumed"},code:"OPERATION_INTENT_CONFLICT"},
    {name:"late released",booking:{status:"cancelled-late",cancellationKind:"late"},code:"OPERATION_INTENT_CONFLICT"},
    {name:"missing amount",removeLedger:"amount",code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"missing actor",removeLedger:"actorUid",code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"missing reference",removeLedger:"referenceId",code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"missing Slot",removeLedger:"slotId",code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"},
    {name:"wrong amount",ledger:{amount:2},code:"OPERATION_INTENT_CONFLICT"},
    {name:"wrong action",ledger:{action:"consumption"},code:"OPERATION_INTENT_CONFLICT"},
    {name:"wrong actor",ledger:{actorUid:"other"},code:"OPERATION_INTENT_CONFLICT"},
    {name:"wrong Booking",ledger:{referenceId:"other-booking"},code:"OPERATION_INTENT_CONFLICT"},
    {name:"wrong Slot",ledger:{slotId:b},code:"OPERATION_INTENT_CONFLICT"},
  ];
  it.each(invalid)("legacy cancellation rejects $name without adopting or changing finance",async test=>{
    const f=await fixture(), legacy=await legacyCancellation(f);
    if(test.booking) await legacy.bookingRef.update(test.booking);
    if(test.ledger) await legacy.ledgerRef.update(test.ledger);
    if(test.removeBooking) await legacy.bookingRef.update({[test.removeBooking]:FieldValue.delete()});
    if(test.removeLedger) await legacy.ledgerRef.update({[test.removeLedger]:FieldValue.delete()});
    const before=await snapshot(f);
    await expect(bookings.cancelCustomerBooking(f.customer,legacy.raw)).rejects.toMatchObject({code:test.code});
    expect((await legacy.receiptRef.get()).exists).toBe(false);
    expect(await snapshot(f)).toEqual(before);
  });
  it("adopts an immediate subscription cancellation without repeating releases/expiry",async()=>{
    const f=await fixture(), {raw}=await execute(f,"subscription.cancel",{subscriptionId:"customer",mode:"immediate",reason:"Staff cancellation"},entitlements.cancelSubscription);
    const before=await snapshot(f); await f.db.doc(operationReceiptPath(f.owner,String(raw.operationId))).delete();
    await entitlements.cancelSubscription(f.owner,raw); await entitlements.cancelSubscription(f.owner,raw);
    expect(await snapshot(f)).toEqual(before);
  });
  it("adopts a completed reschedule without moving its reservation again",async()=>{
    const f=await fixture(), made=await book(f);
    const {raw}=await execute(f,"booking.reschedule",{bookingId:made.bookingId,targetSlotId:b},bookings.rescheduleCustomerBooking,f.customer);
    const before=await snapshot(f); await f.db.doc(operationReceiptPath(f.customer,String(raw.operationId))).delete();
    expect(await bookings.rescheduleCustomerBooking(f.customer,raw)).toMatchObject({idempotent:true});
    expect(await snapshot(f)).toEqual(before);
  });
});
