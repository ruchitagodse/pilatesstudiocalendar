import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Timestamp, type DocumentData } from "firebase-admin/firestore";
import { requireWorkspace } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { readDocument, readQuery, withFirestoreQuota } from "./firebase/reads";
import { readPage } from "./firebase/pagination";
import { readStudioActor } from "./transaction-authority";
import { fixedDocumentId, fixedLocalDate } from "./fixed-schedule-contracts";
import { effectiveFixedVersion } from "./fixed-versions";
import { studioDate, shiftLocalDate } from "./fixed-setup-time";
import { studioLocalInstant } from "./schedule-time";

/** Display-only DTOs. Timestamp instances never cross the client boundary. */
export function weeklyPlain(value: DocumentData): DocumentData {
  const { work: privateWork, ...display } = value;
  void privateWork;
  return JSON.parse(JSON.stringify(display, (_key, item) => item && typeof item.toDate === "function" ? item.toDate().toISOString() : item));
}

export const adminWeeklyContext = cache(async () => {
  await connection();
  let principal;
  try { principal = await requireWorkspace("/studio"); } catch { redirect("/access-denied"); }
  const db = getAdminDb();
  let actor;
  try { actor = await withFirestoreQuota(() => db.runTransaction(tx => readStudioActor(tx, principal, ["owner", "staff"], "FORBIDDEN_FIXED_SETUP"))); }
  catch (error) {
    if (error instanceof Error && ["FORBIDDEN_FIXED_SETUP", "INACTIVE_STUDIO", "MEMBERSHIP_INACTIVE"].includes(error.message)) redirect("/access-denied");
    throw error;
  }
  const root = `studios/${actor.studioId}`, timezone = String(actor.studio.data()?.timezone ?? "Asia/Kolkata");
  return { principal, db, root, timezone, today: studioDate(new Date(), timezone), generationEnabled: actor.studio.data()?.fixedScheduleGenerationEnabled === true };
});

export async function weeklyOptions() {
  const { db, root } = await adminWeeklyContext();
  const [classes, trainers] = await Promise.all([
    readQuery(db.collection(`${root}/classes`).where("status", "==", "active")),
    readQuery(db.collection(`${root}/members`).where("roles", "array-contains", "trainer").where("status", "==", "active")),
  ]);
  return { classes: classes.docs.map(row => ({ id: row.id, name: String(row.data().name ?? "Class") })), trainers: trainers.docs.map(row => ({ id: row.id, name: String(row.data().displayName ?? "Trainer") })) };
}

export async function weeklyDashboardData() {
  const { db, root } = await adminWeeklyContext();
  const [classes, patterns, reservations, exceptions, activity] = await Promise.all([
    readQuery(db.collection(`${root}/slotSeries`).count()),
    readQuery(db.collection(`${root}/fixedSchedules`).where("status", "==", "active").count()),
    readQuery(db.collection(`${root}/bookings`).where("status", "==", "confirmed").count()),
    readQuery(db.collection(`${root}/scheduleExceptions`).count()),
    readQuery(db.collection(`${root}/auditEvents`).orderBy("createdAt", "desc").limit(5)),
  ]);
  return { counts: [classes.data().count, patterns.data().count, reservations.data().count, exceptions.data().count], activity: activity.docs.map(row => ({ id: row.id, ...weeklyPlain(row.data()) })) as DocumentData[] };
}

export async function weeklyClassPage(after?: string) {
  const { db, root } = await adminWeeklyContext();
  const page = await readPage(db.collection(`${root}/slotSeries`).orderBy("__name__"), `${root}/slotSeries`, after, 20);
  const rows = await Promise.all(page.docs.map(async row => {
    const latest = await readQuery(row.ref.collection("revisions").orderBy("revision", "desc").limit(1));
    return { id: row.id, ...weeklyPlain(row.data()), latest: weeklyPlain(latest.docs[0]?.data() ?? row.data()) };
  }));
  return { rows: rows as DocumentData[], next: page.nextCursor };
}

export async function weeklyClassDetail(seriesId: string) {
  const { root } = await adminWeeklyContext();
  if (!fixedDocumentId.safeParse(seriesId).success) notFound();
  const row = await readDocument(`${root}/slotSeries/${seriesId}`);
  if (!row.exists) notFound();
  const [latest, reviews] = await Promise.all([
    readQuery(row.ref.collection("revisions").orderBy("revision", "desc").limit(1)),
    readQuery(row.ref.collection("reviews").orderBy("localDate", "desc").limit(20)),
  ]);
  return { id: row.id, ...weeklyPlain(row.data()!), latest: weeklyPlain(latest.docs[0]?.data() ?? row.data()!), reviews: reviews.docs.map(item => ({ id: item.id, ...weeklyPlain(item.data()) })) } as DocumentData;
}

/** Direct customer links work beyond the first directory page and stay tenant-rooted. */
export async function weeklyCustomerDetail(uid: string, after?: string, requestId?: string, historyAfter?: string) {
  const { db, root, today } = await adminWeeklyContext();
  if (!fixedDocumentId.safeParse(uid).success || requestId && !fixedDocumentId.safeParse(requestId).success) notFound();
  const [member, schedule] = await Promise.all([readDocument(`${root}/members/${uid}`), readDocument(`${root}/fixedSchedules/${uid}`)]);
  if (!member.exists || !member.data()?.roles?.includes("customer")) notFound();
  const ref = schedule.ref;
  const [current, latestPage, requests, revisions, selectedRequest] = await Promise.all([
    schedule.exists ? withFirestoreQuota(() => db.runTransaction(tx => effectiveFixedVersion(tx, ref, today))) : null,
    readQuery(ref.collection("revisions").orderBy("revision", "desc").limit(1)),
    readPage(ref.collection("requests").orderBy("__name__"), `${ref.path}/requests`, after, 20),
    historyAfter !== undefined ? readPage(ref.collection("revisions").orderBy("revision", "desc"), `${ref.path}/revisions`, historyAfter || undefined, 20) : null,
    requestId ? readDocument(`${ref.path}/requests/${requestId}`) : null,
  ]);
  if (requestId && (!selectedRequest?.exists || selectedRequest.data()?.customerUid !== uid)) notFound();
  const latest = latestPage.docs[0]?.data() ?? null;
  const memo = new Map<string, Promise<DocumentData>>();
  function details(ids: string[], date: string) {
    return Promise.all(ids.map(seriesId => {
      const key = JSON.stringify([seriesId, date]);
      if (!memo.has(key)) memo.set(key, (async () => {
        fixedDocumentId.parse(seriesId);
        const version = await withFirestoreQuota(() => db.runTransaction(tx => effectiveFixedVersion(tx, db.doc(`${root}/slotSeries/${seriesId}`), date)));
        return version ? { seriesId, ...weeklyPlain(version) } : { seriesId, unavailable: true, className: "Weekly class unavailable" };
      })());
      return memo.get(key)!;
    }));
  }
  const requestRows: DocumentData[] = requests.docs.map(row => ({ id: row.id, ...weeklyPlain(row.data()) }));
  const chosen = selectedRequest?.exists ? { id: selectedRequest.id, ...weeklyPlain(selectedRequest.data()!) } as DocumentData : null;
  if (chosen && !requestRows.some(row => row.id === chosen.id)) requestRows.push(chosen);
  const [currentDetails, latestDetails, requestDetails] = await Promise.all([
    details((current?.selections ?? []).map((item: DocumentData) => item.seriesId), today),
    details((latest?.selections ?? []).map((item: DocumentData) => item.seriesId), latest?.startsOn ?? today),
    chosen ? details(chosen.seriesIds ?? [], chosen.startsOn) : [],
  ]);
  const subscriptionId = member.data()?.activeSubscriptionId;
  const subscription = typeof subscriptionId === "string" && fixedDocumentId.safeParse(subscriptionId).success ? await readDocument(`${root}/subscriptions/${subscriptionId}`) : null;
  const sub = subscription?.data(), ends = sub?.effectiveEndsAt ?? sub?.endsAt;
  const eligible = member.data()?.status === "active" && sub?.customerUid === uid && sub?.status === "active" && typeof ends?.toMillis === "function" && ends.toMillis() > Date.now();
  return {
    id: uid, ...(schedule.exists ? weeklyPlain(schedule.data()!) : { revision: 0, status: "not-set-up", approval: null }),
    choice: { customerName: String(member.data()?.displayName ?? "Customer"), subscriptionId: eligible ? subscriptionId : null, subscriptionName: eligible ? String(sub?.historicalTerms?.planName ?? "Active membership") : "No eligible active membership" },
    current: current ? weeklyPlain(current) : null, latest: latest ? weeklyPlain(latest) : null, currentDetails, latestDetails,
    requests: requestRows, nextRequests: requests.nextCursor, selectedRequest: chosen, requestDetails,
    history: revisions?.docs.map(row => ({ id: row.id, ...weeklyPlain(row.data()) })) ?? [], nextHistory: revisions?.nextCursor ?? null,
  } as DocumentData;
}

export async function weeklyExceptionPage(after?: string) {
  const { db, root } = await adminWeeklyContext();
  const page = await readPage(db.collection(`${root}/scheduleExceptions`).orderBy("localDate", "desc"), `${root}/scheduleExceptions`, after, 20);
  const rows = await Promise.all(page.docs.map(async row => {
    const value = row.data();
    let scopeName = "";
    if (value.scope !== "studio" && fixedDocumentId.safeParse(value.scopeId).success) {
      const target = await readDocument(`${root}/${value.scope === "trainer" ? "members" : "slotSeries"}/${value.scopeId}`);
      scopeName = String(target.data()?.displayName ?? target.data()?.className ?? "");
    }
    return { id: row.id, ...weeklyPlain(value), scopeName };
  }));
  return { rows: rows as DocumentData[], next: page.nextCursor };
}

export async function weeklyReservationPage(date?: string, after?: string) {
  const { db, root, today, timezone } = await adminWeeklyContext();
  const start = fixedLocalDate.safeParse(date).success ? date! : today, end = shiftLocalDate(start, 7);
  const query = db.collection(`${root}/bookings`).where("slotStartsAt", ">=", Timestamp.fromDate(studioLocalInstant(start, "00:00", timezone))).where("slotStartsAt", "<", Timestamp.fromDate(studioLocalInstant(end, "00:00", timezone))).orderBy("slotStartsAt", "asc");
  const page = await readPage(query, `${root}/bookings`, after, 25);
  const members = new Map<string, Promise<DocumentData | undefined>>(), slots = new Map<string, Promise<DocumentData | undefined>>();
  const rows = await Promise.all(page.docs.map(async row => {
    const value = row.data(), uid = fixedDocumentId.parse(value.customerUid), slotId = fixedDocumentId.parse(value.slotId);
    if (!members.has(uid)) members.set(uid, readDocument(`${root}/members/${uid}`).then(doc => doc.data()));
    if (!slots.has(slotId)) slots.set(slotId, readDocument(`${root}/slots/${slotId}`).then(doc => doc.data()));
    const [member, slot] = await Promise.all([members.get(uid), slots.get(slotId)]);
    return { id: row.id, ...weeklyPlain(value), customerName: String(member?.displayName ?? "Customer"), trainerName: String(value.trainerName ?? slot?.trainerName ?? "Trainer"), capacity: Number(slot?.capacity ?? 0), booked: Number(slot?.confirmedBookingCount ?? 0) };
  }));
  return { rows: rows as DocumentData[], next: page.nextCursor, start, end: shiftLocalDate(end, -1) };
}
