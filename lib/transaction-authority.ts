import "server-only";
import type { Transaction } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { validCursor } from "./firebase/pagination";

/** Reads current authority in the domain transaction; never accepts a browser tenant. */
export async function readStudioActor(tx: Transaction, principal: Principal, allowedRoles: readonly string[], forbidden: string) {
  const studioId = validCursor(principal.studioId), uid = validCursor(principal.uid);
  if (!studioId || !uid || ["/super-admin", "/access-denied"].includes(principal.workspace) || !principal.roles.some(role => allowedRoles.includes(role))) throw new Error(forbidden);
  const db = getAdminDb();
  const [studio, actor] = await Promise.all([
    tx.get(db.doc(`studios/${studioId}`)), tx.get(db.doc(`studios/${studioId}/members/${uid}`)),
  ]);
  if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
  if (!actor.exists || actor.data()?.status !== "active") throw new Error("MEMBERSHIP_INACTIVE");
  const roles: unknown = actor.data()?.roles;
  if (!Array.isArray(roles) || !roles.some(role => allowedRoles.includes(role))) throw new Error(forbidden);
  return { studio, actor, studioId, roles: roles as string[] };
}
