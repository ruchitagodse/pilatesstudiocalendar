import { z } from "zod";

export const alternativeConfirmationSchema=z.object({
  occurrenceId:z.string().uuid(),targetSlotId:z.string().uuid(),confirmed:z.literal(true),
  withdrawOriginal:z.boolean(),waitlistCycle:z.string().min(1).max(512).nullable(),
}).strict().refine(v=>v.withdrawOriginal?v.waitlistCycle!==null:v.waitlistCycle===null,"Withdrawal consent must name its waitlist cycle");
export type AlternativeConfirmation=z.infer<typeof alternativeConfirmationSchema>;
export function alternativeCanonical(i:AlternativeConfirmation){return JSON.stringify(["fixed.alternative.confirm",i.occurrenceId,i.targetSlotId,i.confirmed,i.withdrawOriginal,i.waitlistCycle]);}
export function alternativeDeadlineValid(deadlineMs:number,nowMs=Date.now()){return Number.isSafeInteger(deadlineMs)&&nowMs<deadlineMs;}
export type AlternativeChoice={id:string;className:string;trainerName:string;localDate:string;startTime:string;endTime:string;timezone:string;available:number;alreadyBooked:boolean;preferred:boolean};
export type AlternativePage={status:"open"|"accepted"|"closed"|"expired"|"fulfilled";deadlineMs:number|null;choices:AlternativeChoice[];next:string|null;waitlistCycle:string|null;canReserve:boolean};
export type FixedOccurrenceView={id:string;customerUid:string;className:string;localDate:string;startTime:string;endTime:string;timezone:string;generationReason:string|null;offerStatus:string;deadlineMs:number|null;bookingId:string|null;bookingStatus:string|null;bookingSummary?:string|null};
export type FixedOccurrencePage={rows:FixedOccurrenceView[];next:string|null};
