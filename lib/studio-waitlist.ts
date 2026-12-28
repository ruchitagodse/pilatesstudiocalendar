import "server-only";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuery } from "@/lib/firebase/reads";
import { validCursor } from "@/lib/firebase/pagination";
import { expireViewedWaitlistEntries, waitlistPosition } from "@/lib/waitlist-queue";

function cursorId(value: unknown, studioId: string): { id: string; seconds: number; nanoseconds: number } | undefined {
  if (typeof value !== "string" || value.length > 6000 || !/^[A-Za-z0-9_-]+$/.test(value)) return;
  try {
    const data = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (data.studioId === studioId && validCursor(data.id) && Number.isSafeInteger(data.seconds) && Number.isInteger(data.nanoseconds)) return data;
  } catch { /* Invalid cursors reset to the first page. */ }
}

export async function getStudioWaitlistPage(principal: Principal, options: { after?: string } = {}) {
  if (!principal.studioId || !principal.roles.some(role => role === "owner" || role === "staff")) throw new Error("FORBIDDEN_WAITLIST");
  const studioId = principal.studioId;
  const db = getAdminDb();
  const root = `studios/${studioId}`;
  const [studio, actor] = await Promise.all([readQuery(db.doc(root)), readQuery(db.doc(`${root}/members/${principal.uid}`))]);
  if (studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
  const roles = actor.data()?.roles;
  if (actor.data()?.status !== "active" || !Array.isArray(roles) || !roles.some(role => role === "owner" || role === "staff")) throw new Error("FORBIDDEN_WAITLIST");
  const timezone = String(studio.data()?.timezone ?? "Asia/Kolkata");
  const collection = db.collection(`${root}/waitlists`);
  let query = collection.where("status", "==", "active").orderBy("createdAt", "asc");
  let after: string | undefined;
  const key = cursorId(options.after, studioId);
  if (key) {
    const cursor = await readQuery(collection.doc(key.id));
    // Terminal cursors remain usable after removal/closure; their ordering key
    // is unchanged. A recreated entry has a new join time and resets the page
    // instead of moving the cursor forward past unseen customers.
    const time = cursor.data()?.createdAt;
    if (time?.seconds === key.seconds && time?.nanoseconds === key.nanoseconds && validCursor(cursor.data()?.slotId)) {
      query = query.startAfter(cursor);
      after = options.after;
    }
  }
  const result = await readQuery(query.limit(26));
  const docs = result.docs.slice(0, 25);
  const slotIds = [...new Set(docs.map(doc => validCursor(doc.data().slotId)).filter((id): id is string => !!id))];
  const slots = new Map(await Promise.all(slotIds.map(async id => [id, await readQuery(db.doc(`${root}/slots/${id}`))] as const)));
  const closed = slotIds.filter(id => {
    const slot = slots.get(id)?.data();
    return slot?.status === "published" && slot.startsAt?.toDate() <= new Date();
  });
  await Promise.all(closed.map(id => expireViewedWaitlistEntries(studioId, id, principal.uid, docs.filter(doc => doc.data().slotId === id).map(doc => doc.id))));
  const active = docs.filter(doc => validCursor(doc.data().slotId) && validCursor(doc.data().customerUid) && !closed.includes(doc.data().slotId));
  const firstPerSlot = new Map<string, (typeof active)[number]>();
  for (const doc of active) if (!firstPerSlot.has(doc.data().slotId)) firstPerSlot.set(doc.data().slotId, doc);
  const positions = new Map(await Promise.all([...firstPerSlot.values()].map(async doc => [doc.data().slotId as string, await waitlistPosition(studioId, doc)] as const)));
  const customerIds = [...new Set(active.map(doc => doc.data().customerUid as string))];
  const members = new Map(await Promise.all(customerIds.map(async id => [id, await readQuery(db.doc(`${root}/members/${id}`))] as const)));
  const entries = active.map(doc => {
    const data = doc.data();
    const slotId = data.slotId as string;
    const position = positions.get(slotId)!;
    positions.set(slotId, position + 1);
    const member = members.get(data.customerUid)?.data();
    const slot = slots.get(slotId)?.data();
    return { id: doc.id, slotId, customerUid: String(data.customerUid), customer: String(member?.displayName ?? member?.email ?? "Customer"), email: String(member?.email ?? ""), className: String(slot?.className ?? "Class"), localDate: String(slot?.localDate ?? "—"), startTime: String(slot?.startTime ?? "—"), joinedAt: data.createdAt.toDate().toLocaleString("en-IN", { timeZone: timezone, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), position };
  });
  const last = docs.at(-1);
  const time = last?.data().createdAt;
  const nextCursor = result.size > 25 ? Buffer.from(JSON.stringify({ studioId, id: last!.id, seconds: time.seconds, nanoseconds: time.nanoseconds })).toString("base64url") : null;
  return { entries, timezone, after, nextCursor, sectionClosed: closed.length > 0 };
}
