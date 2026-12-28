import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { deliverAutomation, processAutomationStudio } from "@/lib/whatsapp/automation-worker";
import { saveCustomerWhatsAppContact, customerWhatsAppContact } from "@/lib/whatsapp/contact-service";
import { consentVersion, reminderDueAt } from "@/lib/whatsapp/automation-logic";
import { keyFor } from "@/lib/whatsapp/logic";
import type { Principal } from "@/lib/auth/server";
import { stageAutomation } from "@/lib/whatsapp/automation-outbox";
import { automationKeys } from "@/lib/whatsapp/automation-settings";
import { processExpiryStudio } from "@/lib/whatsapp/expiry-worker";
import { addCalendarDays } from "@/lib/subscription-lifecycle-logic";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || "");
describe.skipIf(!enabled)("WhatsApp automation transactional delivery", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  afterAll(async () => { await deleteApp(app); });
  async function fixture(kind = "waitlistConfirmations") {
    const db = getFirestore(app), studioId = `wa-${randomUUID()}`, uid = `customer-${randomUUID()}`, root = `studios/${studioId}`, now = Date.now();
    const timezone = ["UTC", "Asia/Kolkata", "Pacific/Honolulu"].find(timeZone => {
      const hour = Number(new Intl.DateTimeFormat("en", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now)); return hour >= 8 && hour < 21;
    })!;
    const starts = now + 4 * 3600000 - 60000;
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone, name: "Test studio", whatsappAutomationAccess: { enabled: true, revision: 1, enabledSinceMs: 0 } });
    batch.set(db.doc(`${root}/members/${uid}`), { status: "active", roles: ["customer"], displayName: "Ananya" });
    batch.set(db.doc(`userMemberships/${uid}`), { studioId, status: "active", roles: ["customer"] });
    batch.set(db.doc(`${root}/settings/whatsappAutomation`), { ...Object.fromEntries(automationKeys.map(key => [key, true])), enabledSince: Object.fromEntries(automationKeys.map(key => [key, now - 7200000])) });
    batch.set(db.doc(`${root}/whatsappContacts/${uid}`), { phone: "919999999999", consent: true, consentVersion });
    batch.set(db.doc(`${root}/slots/slot`), { status: kind === "classCancellationAlerts" ? "cancelled" : "published", className: "Pilates", startsAt: Timestamp.fromMillis(starts), timezone });
    batch.set(db.doc(`${root}/bookings/booking`), { customerUid: uid, slotId: "slot", status: kind === "classCancellationAlerts" ? "voided" : "confirmed", operationId: "waitlist-promotion-test", voidReason: "studio_cancelled", studioClosureOperationId: "closure" });
    batch.set(db.doc(`${root}/bookingNotices/notice`), { studioId, bookingId: "booking", customerUid: uid, slotId: "slot", operationId: "closure", message: "Pilates was cancelled. Your reserved session was returned." });
    const job = db.doc(`${root}/whatsappAutomationJobs/job`);
    const due = kind === "bookingReminders" ? reminderDueAt(starts, timezone) : now;
    batch.set(job, { schemaVersion: 1, studioId, customerUid: uid, slotId: "slot", bookingId: "booking", kind, state: "pending", dueAtMs: due, createdAtMs: now - 3600000, expiresAtMs: now + 3600000, ...(kind === "classCancellationAlerts" ? { noticeId: "notice" } : {}) });
    await batch.commit();
    vi.stubEnv("WHATSAPP_STUDIO_ID", "");
    vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", JSON.stringify([{ studioId, phoneNumberId: "123", displayNumber: "Test", accessToken: "fake", appSecret: "fake", verifyToken: "fake-verify-token-long", graphVersion: "v27.0", templates: [{ name: "auto_temp", language: "en", parameters: 2 }] }]));
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ messages: [{ id: "wamid.test" }] })));
    const principal: Principal = { uid, studioId, roles: ["customer"], workspace: "/customer", superAdmin: false, email: null };
    return { db, root, job, studioId, uid, principal, now, starts, timezone };
  }
  it("submits each event once under concurrent workers and records conversation/provider evidence", async () => {
    for (const kind of ["bookingReminders", "waitlistConfirmations", "classCancellationAlerts"]) {
      const f = await fixture(kind);
      await Promise.all([deliverAutomation(f.job), deliverAutomation(f.job)]);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect((await f.job.get()).data()).toMatchObject({ state: "accepted", providerMessageId: "wamid.test" });
      const chats = await f.db.collection(`${f.root}/whatsappConversations`).get();
      expect(chats.size).toBe(1);
      expect((await chats.docs[0].ref.collection("messages").get()).docs[0].data()).toMatchObject({ status: "accepted", providerMessageId: "wamid.test" });
      await deliverAutomation(f.job); expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
  it("does not send for either switch Off, no consent, STOP, cancelled booking, changed tenant or old event", async () => {
    for (const scenario of ["master", "event", "consent", "stop", "cancelled", "tenant", "old", "expired"]) {
      const f = await fixture();
      if (scenario === "master") await f.db.doc(`${f.root}/settings/whatsappAutomation`).update({ enabled: false });
      if (scenario === "event") await f.db.doc(`${f.root}/settings/whatsappAutomation`).update({ waitlistConfirmations: false });
      if (scenario === "consent") await f.db.doc(`${f.root}/whatsappContacts/${f.uid}`).update({ consent: false });
      if (scenario === "stop") await f.db.doc(`${f.root}/festivalRecipients/${keyFor("919999999999")}`).set({ optedOut: true, updatedAt: Timestamp.now() });
      if (scenario === "cancelled") await f.db.doc(`${f.root}/bookings/booking`).update({ status: "cancelled-free" });
      if (scenario === "tenant") await f.db.doc(`userMemberships/${f.uid}`).update({ studioId: "other" });
      if (scenario === "old") await f.db.doc(`${f.root}/settings/whatsappAutomation`).update({ "enabledSince.enabled": Date.now() });
      if (scenario === "expired") await f.job.update({ expiresAtMs: 0 });
      await deliverAutomation(f.job);
      expect(fetch).not.toHaveBeenCalled(); expect((await f.job.get()).data()?.state).toBe("skipped");
    }
  });
  it("never resends unknown outcomes or abandoned send claims", async () => {
    const f = await fixture();
    vi.mocked(fetch).mockRejectedValueOnce(new Error("timeout"));
    await deliverAutomation(f.job); await deliverAutomation(f.job);
    expect(fetch).toHaveBeenCalledTimes(1); expect((await f.job.get()).data()?.state).toBe("unknown");
    const g = await fixture(); await g.job.update({ state: "sending", dueAtMs: 0, token: "lost" });
    await deliverAutomation(g.job);
    expect(fetch).not.toHaveBeenCalled(); expect((await g.job.get()).data()?.code).toBe("interrupted_dispatch");
  });
  it("does not cross studio boundaries from a forged job", async () => {
    const f = await fixture(); await f.job.update({ studioId: "foreign" });
    await expect(deliverAutomation(f.job)).rejects.toThrow("INVALID_AUTOMATION_SCOPE");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rechecks the master switch after claiming and before provider submission", async () => {
    const f = await fixture(), run = f.db.runTransaction.bind(f.db);
    let calls = 0;
    const spy = vi.spyOn(f.db, "runTransaction").mockImplementation(async (fn, options) => {
      const result = await run(fn, options);
      if (++calls === 1) await f.db.doc(`${f.root}/settings/whatsappAutomation`).update({ enabled: false });
      return result;
    });
    try {
      await deliverAutomation(f.job);
      expect(fetch).not.toHaveBeenCalled();
      expect((await f.job.get()).data()?.code).toBe("switch_off");
    } finally { spy.mockRestore(); }
  });
  it("blocks every trigger without platform access, even when studio switches are On", async () => {
    for (const kind of automationKeys.filter(key => key !== "enabled")) {
      const f = await fixture();
      await f.job.update({ kind });
      await f.db.doc(f.root).update({ whatsappAutomationAccess: { enabled: false } });
      await deliverAutomation(f.job);
      expect(fetch).not.toHaveBeenCalled();
      expect((await f.job.get()).data()?.code).toBe("platform_access_disabled");
    }
  });
  it("rechecks platform revocation between claiming and provider submission", async () => {
    const f = await fixture(), run = f.db.runTransaction.bind(f.db);
    let calls = 0;
    const spy = vi.spyOn(f.db, "runTransaction").mockImplementation(async (fn, options) => {
      const result = await run(fn, options);
      if (++calls === 1) await f.db.doc(f.root).update({ whatsappAutomationAccess: { enabled: false } });
      return result;
    });
    try {
      await deliverAutomation(f.job);
      expect(fetch).not.toHaveBeenCalled();
      expect((await f.job.get()).data()?.code).toBe("platform_access_disabled");
    } finally { spy.mockRestore(); }
  });
  it("defaults missing access to denied and does not replay jobs from before a new grant", async () => {
    const f = await fixture();
    await f.db.doc(f.root).set({ status: "active", timezone: f.timezone });
    await deliverAutomation(f.job);
    expect((await f.job.get()).data()?.code).toBe("platform_access_disabled");
    const g = await fixture();
    await g.db.doc(g.root).update({ whatsappAutomationAccess: { enabled: true, enabledSinceMs: Date.now() } });
    await deliverAutomation(g.job);
    expect((await g.job.get()).data()?.code).toBe("predates_platform_access");
    expect(fetch).not.toHaveBeenCalled();
    const h = await fixture();
    await h.db.doc(h.root).update({ whatsappAutomationAccess: { enabled: false } });
    expect(await processExpiryStudio(h.studioId)).toMatchObject({ scanned: 0, queued: 0 });
    expect((await h.db.doc(`${h.root}/settings/whatsappExpirySweep`).get()).exists).toBe(false);
  });
  it("records self-service permission, withdrawal and explicit renewal after STOP without clearing festival suppression", async () => {
    const f = await fixture();
    const suppression = f.db.doc(`${f.root}/festivalRecipients/${keyFor("919999999999")}`);
    await suppression.set({ optedOut: true, updatedAt: Timestamp.fromMillis(Date.now() - 1000) });
    expect((await customerWhatsAppContact(f.principal)).consent).toBe(false);
    const input = { requestId: randomUUID(), phone: "+91 99999 99999", consent: true };
    await saveCustomerWhatsAppContact(f.principal, input); await saveCustomerWhatsAppContact(f.principal, input);
    expect((await customerWhatsAppContact(f.principal)).consent).toBe(true);
    expect((await suppression.get()).data()?.optedOut).toBe(true);
    await saveCustomerWhatsAppContact(f.principal, { ...input, requestId: randomUUID(), consent: false });
    expect((await customerWhatsAppContact(f.principal)).consent).toBe(false);
    await expect(saveCustomerWhatsAppContact({ ...f.principal, uid: "foreign" }, input)).rejects.toThrow();
  });
  it("stages durable future reminders atomically and skips bookings after their reminder time", async () => {
    const f = await fixture(), future = f.now + 3 * 86400000;
    await f.db.runTransaction(async tx => {
      stageAutomation(tx, { studioId: f.studioId, bookingId: "future", customerUid: f.uid, slotId: "slot", kind: "bookingReminders", startsAtMs: future, timezone: f.timezone });
      stageAutomation(tx, { studioId: f.studioId, bookingId: "late", customerUid: f.uid, slotId: "slot", kind: "bookingReminders", startsAtMs: f.starts, timezone: f.timezone });
    });
    expect((await f.db.collection(`${f.root}/whatsappAutomationJobs`).get()).size).toBe(2);
    const result = await processAutomationStudio(f.studioId);
    expect(result.failed).toBe(0);
  });
  it("seeds eligible upcoming bookings from before rollout without repeating jobs", async () => {
    const f = await fixture(), start = f.now + 24 * 3600000;
    await f.db.doc(`${f.root}/bookings/booking`).update({ slotStartsAt: Timestamp.fromMillis(start) });
    await f.db.doc(`${f.root}/slots/slot`).update({ startsAt: Timestamp.fromMillis(start) });
    await processAutomationStudio(f.studioId); await processAutomationStudio(f.studioId);
    const reminders = await f.db.collection(`${f.root}/whatsappAutomationJobs`).where("kind", "==", "bookingReminders").get();
    expect(reminders.size).toBe(1);
    expect(reminders.docs[0].data()).toMatchObject({ state: "pending", dueAtMs: reminderDueAt(start, f.timezone) });
  });
  it("leaves due jobs pending when the invocation has no time left", async () => {
    const f = await fixture();
    await processAutomationStudio(f.studioId, Date.now());
    expect(fetch).not.toHaveBeenCalled();
    expect((await f.job.get()).data()?.state).toBe("pending");
  });
  it("sends booking, reschedule and customer cancellation confirmations only for the matching completed source", async () => {
    for (const kind of ["bookingConfirmations", "rescheduleConfirmations", "customerCancellationConfirmations"]) {
      const f = await fixture();
      await f.job.update({ kind, mode: "event", sourceOperationId: "source", creditOutcome: "released" });
      await f.db.doc(`${f.root}/bookings/booking`).update({ operationId: "source", rescheduledFromBookingId: "original", cancellationOperationId: "source", creditOutcome: "released", ...(kind === "customerCancellationConfirmations" ? { status: "cancelled-free" } : {}) });
      await processAutomationStudio(f.studioId, Date.now() + 40000, "event");
      expect(fetch).toHaveBeenCalledTimes(1);
      const text = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string).template.components[0].parameters[1].text;
      expect(text).toContain(kind === "bookingConfirmations" ? "booking is confirmed" : kind === "rescheduleConfirmations" ? "rescheduled" : "reserved session was returned");
    }
  });
  it("requires a committed owned subscription operation for each membership confirmation", async () => {
    const kinds = { membershipActivations: "subscription.assign", membershipRenewals: "subscription.renew", membershipPauses: "subscription.pause", membershipResumptions: "subscription.resume" };
    for (const [kind, operation] of Object.entries(kinds)) {
      const f = await fixture(), end = f.now + 30 * 86400000;
      await f.db.doc(`${f.root}/members/${f.uid}`).update({ activeSubscriptionId: "sub" });
      await f.db.doc(`${f.root}/subscriptions/sub`).set({ customerUid: f.uid, status: kind === "membershipPauses" ? "paused" : "active", effectiveEndsAt: Timestamp.fromMillis(end), pauseOperationId: "source", resumeOperationId: "source" });
      const receipt = f.db.doc(`${f.root}/operationReceipts/${keyFor("source")}`);
      await receipt.set({ status: "issued", studioId: f.studioId, operationId: "source", kind: operation, context: { subscriptionId: "sub" } });
      await f.job.set({ schemaVersion: 1, studioId: f.studioId, customerUid: f.uid, subscriptionId: "sub", kind, sourceOperationId: "source", mode: "event", planName: "Monthly", endsAtMs: end, creditAllocation: 8, state: "pending", dueAtMs: 0, createdAtMs: f.now, expiresAtMs: end });
      await deliverAutomation(f.job); expect(fetch).not.toHaveBeenCalled();
      await receipt.update({ status: "committed" });
      await f.job.update({ state: "pending" });
      // Remove only the test's prior skip audit before simulating an eligible new job.
      await f.db.doc(`${f.root}/auditEvents/automation-job-skipped`).delete();
      await deliverAutomation(f.job); expect(fetch).toHaveBeenCalledTimes(1);
      await deliverAutomation(f.job); expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
  it("daily expiry checks send once on 15, 7 and 1 studio calendar days, excluding paused and other dates", async () => {
    for (const days of [15, 7, 1, 8]) {
      const f = await fixture(), end = addCalendarDays(new Date(f.now), days, f.timezone);
      await f.job.delete();
      await f.db.doc(`${f.root}/members/${f.uid}`).update({ activeSubscriptionId: "sub" });
      await f.db.doc(`${f.root}/subscriptions/sub`).set({ customerUid: f.uid, status: "active", effectiveEndsAt: Timestamp.fromDate(end), historicalTerms: { planName: "Monthly" } });
      const first = await processExpiryStudio(f.studioId);
      expect(first.queued).toBe(days === 8 ? 0 : 1);
      await processExpiryStudio(f.studioId);
      expect(fetch).toHaveBeenCalledTimes(days === 8 ? 0 : 1);
    }
    const f = await fixture(); await f.job.delete();
    await f.db.doc(`${f.root}/members/${f.uid}`).update({ activeSubscriptionId: "sub" });
    await f.db.doc(`${f.root}/subscriptions/sub`).set({ customerUid: f.uid, status: "paused", effectiveEndsAt: Timestamp.fromDate(addCalendarDays(new Date(), 7, f.timezone)) });
    expect((await processExpiryStudio(f.studioId)).queued).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects an expiry job after its subscription expiry changes or its customer opts out", async () => {
    const f = await fixture(), end = addCalendarDays(new Date(), 7, f.timezone);
    await f.db.doc(`${f.root}/members/${f.uid}`).update({ activeSubscriptionId: "sub" });
    await f.db.doc(`${f.root}/subscriptions/sub`).set({ customerUid: f.uid, status: "active", effectiveEndsAt: Timestamp.fromDate(end) });
    await f.job.set({ schemaVersion: 1, studioId: f.studioId, customerUid: f.uid, subscriptionId: "sub", kind: "expiryReminders", sourceOperationId: "expiry", mode: "daily", planName: "Monthly", endsAtMs: end.getTime() - 1000, days: 7, state: "pending", dueAtMs: 0, createdAtMs: f.now, expiresAtMs: f.now + 86400000 });
    await deliverAutomation(f.job); expect(fetch).not.toHaveBeenCalled();
    expect((await f.job.get()).data()?.code).toBe("source_changed");
  });
  it("pages beyond fifty members and concurrent daily checks still queue one reminder", async () => {
    const f = await fixture(); await f.job.delete();
    const batch = f.db.batch();
    for (let i = 0; i < 120; i++) batch.set(f.db.doc(`${f.root}/members/other-${String(i).padStart(3, "0")}`), { status: "active", roles: ["customer"] });
    batch.update(f.db.doc(`${f.root}/members/${f.uid}`), { activeSubscriptionId: "sub" });
    batch.set(f.db.doc(`${f.root}/subscriptions/sub`), { customerUid: f.uid, status: "active", effectiveEndsAt: Timestamp.fromDate(addCalendarDays(new Date(), 15, f.timezone)) });
    await batch.commit();
    const results = await Promise.all([processExpiryStudio(f.studioId), processExpiryStudio(f.studioId)]);
    expect(results.every(result => result.complete)).toBe(true);
    expect(results.some(result => result.scanned > 50)).toBe(true);
    expect((await f.db.collection(`${f.root}/whatsappAutomationJobs`).get()).size).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
