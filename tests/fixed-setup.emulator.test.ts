import { randomUUID } from "node:crypto";
import { initializeApp,deleteApp,type App } from "firebase-admin/app";
import { getFirestore,Timestamp } from "firebase-admin/firestore";
import { afterAll,beforeAll,describe,expect,it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { issueFixedSetup,fixedSetupServices,materializeFixedSeries,effectiveFixedVersion,datedSlotFingerprint,previewFixedException,getFixedSetupPage,fixedCustomerApproval } from "../lib/fixed-setup";
import type { FixedSetupKind } from "../lib/fixed-setup-schema";
import { fixedSlotId } from "../lib/fixed-schedule-contracts";
import { shiftLocalDate,studioDate } from "../lib/fixed-setup-time";
import { addCalendarDays } from "../lib/subscription-lifecycle-logic";
import { createSlot } from "./issued-operation-fixtures";
const enabled=/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST??"");
describe.skipIf(!enabled)("Slice 2 weekly setup and ordinary dated Slots",()=>{
 let app:App;beforeAll(()=>{app=initializeApp({projectId:"demo-studioflow"});});afterAll(async()=>{await deleteApp(app);});
 async function fixture(){const db=getFirestore(app),studioId=`setup-${randomUUID()}`,root=`studios/${studioId}`,today=studioDate(new Date(),"Asia/Kolkata"),date=shiftLocalDate(today,1);
   const p=(uid:string,roles:Principal["roles"]):Principal=>({uid,roles,studioId,email:null,superAdmin:false,workspace:roles.includes("staff")?"/studio":"/customer"});
   const staff=p("staff",["staff"]),customer=p("customer",["customer"]),other=p("other",["customer"]),batch=db.batch();
   batch.set(db.doc(root),{status:"active",timezone:"Asia/Kolkata"});for(const actor of[staff,customer,other])batch.set(db.doc(`${root}/members/${actor.uid}`),{status:"active",roles:actor.roles,displayName:actor.uid,activeSubscriptionId:actor.uid});
   batch.set(db.doc(`${root}/members/trainer`),{status:"active",roles:["trainer"],displayName:"Trainer"});batch.set(db.doc(`${root}/classes/class`),{status:"active",name:"Reformer",durationMinutes:60});
   for(const uid of["customer","other"])batch.set(db.doc(`${root}/subscriptions/${uid}`),{customerUid:uid,status:"active",availableCredits:8,reservedCredits:0,endsAt:Timestamp.fromMillis(Date.now()+60*86400000)});
   await batch.commit();return {db,root,studioId,today,date,staff,customer,other};
 }
 type F=Awaited<ReturnType<typeof fixture>>;
 async function execute(p:Principal,kind:FixedSetupKind,input:unknown){const operationId=await issueFixedSetup(p,kind,input);return fixedSetupServices[kind](p,input,operationId);}
 async function series(f:F,patch:Record<string,unknown>={}){const input={seriesId:null,expectedRevision:0,effectiveFrom:f.date,classId:"class",trainerUid:"trainer",weekday:new Date(`${f.date}T12:00:00Z`).getUTCDay(),startTime:"18:00",endTime:"19:00",capacity:8,status:"active",endsOn:null,...patch};const result=await execute(f.staff,"fixed.series.save",input);return {id:result.id,input};}
 async function approve(f:F,seriesId:string,patch:Record<string,unknown>={}){return execute(f.staff,"fixed.schedule.approve",{customerUid:"customer",requestId:null,expectedRevision:0,effectiveFrom:f.date,endsOn:null,boundSubscriptionId:"customer",seriesIds:[seriesId],...patch});}
 async function noFinance(f:F){expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);for(const uid of["customer","other"]){expect((await f.db.doc(`${f.root}/subscriptions/${uid}`).get()).data()).toMatchObject({availableCredits:8,reservedCredits:0});expect((await f.db.collection(`${f.root}/subscriptions/${uid}/ledger`).get()).empty).toBe(true);}expect((await f.db.doc(f.root).get()).data()?.fixedScheduleGenerationEnabled).toBeUndefined();}
 it("materializes four weekly ordinary Slots, retries without duplicate Slots/audits, and spends nothing",async()=>{
   const f=await fixture(),s=await series(f),before=new Date();const first=await materializeFixedSeries(f.staff,s.id),audits=await f.db.collection(`${f.root}/auditEvents`).get();expect(first.created).toBe(4);
   const again=await materializeFixedSeries(f.staff,s.id);expect(again.created).toBe(0);expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(audits.size);
   const slots=await f.db.collection(`${f.root}/slots`).get();expect(slots.size).toBe(4);for(const d of slots.docs){expect(d.id).toBe(fixedSlotId(d.data().fixedIdentity));expect(d.data()).toMatchObject({status:"published",capacity:8,confirmedBookingCount:0,className:"Reformer"});expect(d.data().startsAt.toMillis()).toBeLessThan(addCalendarDays(before,28,"Asia/Kolkata").getTime()+1000);}
   await noFinance(f);
 },40_000);
 it("replays a setup receipt, rejects conflicting intent/type/Studio and prevents duplicate revisions",async()=>{
   const f=await fixture(),s=await series(f),input={...s.input,seriesId:s.id,expectedRevision:1,effectiveFrom:shiftLocalDate(f.date,7),capacity:9};const op=await issueFixedSetup(f.staff,"fixed.series.save",input);
   const r=await fixedSetupServices["fixed.series.save"](f.staff,input,op);expect(await fixedSetupServices["fixed.series.save"](f.staff,input,op)).toEqual(r);
   await expect(fixedSetupServices["fixed.series.save"](f.staff,{...input,capacity:10},op)).rejects.toThrow("OPERATION_INTENT_CONFLICT");
   await expect(fixedSetupServices["fixed.state"](f.staff,{customerUid:"customer",expectedRevision:0,status:"paused"},op)).rejects.toThrow("OPERATION_INTENT_CONFLICT");
   const foreign=await fixture();await expect(fixedSetupServices["fixed.series.save"](foreign.staff,input,op)).rejects.toThrow("LEGACY_OPERATION_INTENT_UNVERIFIABLE");
   expect((await f.db.collection(`${f.root}/slotSeries/${s.id}/revisions`).get()).size).toBe(2);
 });
 it("serializes concurrent approval retries without duplicate revisions",async()=>{const f=await fixture(),s=await series(f),i={customerUid:"customer",requestId:null,expectedRevision:0,effectiveFrom:f.date,endsOn:null,boundSubscriptionId:"customer",seriesIds:[s.id]},op=await issueFixedSetup(f.staff,"fixed.schedule.approve",i);const results=await Promise.all([0,1].map(()=>fixedSetupServices["fixed.schedule.approve"](f.staff,i,op)));expect(results[0]).toEqual(results[1]);expect((await f.db.collection(`${f.root}/fixedSchedules/customer/revisions`).get()).size).toBe(1);await noFinance(f);});
 it("keeps pending customer changes separate, rejects foreign controls and preserves pause/cancel bookings",async()=>{
   const f=await fixture(),s=await series(f);await approve(f,s.id);const req=await execute(f.customer,"fixed.request",{expectedRevision:1,seriesIds:[s.id],startsOn:shiftLocalDate(f.date,7),endsOn:null});
   expect((await f.db.doc(`${f.root}/fixedSchedules/customer`).get()).data()).toMatchObject({status:"active",revision:1,boundSubscriptionId:"customer"});
   await f.db.doc(`${f.root}/bookings/existing`).set({customerUid:"customer",status:"confirmed",subscriptionId:"customer"});
   await expect(execute(f.other,"fixed.state",{customerUid:"customer",expectedRevision:1,status:"paused"})).rejects.toThrow("FORBIDDEN_FIXED_SETUP");
   await execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:1,status:"paused"});
   await execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:2,status:"cancelled"});
   expect((await f.db.doc(`${f.root}/bookings/existing`).get()).data()?.status).toBe("confirmed");
   await expect(execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:3,status:"active"})).rejects.toThrow("FIXED_STATE_TRANSITION_INVALID");
   await execute(f.customer,"fixed.request.state",{customerUid:"customer",requestId:req.id,status:"withdrawn"});
   expect((await f.db.doc(`${f.root}/fixedSchedules/customer/requests/${req.id}`).get()).data()?.status).toBe("withdrawn");
 });
 it("rejects foreign/inactive funding and requires Staff approval to rebind renewal",async()=>{
   const f=await fixture(),s=await series(f);await expect(approve(f,s.id,{boundSubscriptionId:"other"})).rejects.toThrow("NO_ACTIVE_SUBSCRIPTION");await approve(f,s.id);
   await f.db.doc(`${f.root}/subscriptions/renewal`).set({customerUid:"customer",status:"active",availableCredits:12,reservedCredits:0,endsAt:Timestamp.fromMillis(Date.now()+60*86400000)});await f.db.doc(`${f.root}/members/customer`).update({activeSubscriptionId:"renewal"});
   expect((await f.db.doc(`${f.root}/fixedSchedules/customer`).get()).data()?.boundSubscriptionId).toBe("customer");
   await approve(f,s.id,{expectedRevision:1,boundSubscriptionId:"renewal",effectiveFrom:shiftLocalDate(f.date,7)});
   const ref=f.db.doc(`${f.root}/fixedSchedules/customer`);expect((await f.db.runTransaction(tx=>effectiveFixedVersion(tx,ref,f.date)))?.boundSubscriptionId).toBe("customer");expect((await f.db.runTransaction(tx=>effectiveFixedVersion(tx,ref,shiftLocalDate(f.date,7))))?.boundSubscriptionId).toBe("renewal");
   await expect(execute(f.customer,"fixed.schedule.approve",{customerUid:"customer",requestId:null,expectedRevision:2,effectiveFrom:f.date,endsOn:null,boundSubscriptionId:"renewal",seriesIds:[s.id]})).rejects.toThrow("FORBIDDEN_FIXED_SETUP");
 });
 it("future revisions do not patch materialized Slots or resurrect an older future approval",async()=>{
   const f=await fixture(),s=await series(f);await materializeFixedSeries(f.staff,s.id);const slot=f.db.doc(`${f.root}/slots/${fixedSlotId({schemaVersion:1,studioId:f.studioId,seriesId:s.id,localDate:f.date})}`),before=(await slot.get()).data();
   await execute(f.staff,"fixed.series.save",{...s.input,seriesId:s.id,expectedRevision:1,effectiveFrom:shiftLocalDate(f.date,14),capacity:9});
   await execute(f.staff,"fixed.series.save",{...s.input,seriesId:s.id,expectedRevision:2,effectiveFrom:shiftLocalDate(f.date,7),capacity:10});
   expect((await slot.get()).data()).toEqual(before);const ref=f.db.doc(`${f.root}/slotSeries/${s.id}`);expect((await f.db.runTransaction(tx=>effectiveFixedVersion(tx,ref,shiftLocalDate(f.date,14))))?.capacity).toBe(10);
 },40_000);
 it("skips an explicit holiday before materialization without deductions",async()=>{
   const f=await fixture(),s=await series(f),impact=await previewFixedException(f.staff,{localDate:f.date,scope:"studio",scopeId:null});await execute(f.staff,"fixed.exception",{localDate:f.date,scope:"studio",scopeId:null,reason:"Studio holiday",fingerprint:impact.fingerprint,confirmed:true});
   const r=await materializeFixedSeries(f.staff,s.id);expect(r.created).toBe(3);expect((await f.db.doc(`${f.root}/slots/${fixedSlotId({schemaVersion:1,studioId:f.studioId,seriesId:s.id,localDate:f.date})}`).get()).exists).toBe(false);await noFinance(f);
 },40_000);
 it("requires fresh exception impact and never cancels a booked Slot",async()=>{
   const f=await fixture(),s=await series(f);await materializeFixedSeries(f.staff,s.id);const impact=await previewFixedException(f.staff,{localDate:f.date,scope:"studio",scopeId:null}),slot=f.db.doc(`${f.root}/slots/${impact.slots[0].id}`),i={localDate:f.date,scope:"studio",scopeId:null,reason:"Holiday",fingerprint:impact.fingerprint,confirmed:true};
   await slot.update({confirmedBookingCount:1});await expect(execute(f.staff,"fixed.exception",i)).rejects.toThrow("FIXED_REVISION_CHANGED");
   const refreshed=await previewFixedException(f.staff,{localDate:f.date,scope:"studio",scopeId:null});await expect(execute(f.staff,"fixed.exception",{...i,fingerprint:refreshed.fingerprint})).rejects.toThrow("BOOKED_CHANGE_REQUIRES_RECONCILIATION");expect((await slot.get()).data()?.status).toBe("published");
 },40_000);
 it("explicitly cancels an unbooked materialized Slot and never recreates it on retry",async()=>{
   const f=await fixture(),s=await series(f);await materializeFixedSeries(f.staff,s.id);const ref=f.db.doc(`${f.root}/slots/${fixedSlotId({schemaVersion:1,studioId:f.studioId,seriesId:s.id,localDate:f.date})}`),d=(await ref.get()).data()!;
   await execute(f.staff,"fixed.dated",{slotId:ref.id,fingerprint:datedSlotFingerprint(d),mode:"cancel",localDate:d.localDate,startTime:d.startTime,endTime:d.endTime,trainerUid:d.trainerUid,capacity:d.capacity,confirmed:true});
   await materializeFixedSeries(f.staff,s.id);expect((await ref.get()).data()?.status).toBe("cancelled");await noFinance(f);
 },40_000);
 it("honors inclusive Series end dates and existing trainer conflict protection",async()=>{
   const f=await fixture(),s=await series(f,{endsOn:f.date});await createSlot(f.staff,{classId:"class",trainerUid:"trainer",localDate:f.date,startTime:"18:00",endTime:"19:00",capacity:8,status:"published",operationId:randomUUID()});
   await expect(materializeFixedSeries(f.staff,s.id)).rejects.toThrow("TRAINER_SLOT_OVERLAP");expect((await f.db.collection(`${f.root}/slots`).get()).size).toBe(1);await noFinance(f);
 });
 it("revoked Staff cannot mutate or materialize and customers cannot read another schedule",async()=>{
   const f=await fixture(),s=await series(f);await approve(f,s.id);await f.db.doc(`${f.root}/members/staff`).update({roles:["customer"]});await expect(materializeFixedSeries(f.staff,s.id)).rejects.toThrow("FORBIDDEN_FIXED_SETUP");
   const page=await getFixedSetupPage(f.other);expect(page.schedules).toHaveLength(0);await noFinance(f);
 });
 it("approves an owned request with a future date and records explicit review without reservations",async()=>{
   const f=await fixture(),s=await series(f),request=await execute(f.customer,"fixed.request",{expectedRevision:0,seriesIds:[s.id],startsOn:f.date,endsOn:null});
   expect((await f.db.doc(`${f.root}/fixedSchedules/customer`).get()).data()?.status).toBe("pending");await approve(f,s.id,{requestId:request.id});
   expect((await f.db.doc(`${f.root}/fixedSchedules/customer/requests/${request.id}`).get()).data()?.status).toBe("approved");
   const another=await execute(f.customer,"fixed.request",{expectedRevision:1,seriesIds:[s.id],startsOn:shiftLocalDate(f.date,7),endsOn:null});await execute(f.staff,"fixed.request.state",{customerUid:"customer",requestId:another.id,status:"rejected"});
   expect((await f.db.doc(`${f.root}/fixedSchedules/customer`).get()).data()?.status).toBe("active");await noFinance(f);
 });
 it("resumes a future approved pattern only with fresh owned subscription and customer eligibility",async()=>{
   const f=await fixture(),s=await series(f);await approve(f,s.id);await execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:1,status:"paused"});await execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:2,status:"active"});
   await execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:3,status:"paused"});await f.db.doc(`${f.root}/subscriptions/customer`).update({status:"paused"});
   await expect(execute(f.customer,"fixed.state",{customerUid:"customer",expectedRevision:4,status:"active"})).rejects.toThrow("NO_ACTIVE_SUBSCRIPTION");expect((await f.db.doc(`${f.root}/fixedSchedules/customer`).get()).data()?.status).toBe("paused");
 });
 it("updates an unbooked dated session only through reviewed intent and preserves its original identity",async()=>{
   const f=await fixture(),s=await series(f);await materializeFixedSeries(f.staff,s.id);const ref=f.db.doc(`${f.root}/slots/${fixedSlotId({schemaVersion:1,studioId:f.studioId,seriesId:s.id,localDate:f.date})}`),before=(await ref.get()).data()!;
   const input={slotId:ref.id,fingerprint:datedSlotFingerprint(before),mode:"update",localDate:before.localDate,startTime:"19:00",endTime:"20:00",trainerUid:"trainer",capacity:9,confirmed:true};await execute(f.staff,"fixed.dated",input);
   const after=(await ref.get()).data()!;expect(after).toMatchObject({startTime:"19:00",capacity:9,fixedIdentity:before.fixedIdentity});
   await materializeFixedSeries(f.staff,s.id);expect((await ref.get()).data()).toEqual(after);await expect(execute(f.staff,"fixed.dated",input)).rejects.toThrow("FIXED_REVISION_CHANGED");await noFinance(f);
 },40_000);
 it("closes an unbooked exception's waitlist atomically and replays its receipt without further effects",async()=>{
   const f=await fixture(),s=await series(f);await materializeFixedSeries(f.staff,s.id);const slotId=fixedSlotId({schemaVersion:1,studioId:f.studioId,seriesId:s.id,localDate:f.date}),queue=f.db.doc(`${f.root}/waitlists/${slotId}_customer`);await queue.set({slotId,customerUid:"customer",status:"active",createdAt:Timestamp.now()});
   const impact=await previewFixedException(f.staff,{localDate:f.date,scope:"studio",scopeId:null}),input={localDate:f.date,scope:"studio",scopeId:null,reason:"Closed",fingerprint:impact.fingerprint,confirmed:true},op=await issueFixedSetup(f.staff,"fixed.exception",input);
   const r=await fixedSetupServices["fixed.exception"](f.staff,input,op),audits=(await f.db.collection(`${f.root}/auditEvents`).get()).size;expect(await fixedSetupServices["fixed.exception"](f.staff,input,op)).toEqual(r);
   expect((await queue.get()).data()).toMatchObject({status:"ineligible",terminalReason:"slot_cancelled"});expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(audits);await noFinance(f);
 },40_000);
 it("keeps trainer placement safe when ordinary creation races Series materialization",async()=>{
   const f=await fixture(),s=await series(f);await Promise.allSettled([materializeFixedSeries(f.staff,s.id),createSlot(f.staff,{classId:"class",trainerUid:"trainer",localDate:f.date,startTime:"18:00",endTime:"19:00",capacity:8,status:"published",operationId:randomUUID()})]);
   expect((await f.db.collection(`${f.root}/slots`).where("localDate","==",f.date).get()).size).toBe(1);await noFinance(f);
 },40_000);
 it("keeps accepted non-UUID Series references compatible with UUID dated Slot IDs",async()=>{
   const f=await fixture(),s=await series(f,{seriesId:"weekly_reformer_A"});expect(s.id).toBe("weekly_reformer_A");
   const result=await materializeFixedSeries(f.staff,s.id);expect(result.created).toBe(4);
   for(const slot of(await f.db.collection(`${f.root}/slots`).get()).docs)expect(slot.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);await noFinance(f);
 },40_000);
 it("resolves the complete approved overview beyond the first Series directory page",async()=>{
   const f=await fixture(),s=await series(f,{seriesId:"zz-approved"});await approve(f,s.id);
   const value=(await f.db.doc(`${f.root}/slotSeries/${s.id}`).get()).data()!,revision=(await f.db.collection(`${f.root}/slotSeries/${s.id}/revisions`).get()).docs[0].data(),batch=f.db.batch();
   for(let n=0;n<21;n++){const ref=f.db.doc(`${f.root}/slotSeries/a-${String(n).padStart(2,"0")}`);batch.set(ref,value);batch.set(ref.collection("revisions").doc("one"),revision);}await batch.commit();
   const page=await getFixedSetupPage(f.customer);expect(page.series.some(r=>r.id===s.id)).toBe(false);expect(page.schedules[0].latestDetails).toEqual([expect.objectContaining({seriesId:s.id,className:"Reformer",trainerName:"Trainer",weekday:s.input.weekday,startTime:"18:00",endTime:"19:00"})]);expect(page.generationEnabled).toBe(false);await noFinance(f);
 },40000);
 it("loads customer approval context with the current revision and fresh membership, scoped to Staff",async()=>{
   const f=await fixture(),s=await series(f);await approve(f,s.id);const choice=await fixedCustomerApproval(f.staff,"customer");expect(choice).toMatchObject({customerUid:"customer",revision:1,hasApproval:true,seriesIds:[s.id],subscriptionId:"customer"});
   await expect(fixedCustomerApproval(f.customer,"customer")).rejects.toThrow("FORBIDDEN_FIXED_SETUP");
   await f.db.doc(`${f.root}/subscriptions/customer`).update({endsAt:Timestamp.fromMillis(Date.now()-1)});expect((await fixedCustomerApproval(f.staff,"customer")).subscriptionId).toBeNull();
   const other=await fixture();expect((await fixedCustomerApproval(other.staff,"customer")).revision).toBe(0);await other.db.doc(`${other.root}/members/staff`).update({roles:["customer"]});await expect(fixedCustomerApproval(other.staff,"customer")).rejects.toThrow("FORBIDDEN_FIXED_SETUP");await noFinance(f);
 });
 it("preloads customer choices without a manual Load step and supplies revision for an existing approval",async()=>{
   const f=await fixture(),s=await series(f);await approve(f,s.id);const page=await getFixedSetupPage(f.staff);expect(page.customers).toEqual(expect.arrayContaining([expect.objectContaining({customerUid:"customer",customerName:"customer"})]));const current=await fixedCustomerApproval(f.staff,"customer");await approve(f,s.id,{expectedRevision:current.revision,effectiveFrom:shiftLocalDate(f.date,7)});expect((await fixedCustomerApproval(f.staff,"customer")).revision).toBe(2);await noFinance(f);
 });

});
