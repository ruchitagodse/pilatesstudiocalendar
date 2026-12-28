import "server-only";
import nodemailer from "nodemailer";
import { FieldValue } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import { assertTeamPasswordAuthority, invitationTokenMatches } from "@/lib/team-logic";
import { invitationEmailTemplate } from "@/lib/invitation-email-template";
import { readStudioActor } from "@/lib/transaction-authority";

export function invitationOrigin() {
  const deploymentHost = process.env.VERCEL_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || (deploymentHost ? `https://${deploymentHost}` : process.env.NODE_ENV === "development" ? "http://localhost:3000" : "");
  if (!configured) throw new Error("Configure APP_URL before sending invitations.");
  const url = new URL(configured);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) throw new Error("Invitation URL must use HTTPS.");
  return url.origin;
}

/** SMTP acceptance is recorded separately from membership activation and inbox delivery. */
export async function emailTeamInvitation(principal: Principal, invitationId: string, secret: string): Promise<boolean> {
  const studioId = assertTeamPasswordAuthority(principal);
  const db = getAdminDb();
  const invitationRef = db.doc(`studios/${studioId}/invitations/${invitationId}`);
  const attempt = db.collection(`studios/${studioId}/auditEvents`).doc();
  let claimed = false;
  // A late SMTP response must never overwrite a replacement token's delivery state.
  async function finish(status: "submitted" | "unconfirmed") {
    await withFirestoreQuota(() => db.runTransaction(async (transaction) => {
      const invitation = await transaction.get(invitationRef);
      const record = invitation.data();
      if (record && invitationTokenMatches(secret, String(record.tokenHash)) && record.emailDelivery?.attemptId === attempt.id) {
        transaction.update(invitationRef, { emailDelivery: { status, attemptId: attempt.id, attemptedAt: record.emailDelivery.attemptedAt, completedAt: FieldValue.serverTimestamp() } });
      }
      transaction.update(attempt, { result: status, completedAt: FieldValue.serverTimestamp() });
    }));
  }
  try {
    const data = await withFirestoreQuota(() => db.runTransaction(async (transaction) => {
      const { studio } = await readStudioActor(transaction, principal, ["owner"], "FORBIDDEN_TEAM");
      const invitation = await transaction.get(invitationRef);
      const record = invitation.data();
      if (studio.data()?.status !== "active" || !record || record.status !== "pending" || record.expiresAt.toMillis() <= Date.now() || !invitationTokenMatches(secret, String(record.tokenHash))) throw new Error("INVITATION_UNAVAILABLE");
      // One attempt per token generation. Uncertain sends require explicit reissue.
      if (record.emailDelivery?.status && record.emailDelivery.status !== "not_attempted") return { previousStatus: record.emailDelivery.status as string };
      transaction.update(invitationRef, { emailDelivery: { status: "attempting", attemptId: attempt.id, attemptedAt: FieldValue.serverTimestamp() } });
      transaction.set(attempt, { action: "membership.invitation_email", actorUid: principal.uid, targetId: invitationId, createdAt: FieldValue.serverTimestamp(), result: "attempting" });
      return { studioName: String(studio.data()?.name || "Your studio"), name: String(record.displayName || ""), email: String(record.email), roles: record.roles as string[], expiresAt: record.expiresAt.toDate() as Date };
    }));
    if ("previousStatus" in data) return data.previousStatus === "submitted";
    claimed = true;
    const host = process.env.SMTP_HOST;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASSWORD;
    const port = Number(process.env.SMTP_PORT || "465");
    if (!host || !user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_NOT_CONFIGURED");
    const applicationUrl = invitationOrigin();
    const invitationUrl = new URL(`/invite/${encodeURIComponent(invitationId)}?token=${encodeURIComponent(secret)}`, applicationUrl).toString();
    const transport = nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000 });
    try {
      const sent = await transport.sendMail({ from: { name: "Studio Calendar by PROSPERA", address: user }, to: data.email, ...invitationEmailTemplate({ ...data, invitationUrl, applicationUrl }), disableFileAccess: true, disableUrlAccess: true });
      if (!sent.accepted.some((recipient: string | { address: string }) => (typeof recipient === "string" ? recipient : recipient.address).toLowerCase() === data.email.toLowerCase())) throw new Error("SMTP_NOT_ACCEPTED");
    } finally { transport.close(); }
    await finish("submitted");
    return true;
  } catch {
    // Never expose SMTP credentials, provider error details or the invitation token.
    if (claimed) await finish("unconfirmed").catch(() => undefined);
    return false;
  }
}
