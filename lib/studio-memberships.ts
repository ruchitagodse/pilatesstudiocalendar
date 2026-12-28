import "server-only";

import { FieldPath, type DocumentSnapshot } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { readPage, validCursor } from "./firebase/pagination";
import { readDocument, readQuery } from "./firebase/reads";
import { expireSubscriptionIfDue, subscriptionUsableCredits } from "./entitlements";
import { pauseAllowanceDays } from "./subscription-lifecycle-logic";

export type MembershipListOptions = { after?: string; query?: string; history?: boolean; selectedSubscriptionId?: string | null; ledgerAfter?: string };
export type MembershipView = "plans" | "subscriptions" | "credits" | "pauses";

function recordId(value: string) {
  const id = validCursor(value);
  if (!id) throw new Error("INVALID_MEMBERSHIP_REFERENCE");
  return id;
}

export function membershipSearch(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

export function membershipParams(params: Record<string, unknown>) {
  return {
    customerUid: typeof params.customer === "string" && validCursor(params.customer) ? params.customer : null,
    selectedSubscriptionId: typeof params.subscription === "string" && validCursor(params.subscription) ? params.subscription : null,
    options: { after: validCursor(params.after), query: membershipSearch(params.q), history: params.history === "1", ledgerAfter: validCursor(params.ledgerAfter) },
  };
}

/** Only trusted callers supply the principal. Browser IDs never supply a tenant. */
export async function readStudioMemberships(principal: Principal, customerUid: string | null, view: MembershipView, options: MembershipListOptions = {}) {
  if (!principal.studioId || !principal.roles.some(role => role === "owner" || role === "staff")) throw new Error("FORBIDDEN_ENTITLEMENTS");
  const studioId = principal.studioId;
  const root = `studios/${studioId}`;
  const db = getAdminDb();
  const query = membershipSearch(options.query);
  const after = validCursor(options.after);
  const subscriptions = db.collection(`${root}/subscriptions`);

  async function ownedRecord(snapshot: DocumentSnapshot, uid: string) {
    if (!snapshot.exists || snapshot.data()?.customerUid !== uid) return null;
    const data = snapshot.data()!;
    const effectiveEnd = data.effectiveEndsAt ?? data.endsAt;
    const lifecycleDue = data.status === "active" && effectiveEnd?.toMillis() <= Date.now() ||
      data.status === "paused" && data.pauseEndsAt?.toMillis() <= Date.now();
    if (lifecycleDue && await expireSubscriptionIfDue(studioId, snapshot.id)) {
      // Lifecycle writes must bypass the request memo.
      snapshot = await readQuery(snapshot.ref);
    }
    return snapshot;
  }

  async function currentRecord(uid: string, member: FirebaseFirestore.DocumentData) {
    for (const pointer of new Set([member.activeSubscriptionId, member.latestSubscriptionId])) {
      if (typeof pointer !== "string" || !validCursor(pointer)) continue;
      const snapshot = await ownedRecord(await readDocument(`${root}/subscriptions/${pointer}`), uid);
      if (snapshot) return snapshot;
    }
    // Legacy members may predate pointers. Do not truncate their history to find
    // the current record: prefer active/paused, otherwise newest historical start.
    const active = await readQuery(subscriptions.where("customerUid", "==", uid).where("status", "in", ["active", "paused"]).limit(1));
    if (active.docs[0]) return ownedRecord(active.docs[0], uid);
    const latest = await readQuery(subscriptions.where("customerUid", "==", uid).orderBy("startsAt", "desc").limit(1));
    return latest.docs[0] ? ownedRecord(latest.docs[0], uid) : null;
  }

  async function row(snapshot: DocumentSnapshot, uid: string, member?: FirebaseFirestore.DocumentData) {
    const data = snapshot.data()!;
    const profile = member ?? (await readDocument(`${root}/members/${recordId(uid)}`)).data();
    const endsAt = data.endsAt.toDate() as Date;
    const effectiveEndsAt = (data.effectiveEndsAt ?? data.endsAt).toDate() as Date;
    const durationMonths = Number(data.historicalTerms?.durationMonths ?? data.durationMonths ?? 0) || null;
    const availableCredits = Number(data.availableCredits ?? 0);
    const reservedCredits = Number(data.reservedCredits ?? 0);
    const status: "active" | "paused" | "inactive" = data.status === "active" || data.status === "paused" ? data.status : "inactive";
    return {
      id: snapshot.id, customerUid: uid,
      customerName: String(profile?.displayName ?? "").trim() || String(profile?.email ?? "") || "Historical customer",
      customerEmail: String(profile?.email ?? ""), planName: String(data.historicalTerms?.planName ?? "Plan"), status,
      inactiveReason: data.inactiveReason ? String(data.inactiveReason) : null,
      startsAt: data.startsAt.toDate().toISOString() as string, endsAt: endsAt.toISOString(), effectiveEndsAt: effectiveEndsAt.toISOString(),
      availableCredits, reservedCredits,
      usedCredits: Math.max(0, Number(data.historicalTerms?.creditAllocation ?? 0) - availableCredits - reservedCredits),
      usableCredits: subscriptionUsableCredits({ status, endsAt: effectiveEndsAt, availableCredits }),
      durationMonths, pauseDaysUsed: Number(data.pauseDaysUsed ?? 0), pauseAllowanceDays: pauseAllowanceDays(durationMonths ?? undefined),
      pauseEndsAt: (data.pauseEndsAt?.toDate?.().toISOString() as string | undefined) ?? null,
    };
  }

  type Row = Awaited<ReturnType<typeof row>>;
  const items: Row[] = [];
  let nextCursor: string | null = null;
  const history = Boolean(customerUid && options.history);
  if (customerUid) {
    const uid = recordId(customerUid);
    const member = await readDocument(`${root}/members/${uid}`);
    if (history) {
      const page = await readPage(subscriptions.where("customerUid", "==", uid).orderBy("startsAt", "desc"), subscriptions.path, after);
      const snapshots = await Promise.all(page.docs.map(snapshot => ownedRecord(snapshot, uid)));
      items.push(...await Promise.all(snapshots.filter(snapshot => snapshot !== null).map(snapshot => row(snapshot, uid, member.data()))));
      nextCursor = page.nextCursor;
    } else {
      const snapshot = await currentRecord(uid, member.data() ?? {});
      if (snapshot) items.push(await row(snapshot, uid, member.data()));
    }
  } else if (view !== "plans") {
    const members = db.collection(`${root}/members`).where("roles", "array-contains", "customer").orderBy(FieldPath.documentId());
    let cursor = after;
    // Search at most 100 customers per request. Continue from the last consumed
    // customer even if a section has no matches. No result is silently dropped.
    for (let section = 0; section < 4; section++) {
      const page = await readPage(members, `${root}/members`, cursor);
      const rows = await Promise.all(page.docs.map(async member => {
        const snapshot = await currentRecord(member.id, member.data());
        return snapshot ? row(snapshot, member.id, member.data()) : null;
      }));
      for (let index = 0; index < rows.length; index++) {
        const item = rows[index];
        if (item && (view !== "pauses" || item.durationMonths) &&
          (!query || `${item.customerName} ${item.customerEmail} ${item.planName}`.toLowerCase().includes(query.toLowerCase()))) items.push(item);
        if (items.length === 25) {
          nextCursor = index < rows.length - 1 || page.nextCursor ? page.docs[index].id : null;
          return { subscriptions: items, nextCursor, after, query, history, selectedRecord: await selectedRecord() };
        }
      }
      nextCursor = page.nextCursor;
      if (!nextCursor) break;
      cursor = nextCursor;
    }
  }

  async function selectedRecord() {
    if (!options.selectedSubscriptionId) return null;
    const snapshot = await readDocument(`${root}/subscriptions/${recordId(options.selectedSubscriptionId)}`);
    const uid = snapshot.data()?.customerUid;
    if (!snapshot.exists || typeof uid !== "string" || !validCursor(uid) || customerUid && customerUid !== uid) return null;
    const owned = await ownedRecord(snapshot, uid);
    return owned ? row(owned, uid) : null;
  }
  return { subscriptions: items, nextCursor, after, query, history, selectedRecord: await selectedRecord() };
}

export type StudioMembership = Awaited<ReturnType<typeof readStudioMemberships>>["subscriptions"][number];
