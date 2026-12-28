import { readDocument, readQuery } from "@/lib/firebase/reads";
import { readPage } from "@/lib/firebase/pagination";
import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { readStudioMemberships, type MembershipListOptions, type MembershipView } from "@/lib/studio-memberships";

export async function getEntitlementData(requestedSubscriptionId: string | null, requestedCustomerUid: string | null = null, view: MembershipView = "subscriptions", options: MembershipListOptions = {}) {
  let principal;
  try { principal = await requireWorkspace("/studio"); } catch { redirect("/"); }
  if (!principal.studioId) redirect("/access-denied");
  const root = `studios/${principal.studioId}`;
  const db = getAdminDb();
  const [membershipPage, planDocs, studio] = await Promise.all([
    readStudioMemberships(principal, requestedCustomerUid, view, { ...options, selectedSubscriptionId: requestedSubscriptionId }),
    // Plans are a complete small selector catalog, not a truncated customer list.
    view === "pauses" ? Promise.resolve(null) : readQuery(db.collection(`${root}/plans`).orderBy("createdAt", "desc")),
    readDocument(root),
  ]);
  const plans = (planDocs?.docs ?? []).map(doc => {
    const data = doc.data();
    return { id: doc.id, name: String(data.name), description: String(data.description ?? ""), pricePaise: Number(data.pricePaise), creditAllocation: Number(data.creditAllocation), validityDays: Number(data.validityDays ?? 0) || null, durationMonths: Number(data.durationMonths ?? 0) || null, status: data.status as "draft" | "active" | "retired" };
  });
  const ledgerPath = membershipPage.selectedRecord ? `${root}/subscriptions/${membershipPage.selectedRecord.id}/ledger` : null;
  const ledgerPage = ledgerPath ? await readPage(db.collection(ledgerPath).orderBy("createdAt", "desc"), ledgerPath, options.ledgerAfter) : null;
  const ledger = (ledgerPage?.docs ?? []).map(doc => {
    const data = doc.data();
    return { id: doc.id, action: String(data.action), amount: Number(data.amount), balanceBefore: Number(data.balanceBefore), balanceAfter: Number(data.balanceAfter), reason: String(data.reason ?? ""), createdAt: data.createdAt?.toDate().toISOString() ?? new Date(0).toISOString() };
  });
  const pathname = view === "pauses" ? "/studio/pause-requests" : view === "credits" ? "/studio/credits" : "/studio/subscriptions";
  const params: Record<string, string> = {};
  if (requestedCustomerUid) params.customer = requestedCustomerUid;
  if (membershipPage.query) params.q = membershipPage.query;
  if (membershipPage.history) params.history = "1";
  const pagination = { pathname, params, after: membershipPage.after, nextCursor: membershipPage.nextCursor };
  const ledgerParams = { ...params, ...(membershipPage.after ? { after: membershipPage.after } : {}), ...(requestedSubscriptionId ? { subscription: requestedSubscriptionId } : {}) };
  return {
    plans, subscriptions: membershipPage.subscriptions, ledger,
    selectedRecord: membershipPage.selectedRecord,
    historyMode: membershipPage.history, searchQuery: membershipPage.query,
    pagination, ledgerPagination: { pathname, params: ledgerParams, cursorKey: "ledgerAfter", after: options.ledgerAfter, nextCursor: ledgerPage?.nextCursor ?? null },
    returnHref: `${pathname}?${new URLSearchParams({ ...params, ...(membershipPage.after ? { after: membershipPage.after } : {}) })}`,
    timezone: String(studio.data()?.timezone ?? "UTC"),
  };
}
