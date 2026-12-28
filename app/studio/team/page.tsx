import { redirect } from "next/navigation";
import { connection } from "next/server";
import { TeamManager } from "@/app/components/team-manager";
import { ListPagination } from "@/app/components/list-pagination";
import { requireWorkspace } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { readPage } from "@/lib/firebase/pagination";

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ after?: string; invitationsAfter?: string; role?: string }> }) {
  await connection();
  const { after, invitationsAfter, role } = await searchParams;
  let principal;
  try { principal = await requireWorkspace("/studio"); } catch { redirect("/access-denied"); }
  if (!principal.roles.includes("owner") || !principal.studioId) redirect("/access-denied");
  const studioId = principal.studioId;
  const db = getAdminDb();
  const [memberPage, invitationPage] = await Promise.all([
    readPage(db.collection(`studios/${studioId}/members`), `studios/${studioId}/members`, after),
    readPage(db.collection(`studios/${studioId}/invitations`).where("status", "==", "pending"), `studios/${studioId}/invitations`, invitationsAfter),
  ]);
  const members = memberPage.docs.map((doc) => {
    const data = doc.data();
    return { uid: doc.id, displayName: String(data.displayName ?? ""), email: String(data.email ?? ""), roles: (data.roles ?? []) as string[], status: data.status === "inactive" ? "inactive" as const : "active" as const };
  });
  const invitations = invitationPage.docs.map((doc) => {
    const data = doc.data();
    return { id: doc.id, email: String(data.email ?? ""), displayName: String(data.displayName ?? ""), roles: (data.roles ?? []) as string[], status: String(data.status), expiresAt: data.expiresAt?.toDate().toISOString() ?? new Date(0).toISOString() };
  });
  const defaultRole = role === "customer" || role === "trainer" || role === "staff" ? role : undefined;
  const params: Record<string, string> = defaultRole ? { role: defaultRole } : {};
  return <>
    <TeamManager key={defaultRole ?? "all"} members={members} invitations={invitations} defaultRole={defaultRole} />
    <section aria-label="Team member pages"><ListPagination pathname="/studio/team" after={after} nextCursor={memberPage.nextCursor} params={{ ...params, ...(invitationsAfter ? { invitationsAfter } : {}) }} /></section>
    <section aria-label="Invitation pages"><ListPagination pathname="/studio/team" after={invitationsAfter} nextCursor={invitationPage.nextCursor} cursorKey="invitationsAfter" params={{ ...params, ...(after ? { after } : {}) }} /></section>
  </>;
}
