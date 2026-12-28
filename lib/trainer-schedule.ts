import "server-only";

import { Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { readDocument, readQuery } from "@/lib/firebase/reads";
import { readPage, validCursor } from "@/lib/firebase/pagination";
import { isSlotStatus, trainerCanSeeSlot, type TrainerSlot } from "@/lib/trainer-schedule-logic";
import { trainerScheduleWindow, type TrainerPeriod } from "./trainer-schedule-window";

export type { TrainerSlot } from "@/lib/trainer-schedule-logic";

async function trainerContext(principal: Principal) {
  if (!principal.studioId || !principal.roles.includes("trainer")) throw new Error("FORBIDDEN_TRAINER_SCHEDULE");
  const root = `studios/${principal.studioId}`;
  const [studio, member] = await Promise.all([readDocument(root), readDocument(`${root}/members/${principal.uid}`)]);
  if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
  const roles = member.data()?.roles;
  if (!member.exists || member.data()?.status !== "active" || !Array.isArray(roles) || !roles.includes("trainer")) throw new Error("FORBIDDEN_TRAINER_SCHEDULE");
  return { root, timezone: String(studio.data()?.timezone ?? "UTC"), trainerName: String(member.data()?.displayName ?? "").trim() || "Trainer" };
}

async function slotViews(principal: Principal, root: string, trainerName: string, docs: DocumentSnapshot[], includeRosterCounts: boolean) {
  const db = getAdminDb();
  const slots = docs.flatMap(doc => {
    const data = doc.data();
    if (!data || !isSlotStatus(String(data.status)) || !trainerCanSeeSlot(principal.uid, { trainerUid: String(data.trainerUid), status: data.status })) return [];
    return [{
      id: doc.id, className: String(data.className ?? "Class"), trainerUid: String(data.trainerUid), trainerName,
      localDate: String(data.localDate ?? ""), startTime: String(data.startTime ?? ""), endTime: String(data.endTime ?? ""), timezone: String(data.timezone ?? ""),
      status: data.status, startsAt: data.startsAt.toDate() as Date, endsAt: data.endsAt.toDate() as Date,
      capacity: Number(data.capacity ?? 0), confirmedBookingCount: Number(data.confirmedBookingCount ?? 0), rosterBookingCount: 0,
    } satisfies TrainerSlot];
  });
  if (!includeRosterCounts) return slots;
  // Only the displayed page needs these counts. Attendance reads its rosters
  // directly and skips this extra aggregation work.
  return Promise.all(slots.map(async slot => {
    const count = await readQuery(db.collection(`${root}/bookings`).where("slotId", "==", slot.id).where("status", "in", ["confirmed", "attended", "no-show"]).count());
    return { ...slot, rosterBookingCount: count.data().count };
  }));
}

export async function getTrainerSlotsPage(principal: Principal, options: { period: TrainerPeriod; after?: string; includeDrafts?: boolean; includeRosterCounts?: boolean; now?: Date }) {
  const context = await trainerContext(principal);
  const { root, timezone, trainerName } = context;
  const window = trainerScheduleWindow(options.period, timezone, options.now);
  const statuses = options.includeDrafts === false ? ["published", "completed"] : ["draft", "published", "completed"];
  const collectionPath = `${root}/slots`;
  let query = getAdminDb().collection(collectionPath).where("trainerUid", "==", principal.uid).where("status", "in", statuses);
  if (window.start) query = query.where("startsAt", ">=", Timestamp.fromDate(window.start));
  if (window.end) query = query.where("startsAt", "<", Timestamp.fromDate(window.end));
  query = query.orderBy("startsAt", window.direction);
  let after = validCursor(options.after);
  if (after) {
    const cursor = await readDocument(`${collectionPath}/${after}`);
    const data = cursor.data();
    const time = data?.startsAt?.toMillis();
    // A cursor from another trainer or period must not hide authorized results.
    if (!data || data.trainerUid !== principal.uid || !statuses.includes(data.status) || typeof time !== "number" ||
      window.start && time < window.start.getTime() || window.end && time >= window.end.getTime()) after = undefined;
  }
  const page = await readPage(query, collectionPath, after);
  const items = await slotViews(principal, root, trainerName, page.docs, options.includeRosterCounts !== false);
  return { items, nextCursor: page.nextCursor, after, timezone, today: window.today };
}

/** Independent of the today page: a long history or busy day cannot hide the feature. */
export async function getTrainerNextSession(principal: Principal, now = new Date()) {
  const { root, trainerName } = await trainerContext(principal);
  const query = getAdminDb().collection(`${root}/slots`).where("trainerUid", "==", principal.uid).where("status", "==", "published");
  const active = await readQuery(query.where("startsAt", "<=", Timestamp.fromDate(now)).where("endsAt", ">", Timestamp.fromDate(now)).orderBy("startsAt", "desc").orderBy("endsAt", "asc").limit(1));
  const result = active.empty ? await readQuery(query.where("startsAt", ">", Timestamp.fromDate(now)).orderBy("startsAt", "asc").limit(1)) : active;
  const slot = (await slotViews(principal, root, trainerName, result.docs, true))[0] ?? null;
  return { slot, current: !active.empty };
}
