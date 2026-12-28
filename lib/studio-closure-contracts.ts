import { z } from "zod";
const id=z.string().min(1).max(1500).refine(v=>v!=="."&&v!==".."&&!/[\/\x00-\x1f]/.test(v));
export const replacementSchema=z.object({localDate:z.iso.date(),startTime:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),endTime:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),trainerUid:id,capacity:z.number().int().min(1).max(100)}).strict().refine(v=>v.endTime>v.startTime,"Sessions must end on the same day");
export const studioOperationSchemas={
 "studio.closure":z.object({slotId:z.string().uuid(),fingerprint:z.string().length(64),reason:z.string().trim().min(2).max(300),confirmed:z.literal(true),replacement:replacementSchema.nullable()}).strict(),
 "studio.replacement":z.object({slotId:z.string().uuid(),closureOperationId:z.string().uuid(),expectedRevision:z.number().int().positive(),confirmed:z.literal(true),replacement:replacementSchema.nullable()}).strict(),
 "notice.reconcile":z.object({noticeId:z.string().regex(/^[a-f0-9]{64}$/),attempt:z.number().int().min(1).max(4),outcome:z.enum(["confirmed_submitted","confirmed_failed"]),reason:z.string().trim().min(2).max(300),confirmed:z.literal(true)}).strict(),
};
export type StudioOperationKind=keyof typeof studioOperationSchemas;
export type Replacement=z.infer<typeof replacementSchema>;
export function studioCanonical(kind:StudioOperationKind,i:Record<string,unknown>){const r=i.replacement as Replacement|null|undefined;return JSON.stringify([kind,i.slotId??i.noticeId,i.fingerprint??null,i.reason??null,i.closureOperationId??null,i.expectedRevision??null,i.attempt??null,i.outcome??null,i.confirmed,r?[r.localDate,r.startTime,r.endTime,r.trainerUid,r.capacity]:null]);}
export type ClosurePreview={slotId:string;fingerprint:string;className:string;localDate:string;startTime:string;endTime:string;timezone:string;confirmed:number;queueAtLeast:number;queueMore:boolean;capacity:number;trainerUid:string;closureStatus:string|null};
export type ClosureRow={id:string;className:string;localDate:string;state:string;phase:string;resolved:number;queuesClosed:number;error:string|null;revision:number;operationId:string;replacementId:string|null};
export type NoticeRow={id:string;customerUid:string;bookingId:string;message:string;outcome:string;emailStatus:string;attempts:number;dueAtMs:number;attention:boolean;replacementId:string|null};
