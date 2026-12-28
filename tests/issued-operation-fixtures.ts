// Emulator/test-fixture issuance for tests whose assertions intentionally retain
// a caller-known UUID. Production only issues server-generated IDs via issueOperation.
import { FieldValue } from "firebase-admin/firestore";
import type { Principal } from "../lib/auth/server";
import { getAdminDb } from "../lib/firebase/admin";
import { canonicalOperationIntent, type OperationKind } from "../lib/operation-intent";
import { operationRoles } from "../lib/operation-intent";
import { operationReceiptPath, parseOperationInput } from "../lib/operation-receipts";
import * as bookings from "../lib/bookings";
import * as entitlements from "../lib/entitlements";
import * as attendance from "../lib/attendance";
import * as schedule from "../lib/schedule";
import * as waitlist from "../lib/waitlist";

async function issued<T>(p: Principal, kind: OperationKind, raw: unknown, work: (p: Principal, raw: unknown) => Promise<T>): Promise<T> {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "")) throw new Error("Local emulator fixture only");
  if(!p.roles.some(role=>operationRoles(kind).includes(role)))return work(p,raw);
  const input=await parseOperationInput(kind,raw), db=getAdminDb(), ref=db.doc(operationReceiptPath(p,String(input.operationId)));
  // Keep existing binding intact, including when a test deliberately conflicts.
  const old=await ref.get();
  if (!old.exists) {
    const canonical=canonicalOperationIntent(kind,input), root=`studios/${p.studioId}`;
    let context: Record<string,unknown>={};
    if(input.bookingId){const b=(await db.doc(`${root}/bookings/${input.bookingId}`).get()).data();if(b)context={customerUid:b.customerUid,subscriptionId:b.subscriptionId,sourceSlotId:b.slotId,reservationLedgerId:b.reservationLedgerId,sourceBookingId:input.bookingId,...(input.targetSlotId?{targetSlotId:input.targetSlotId}:{})};}
    else if(kind==="booking.create"){const m=(await db.doc(`${root}/members/${p.uid}`).get()).data();context={customerUid:p.uid,subscriptionId:m?.activeSubscriptionId??null,slotId:input.slotId};}
    else if(input.subscriptionId){const sub=(await db.doc(`${root}/subscriptions/${input.subscriptionId}`).get()).data();if(sub)context={customerUid:sub.customerUid,subscriptionId:input.subscriptionId,...(kind==="subscription.resume"?{pauseOperationId:sub.pauseOperationId??null,pauseStartedAt:sub.pauseStartedAt?.toMillis()??null}:{})};}
    else if(kind==="subscription.assign"||kind==="subscription.renew"){const m=(await db.doc(`${root}/members/${input.customerUid}`).get()).data();context={customerUid:input.customerUid,subscriptionId:input.operationId,previousSubscriptionId:m?.latestSubscriptionId??m?.activeSubscriptionId??null};}
    else if(kind.startsWith("waitlist.")){const id=input.entryId??`${input.slotId}_${p.uid}`,e=(await db.doc(`${root}/waitlists/${id}`).get()).data();context={entryId:id,customerUid:e?.customerUid??p.uid,slotId:e?.slotId??input.slotId??null,entryCycle:e?.operationId??e?.createdAt?.toMillis()??null};}
    else if(kind.endsWith(".create"))context={targetId:input.operationId};
    else if(input.slotId)context={slotId:input.slotId};
    await ref.create({schemaVersion:1,operationId:input.operationId,studioId:p.studioId,kind,actorUid:p.uid,canonical,request:Object.fromEntries(JSON.parse(canonical)),context,status:"issued",provenance:"new",issuedAt:FieldValue.serverTimestamp()}).catch((error: {code?:number})=>{if(error.code!==6)throw error;});
  }
  return work(p,raw);
}
export const createBooking=(p:Principal,r:unknown)=>issued(p,"booking.create",r,bookings.createBooking);
export const cancelCustomerBooking=(p:Principal,r:unknown)=>issued(p,"booking.cancel",r,bookings.cancelCustomerBooking);
export const rescheduleCustomerBooking=(p:Principal,r:unknown)=>issued(p,"booking.reschedule",r,bookings.rescheduleCustomerBooking);
export const renewSubscription=(p:Principal,r:unknown)=>issued(p,"subscription.renew",r,entitlements.renewSubscription);
export const assignSubscription=(p:Principal,r:unknown)=>issued(p,"subscription.assign",r,entitlements.assignSubscription);
export const cancelSubscription=(p:Principal,r:unknown)=>issued(p,"subscription.cancel",r,entitlements.cancelSubscription);
export const pauseSubscription=(p:Principal,r:unknown)=>issued(p,"subscription.pause",r,entitlements.pauseSubscription);
export const resumeSubscription=(p:Principal,r:unknown)=>issued(p,"subscription.resume",r,entitlements.resumeSubscription);
export const adjustCredits=(p:Principal,r:unknown)=>issued(p,"credit.adjust",r,entitlements.adjustCredits);
export const markAttendance=(p:Principal,r:unknown)=>issued(p,"attendance.mark",r,attendance.markAttendance);
export const correctAttendance=(p:Principal,r:unknown)=>issued(p,"attendance.correct",r,attendance.correctAttendance);
export const createSlot=(p:Principal,r:unknown)=>issued(p,"slot.create",r,schedule.createSlot);
export const updateSlot=(p:Principal,r:unknown)=>issued(p,"slot.update",r,schedule.updateSlot);
export const joinWaitlist=(p:Principal,r:unknown)=>issued(p,"waitlist.join",r,waitlist.joinWaitlist);
export const withdrawWaitlist=(p:Principal,r:unknown)=>issued(p,"waitlist.withdraw",r,waitlist.withdrawWaitlist);
export const removeWaitlistEntry=(p:Principal,r:unknown)=>issued(p,"waitlist.remove",r,waitlist.removeWaitlistEntry);
