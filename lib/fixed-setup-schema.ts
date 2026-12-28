import { z } from "zod";
const id = z.string().min(1).max(128).refine(v => !/[\/\x00-\x1f]/.test(v) && v !== "." && v !== "..");
const date = z.iso.date(), optionalId = z.preprocess(v => v === "" || v == null ? null : v,id.nullable());
const end = z.preprocess(v => v === "" || v == null ? null : v,date.nullable());
const rev = z.coerce.number().int().nonnegative(), time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const ids = z.array(id).min(1).refine(v => new Set(v).size === v.length,"Duplicate selection").transform(v => [...v].sort());
export const fixedSetupSchemas = {
  "fixed.series.save": z.object({seriesId:optionalId,expectedRevision:rev,effectiveFrom:date,classId:id,trainerUid:id,weekday:z.coerce.number().int().min(0).max(6),startTime:time,endTime:time,capacity:z.coerce.number().int().min(1).max(100),status:z.enum(["draft","active","paused","retired"]),endsOn:end}).strict().refine(v=>v.endTime>v.startTime,"Sessions must end on the same day"),
  "fixed.schedule.approve": z.object({customerUid:id,requestId:optionalId,expectedRevision:rev,effectiveFrom:date,endsOn:end,boundSubscriptionId:id,seriesIds:ids}).strict(),
  "fixed.request": z.object({expectedRevision:rev,seriesIds:ids,startsOn:date,endsOn:end}).strict(),
  "fixed.state": z.object({customerUid:id,expectedRevision:rev,status:z.enum(["active","paused","cancelled"])}).strict(),
  "fixed.request.state": z.object({customerUid:id,requestId:id,status:z.enum(["withdrawn","rejected"])}).strict(),
  "fixed.skip": z.object({customerUid:id,occurrenceId:z.string().uuid()}).strict(),
  "fixed.exception": z.object({localDate:date,scope:z.enum(["studio","series","trainer"]),scopeId:optionalId,reason:z.string().trim().min(2).max(300),fingerprint:z.string().min(1),confirmed:z.preprocess(v=>v===true||v==="on",z.literal(true))}).strict(),
  "fixed.dated": z.object({slotId:z.string().uuid(),fingerprint:z.string().min(1),mode:z.enum(["update","cancel"]),localDate:date,startTime:time,endTime:time,trainerUid:id,capacity:z.coerce.number().int().min(1).max(100),confirmed:z.preprocess(v=>v===true||v==="on",z.literal(true))}).strict(),
} as const;
export type FixedSetupKind = keyof typeof fixedSetupSchemas;
export function parseFixedSetup(kind: FixedSetupKind, raw: unknown) {
  if (!Object.hasOwn(fixedSetupSchemas,kind)) throw new Error("INVALID_FIXED_OPERATION");
  return fixedSetupSchemas[kind].parse(raw);
}
const fields: Record<FixedSetupKind,readonly string[]> = {
  "fixed.series.save":["seriesId","expectedRevision","effectiveFrom","classId","trainerUid","weekday","startTime","endTime","capacity","status","endsOn"],
  "fixed.schedule.approve":["customerUid","requestId","expectedRevision","effectiveFrom","endsOn","boundSubscriptionId","seriesIds"],
  "fixed.request":["expectedRevision","seriesIds","startsOn","endsOn"],
  "fixed.state":["customerUid","expectedRevision","status"],
  "fixed.request.state":["customerUid","requestId","status"],
  "fixed.skip":["customerUid","occurrenceId"],
  "fixed.exception":["localDate","scope","scopeId","reason","fingerprint","confirmed"],
  "fixed.dated":["slotId","fingerprint","mode","localDate","startTime","endTime","trainerUid","capacity","confirmed"],
};
export function fixedSetupCanonical(kind: FixedSetupKind, input: Record<string,unknown>) { return JSON.stringify([kind,...fields[kind].map(k=>[k,input[k]??null])]); }
