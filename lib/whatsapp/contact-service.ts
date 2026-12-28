import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import { readStudioActor } from "@/lib/transaction-authority";
import { consentText, consentVersion, contactSchema, normalizeAutomationPhone, contactAllowed } from "./automation-logic";
import { keyFor } from "./logic";

export async function customerWhatsAppContact(principal: Principal) {
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studioId } = await readStudioActor(tx, principal, ["customer"], "Access denied.");
    const row = await tx.get(getAdminDb().doc(`studios/${studioId}/whatsappContacts/${principal.uid}`));
    const data = row.data();
    const suppression = data?.phone ? await tx.get(getAdminDb().doc(`studios/${studioId}/festivalRecipients/${keyFor(data.phone)}`)) : null;
    return { phone: String(data?.phone || ""), consent: contactAllowed(data, suppression?.data()) };
  }));
}

export async function saveCustomerWhatsAppContact(principal: Principal, raw: unknown) {
  const input = contactSchema.parse(raw);
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studioId } = await readStudioActor(tx, principal, ["customer"], "Access denied.");
    const root = getAdminDb().doc(`studios/${studioId}`), ref = root.collection("whatsappContacts").doc(principal.uid);
    const operation = root.collection("whatsappContactOperations").doc(input.requestId);
    const [row, prior] = await Promise.all([tx.get(ref), tx.get(operation)]);
    const fingerprint = keyFor(JSON.stringify(input));
    if (prior.exists) {
      if (prior.data()?.fingerprint !== fingerprint || prior.data()?.actorUid !== principal.uid) throw new Error("Request ID already used.");
      return { saved: true };
    }
    const phone = input.consent ? normalizeAutomationPhone(input.phone) : String(row.data()?.phone || "");
    const suppressionRef = phone ? root.collection("festivalRecipients").doc(keyFor(phone)) : null;
    // Read before writes even when withdrawing consent; explicit renewed opt-in
    // is the only action that can remove an existing STOP suppression.
    const suppression = suppressionRef ? await tx.get(suppressionRef) : null;
    const now = Timestamp.now();
    tx.set(ref, { phone, consent: input.consent, consentVersion, templateCategory: "marketing", consentText,
      customerUid: principal.uid, recordedBy: principal.uid, source: "customer_profile", updatedAt: now });
    if (input.consent && suppressionRef && suppression?.data()?.optedOut === true) {
      // Renew permission for booking automation only; festival suppression remains.
      tx.set(ref, { renewedAfterStopAt: now }, { merge: true });
    }
    tx.create(operation, { actorUid: principal.uid, fingerprint, createdAt: now });
    tx.create(root.collection("auditEvents").doc(`whatsapp-contact-${input.requestId}`), {
      action: input.consent ? "whatsapp.permission_granted" : "whatsapp.permission_withdrawn", studioId,
      actorUid: principal.uid, targetId: principal.uid, result: "success", createdAt: now,
      after: { consent: input.consent, consentVersion, phoneHash: phone ? keyFor(phone) : null },
    });
    return { saved: true };
  }));
}
