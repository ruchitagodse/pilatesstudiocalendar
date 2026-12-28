import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import ExcelJS from "exceljs";
import type { Principal } from "@/lib/auth/server";
import { campaignSchema, claimExpired, csvCell, festivalSchedule, nextYearDraft, normalizeFestivalPhone, selectAudience } from "@/lib/festivals/logic";
import { checkWorkbookZip, parseRecipients, recipientTemplate } from "@/lib/festivals/excel";
import { keyFor } from "@/lib/whatsapp/logic";

const memory = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), tail: Promise.resolve(), failCommit: false, invalidateClaim: null as "token" | "expiry" | null }));
vi.mock("@/lib/firebase/reads", () => ({ readQuery: (q: { get: () => unknown }) => q.get(), withFirestoreQuota: (fn: () => unknown) => fn() }));
vi.mock("@/lib/firebase/admin", async () => {
  const { FieldValue } = await import("firebase-admin/firestore");
  type Data = Record<string, unknown>;
  const valueOf = (v: unknown): number | string => v && typeof v === "object" && "toMillis" in v ? (v as { toMillis: () => number }).toMillis() : v as number | string;
  class Reference {
    constructor(public path: string) {}
    get id() { return this.path.split("/").at(-1)!; }
    collection(name: string) { return new Query(`${this.path}/${name}`); }
    async get() {
      const data = memory.rows.get(this.path);
      if (memory.invalidateClaim && this.path.includes("/jobs/") && data?.state === "sending") {
        if (memory.invalidateClaim === "token") data.token = "replacement-token";
        else { data.leaseUntil = Timestamp.fromMillis(Date.now()-1); data.nextAttemptAt = data.leaseUntil; }
        memory.invalidateClaim = null;
      }
      return { exists: !!data, id: this.id, ref: this, data: () => data };
    }
  }
  class Query {
    constructor(public path: string, private filters: [string, string, unknown][] = [], private order = "__name__", private count = Infinity, private after?: string) {}
    doc(id: string) { return new Reference(`${this.path}/${id}`); }
    where(key: string, op: string, value: unknown) { return new Query(this.path, [...this.filters, [key, op, value]], this.order, this.count, this.after); }
    orderBy(key: unknown) { return new Query(this.path, this.filters, typeof key === "string" ? key : "__name__", this.count, this.after); }
    limit(count: number) { return new Query(this.path, this.filters, this.order, count, this.after); }
    startAfter(id: string) { return new Query(this.path, this.filters, this.order, this.count, id); }
    async get() {
      const matches = [...memory.rows].filter(([path, data]) => path.startsWith(`${this.path}/`) && path.slice(this.path.length + 1).split("/").length === 1 && (!this.after || path.split("/").at(-1)! > this.after) && this.filters.every(([key, op, wanted]) => {
        const value = data[key];
        if (op === "==") return value === wanted;
        if (op === "in") return (wanted as unknown[]).includes(value);
        if (op === "array-contains") return (value as unknown[] || []).includes(wanted);
        if (op === "<=") return value !== undefined && valueOf(value) <= valueOf(wanted);
        return false;
      }));
      matches.sort(([a, ad], [b, bd]) => { const av = this.order === "__name__" ? a : valueOf(ad[this.order]), bv = this.order === "__name__" ? b : valueOf(bd[this.order]); return av < bv ? -1 : av > bv ? 1 : 0; });
      const docs = await Promise.all(matches.slice(0, this.count).map(([path]) => new Reference(path).get()));
      return { docs, size: docs.length };
    }
  }
  const write = (ref: Reference, data: Data, merge: boolean) => {
    const result = merge ? { ...memory.rows.get(ref.path) } : {};
    for (const [key, value] of Object.entries(data)) {
      if (value instanceof FieldValue && value.isEqual(FieldValue.delete())) delete result[key]; else result[key] = value;
    }
    memory.rows.set(ref.path, result);
  };
  return { getAdminAuth: () => ({ getUser: async () => ({ disabled: false }) }), getAdminDb: () => ({ doc: (path: string) => new Reference(path), getAll: (...refs: Reference[]) => Promise.all(refs.map(ref => ref.get())),
    runTransaction: async (fn: (tx: object) => Promise<unknown>) => {
      const preceding = memory.tail; let release!: () => void;
      memory.tail = new Promise(resolve => { release = resolve; }); await preceding;
      try {
        const writes: (() => void)[] = [];
        const result = await fn({ get: (ref: Reference | Query) => ref.get(),
          create: (ref: Reference, data: Data) => writes.push(() => { if (memory.rows.has(ref.path)) throw new Error("Duplicate write"); write(ref, data, false); }),
          set: (ref: Reference, data: Data, options?: { merge: boolean }) => writes.push(() => write(ref, data, !!options?.merge)),
          update: (ref: Reference, data: Data) => writes.push(() => { if (!memory.rows.has(ref.path)) throw new Error("Missing document"); write(ref, data, true); }),
        });
        if (memory.failCommit) throw new Error("Storage unavailable");
        writes.forEach(fn => fn()); return result;
      } finally { release(); }
    },
  }) };
});
import { campaignAction as realCampaignAction, campaignAudience, commitImport, createRun as realCreateRun, exportRun, previewImport, runAction as realRunAction, runDetail, saveCampaign as realSaveCampaign, saveRecipient as realSaveRecipient } from "@/lib/festivals/service";
import { processFestivalStudio, sendFestivalTemplate } from "@/lib/festivals/worker";

import { seedMemoryReceipt } from "./memory-operation-receipt";
async function campaignAction(actor: Principal, raw: Parameters<typeof realCampaignAction>[1]) {
  const value = raw as Record<string, unknown>;
  await seedMemoryReceipt(memory.rows, actor, "festival.mutate", { ...value, operationKind: `festival.campaign_${value.action}` });
  return realCampaignAction(actor, raw);
}
async function createRun(actor: Principal, raw: Parameters<typeof realCreateRun>[1]) {
  const value = raw as Record<string, unknown>;
  await seedMemoryReceipt(memory.rows, actor, "festival.mutate", { ...value, operationKind: "festival.send_requested" });
  return realCreateRun(actor, raw);
}
async function runAction(actor: Principal, raw: Parameters<typeof realRunAction>[1]) {
  const value = raw as Record<string, unknown>;
  await seedMemoryReceipt(memory.rows, actor, "festival.mutate", { ...value, operationKind: `festival.send_${value.action}` });
  return realRunAction(actor, raw);
}
async function saveCampaign(actor: Principal, raw: Parameters<typeof realSaveCampaign>[1]) {
  const value = raw as Record<string, unknown>;
  await seedMemoryReceipt(memory.rows, actor, "festival.mutate", { ...value, operationKind: "festival.campaign_saved" });
  return realSaveCampaign(actor, raw);
}
async function saveRecipient(actor: Principal, raw: Parameters<typeof realSaveRecipient>[1]) {
  const value = raw as Record<string, unknown>;
  await seedMemoryReceipt(memory.rows, actor, "festival.mutate", { ...value, operationKind: "festival.recipient_saved" });
  return realSaveRecipient(actor, raw);
}

const root = "studios/studio-a";
const actor: Principal = { uid: "staff-a", email: null, studioId: "studio-a", roles: ["staff"], workspace: "/studio", superAdmin: false };
const account = { studioId: "studio-a", phoneNumberId: "12345", displayNumber: "+919876543210", accessToken: "fake", appSecret: "fake", verifyToken: "fake-token-123456789", graphVersion: "v23.0", templates: [{ name: "festival", language: "en", parameters: 2, header: "image" as const }] };
const phone = "919876543210", contactId = keyFor(phone);
const sendSnapshot = { message: "Happy festival", imageUrl: "https://example.com/creative.png", templateName: "festival", templateLanguage: "en", phoneNumberId: "12345" };
beforeEach(() => {
  memory.rows.clear(); memory.tail = Promise.resolve(); memory.failCommit = false; memory.invalidateClaim = null;
  vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", JSON.stringify([account])); vi.stubEnv("CRON_SECRET", "test-secret-".repeat(4));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "wamid.festival" }] })));
  memory.rows.set(root, { status: "active", timezone: "Asia/Kolkata" });
  memory.rows.set(`${root}/members/staff-a`, { status: "active", roles: ["staff"] });
  memory.rows.set(`${root}/festivalLists/list-a`, { name: "Diwali" });
  memory.rows.set(`${root}/festivalCreatives/image-a`, { imageUrl: sendSnapshot.imageUrl });
  memory.rows.set(`${root}/festivalRecipients/${contactId}`, { name: "Ruchita", phone, listIds: ["list-a"], active: true, optedOut: false });
  memory.rows.set(`${root}/festivalCampaigns/campaign-a`, { name: "Diwali", year: 2027, date: "2027-11-01", message: "Happy Diwali", creativeId: "image-a", imageUrl: sendSnapshot.imageUrl, templateName: "festival", listIds: ["list-a"], revision: 1, status: "approved", locked: false });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
async function queue(mode: "now" | "test" | "schedule" = "now", requestId = randomUUID()) {
  const audience = await campaignAudience(actor, "campaign-a");
  const input = { requestId, campaignId: "campaign-a", mode, audienceFingerprint: audience.fingerprint, phone, consent: true };
  await createRun(actor, input); return { id: requestId, input };
}
async function book(rows: unknown[][]) { const workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet("Recipients"); sheet.addRows(rows); return Buffer.from(await workbook.xlsx.writeBuffer()); }

describe("Festival input and Excel import", () => {
  it("normalizes Indian and international phones and rejects formulas or scientific notation", () => {
    expect(normalizeFestivalPhone("+91 98765 43210")).toBe(phone);
    expect(normalizeFestivalPhone("9876543210")).toBe(phone);
    expect(normalizeFestivalPhone("00442079460000")).toBe("442079460000");
    for (const value of ["123", "1e10", "=12345678", "000"]) expect(normalizeFestivalPhone(value)).toBe("");
  });
  it("deduplicates overlap and excludes inactive/opted-out contacts", () => {
    const contact = { id: "one", name: "One", phone, listIds: ["a", "b"], active: true, optedOut: false };
    expect(selectAudience([contact, { ...contact, id: "two" }, { ...contact, phone: "919876543211", optedOut: true }, { ...contact, phone: "919876543212", active: false }], ["a", "b"])).toHaveLength(1);
  });
  it("uses studio time, rejects impossible dates and clears next-year dates", () => {
    expect(festivalSchedule("2027-11-01", "Asia/Kolkata").toISOString()).toBe("2027-11-01T00:30:00.000Z");
    expect(() => festivalSchedule("2027-02-30", "Asia/Kolkata")).toThrow();
    expect(nextYearDraft("2026-11-01", 2026)).toEqual({ year: 2027, date: "" });
  });
  it("creates a valid template without importing fake recipients", async () => {
    const template = await recipientTemplate(); expect(() => checkWorkbookZip(template)).not.toThrow();
    await expect(parseRecipients(template)).rejects.toThrow("no recipients");
  });
  it("flags missing names, duplicate phones and formulas per row", async () => {
    const rows = await parseRecipients(await book([["Name", "WhatsApp Number"], ["Ruchita", "+919876543210"], ["Duplicate", "9876543210"], ["", phone], ["Formula", { formula: "1+1", result: 2 }]]));
    expect(rows[0].error).toBe(""); expect(rows[1].error).toMatch(/Duplicate/); expect(rows[2].error).toMatch(/Name/); expect(rows[3].error).toMatch(/formulas/);
  });
  it("rejects corrupt archives, oversized expansion and missing headers", async () => {
    expect(() => checkWorkbookZip(Buffer.from("invalid"))).toThrow();
    const bytes = await book([["Name", "WhatsApp Number"], ["Name", phone]]);
    const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); bytes.writeUInt32LE(30 * 1024 * 1024, central + 24);
    expect(() => checkWorkbookZip(bytes)).toThrow(/expanded/);
    await expect(parseRecipients(await book([["Wrong", "Headers"], ["Name", phone]]))).rejects.toThrow(/first row/);
  });
  it("imports idempotently while preserving saved names and opt-outs", async () => {
    memory.rows.set(`${root}/festivalRecipients/${contactId}`, { name: "Saved", phone, listIds: [], active: false, optedOut: true });
    const bytes = await book([["Name", "WhatsApp Number"], ["Uploaded", phone], ["New person", "919876543211"]]);
    const preview = await previewImport(actor, new File([new Uint8Array(bytes)], "recipients.xlsx"), "list-a", false);
    expect(preview.existing).toBe(1);
    await commitImport(actor, preview.id); await commitImport(actor, preview.id);
    expect(memory.rows.get(`${root}/festivalRecipients/${contactId}`)).toMatchObject({ name: "Saved", active: false, optedOut: true, listIds: ["list-a"] });
    expect([...memory.rows.keys()].filter(path => path.includes("/festivalRecipients/"))).toHaveLength(2);
  });
  it("requires renewed consent to clear an opt-out", async () => {
    memory.rows.set(`${root}/festivalRecipients/${contactId}`, { name: "Saved", phone, listIds: [], active: true, optedOut: true });
    await expect(saveRecipient(actor, { requestId: randomUUID(), name: "Saved", phone, listIds: [], active: true, optedOut: false })).rejects.toThrow(/renewed/);
  });
  it("neutralizes spreadsheet formula injection in CSV", () => { expect(csvCell("=HYPERLINK(1)")).toBe('"\'=HYPERLINK(1)"'); });
  it("does not accept browser-provided operational campaign statuses", () => {
    const input = campaignSchema.parse({ requestId: randomUUID(), name: "Festival", year: 2027, date: "", message: "", creativeId: "", templateName: "", listIds: [], status: "sent", studioId: "foreign" });
    expect(input).not.toHaveProperty("status"); expect(input).not.toHaveProperty("studioId");
  });
});

describe("Festival tenant and sending integrity", () => {
  it("rejects unauthorized roles and revoked memberships", async () => {
    await expect(createRun({ ...actor, roles: ["customer"] }, { requestId: randomUUID(), campaignId: "campaign-a", mode: "test", phone, consent: true })).rejects.toThrow(/Access denied/);
    memory.rows.set(`${root}/members/staff-a`, { status: "inactive", roles: ["staff"] });
    await expect(queue()).rejects.toThrow(/Access denied/); expect(fetch).not.toHaveBeenCalled();
  });
  it("does not resolve another studio's campaign or run", async () => {
    memory.rows.set("studios/studio-b/festivalCampaigns/foreign", { name: "Foreign" });
    await expect(campaignAudience(actor, "foreign")).rejects.toThrow(/not found/);
    await expect(runDetail(actor, "foreign")).rejects.toThrow(/not found/);
  });
  it("rejects direct sends without approval and changed audiences", async () => {
    const audience = await campaignAudience(actor, "campaign-a");
    memory.rows.get(`${root}/festivalRecipients/${contactId}`)!.name = "Changed";
    await expect(createRun(actor, { requestId: randomUUID(), campaignId: "campaign-a", mode: "now", consent: true, audienceFingerprint: audience.fingerprint })).rejects.toThrow(/changed/);
    memory.rows.get(`${root}/festivalCampaigns/campaign-a`)!.status = "draft";
    await expect(queue()).rejects.toThrow(/Approve/);
  });
  it("queues once under concurrent identical submissions and locks history", async () => {
    const audience = await campaignAudience(actor, "campaign-a"), requestId = randomUUID();
    const intent = { requestId, campaignId: "campaign-a", mode: "now", consent: true, audienceFingerprint: audience.fingerprint };
    await Promise.all([createRun(actor, intent), createRun(actor, intent)]);
    expect([...memory.rows.keys()].filter(path => path.startsWith(`${root}/festivalRuns/`))).toHaveLength(1);
    await expect(saveCampaign(actor, { id: "campaign-a", requestId: randomUUID(), name: "Changed", year: 2027, date: "", message: "Changed", creativeId: "image-a", templateName: "festival", listIds: ["list-a"] })).rejects.toThrow(/unlocked/);
    expect(memory.rows.get(`${root}/festivalRuns/${requestId}`)?.snapshot).toMatchObject({ message: "Happy Diwali" });
  });
  it("returns the existing send after audience changes on an identical retry", async () => {
    const { id, input } = await queue(); memory.rows.get(`${root}/festivalRecipients/${contactId}`)!.optedOut = true;
    expect(await createRun(actor, input)).toBe(id);
  });
  it("sends only once across overlapping worker ticks and overlays delivery evidence", async () => {
    const { id } = await queue(); await Promise.all([processFestivalStudio("studio-a"), processFestivalStudio("studio-a")]);
    expect(fetch).toHaveBeenCalledTimes(1);
    memory.rows.set(`${root}/whatsappDelivery/${keyFor("wamid.festival")}`, { status: "delivered" });
    expect((await runDetail(actor, id)).rows[0]).toMatchObject({ state: "accepted", delivery: "delivered" });
    expect(await exportRun(actor, id)).toContain("delivered");
  });
  it("does not dispatch after its job token was replaced before the send check", async () => {
    const { id } = await queue(); memory.invalidateClaim = "token";
    await processFestivalStudio("studio-a");
    expect(fetch).not.toHaveBeenCalled();
    expect(memory.rows.get(`${root}/festivalRuns/${id}/jobs/00000`)).toMatchObject({ token: "replacement-token", state: "sending" });
    expect(memory.rows.get(`${root}/festivalRuns/${id}`)?.accepted).toBe(0);
  });
  it("does not dispatch a job whose lease expired before the send check", async () => {
    const { id } = await queue(); memory.invalidateClaim = "expiry";
    await processFestivalStudio("studio-a");
    expect(fetch).not.toHaveBeenCalled();
    expect(memory.rows.get(`${root}/festivalRuns/${id}/jobs/00000`)).toMatchObject({ state: "unknown", retryable: false });
  });
  it("does not settle a replaced job token when a provider response arrives late", async () => {
    const { id } = await queue();
    vi.mocked(fetch).mockImplementation(async () => {
      memory.rows.get(`${root}/festivalRuns/${id}/jobs/00000`)!.token = "replacement-token";
      return Response.json({ messages: [{ id: "wamid.late" }] });
    });
    await processFestivalStudio("studio-a");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(memory.rows.get(`${root}/festivalRuns/${id}/jobs/00000`)).toMatchObject({ state: "sending", token: "replacement-token" });
    expect(memory.rows.get(`${root}/festivalRuns/${id}`)?.accepted).toBe(0);
  });
  it("does not dispatch a scheduled campaign early", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2027-10-31T00:00:00Z")); await queue("schedule");
    await processFestivalStudio("studio-a"); expect(fetch).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2027-11-01T00:30:00Z")); await processFestivalStudio("studio-a"); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("checks opt-out and actor revocation again before processing", async () => {
    const { id } = await queue(); memory.rows.get(`${root}/festivalRecipients/${contactId}`)!.optedOut = true;
    await processFestivalStudio("studio-a"); expect(fetch).not.toHaveBeenCalled(); expect(memory.rows.get(`${root}/festivalRuns/${id}`)?.skipped).toBe(1);
  });
  it("cancels remaining sends and reports undispatched recipients", async () => {
    const { id } = await queue(); await runAction(actor, { id, requestId: randomUUID(), action: "cancel" });
    await processFestivalStudio("studio-a"); expect(fetch).not.toHaveBeenCalled(); expect(await exportRun(actor, id)).toContain("skipped");
  });
  it("marks interrupted claims uncertain and never resends them", async () => {
    const { id } = await queue(); const run = memory.rows.get(`${root}/festivalRuns/${id}`)!; run.cursor = 1; run.state = "running";
    memory.rows.set(`${root}/festivalRuns/${id}/jobs/00000`, { state: "sending", token: "stale", target: { id: contactId, name: "Ruchita", phone }, leaseUntil: Timestamp.fromMillis(Date.now() - 1000), nextAttemptAt: Timestamp.fromMillis(Date.now() - 1000) });
    await processFestivalStudio("studio-a"); expect(fetch).not.toHaveBeenCalled(); expect(run.unknown || memory.rows.get(`${root}/festivalRuns/${id}`)?.unknown).toBe(1);
    expect(claimExpired({ state: "sending", leaseUntil: 1 }, 2)).toBe(true);
  });
  it("records a definitive acceptance that arrives during cancellation", async () => {
    const { id } = await queue();
    vi.mocked(fetch).mockImplementation(async () => {
      await runAction(actor, { id, requestId: randomUUID(), action: "cancel" });
      return Response.json({ messages: [{ id: "wamid.cancelled-in-flight" }] });
    });
    await processFestivalStudio("studio-a");
    expect(memory.rows.get(`${root}/festivalRuns/${id}`)).toMatchObject({ state: "cancelled", accepted: 1, unknown: 0 });
    expect(memory.rows.get(`${root}/festivalRuns/${id}/jobs/00000`)).toMatchObject({ state: "accepted", providerMessageId: "wamid.cancelled-in-flight" });
  });
  it("does not retry ambiguous provider outcomes", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("connection lost")); const { id } = await queue();
    await processFestivalStudio("studio-a"); await processFestivalStudio("studio-a"); expect(fetch).toHaveBeenCalledTimes(1);
    expect(memory.rows.get(`${root}/festivalRuns/${id}`)?.unknown).toBe(1);
    await expect(runAction(actor, { id, requestId: randomUUID(), action: "retry" })).rejects.toThrow(/No safe/);
  });
  it("backs off explicit rate limits and retries only known failures", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-04T00:00:00Z"));
    vi.mocked(fetch).mockImplementation(async () => Response.json({ error: { code: 4 } }, { status: 429 }));
    const { id } = await queue(); await processFestivalStudio("studio-a"); expect(fetch).toHaveBeenCalledTimes(1);
    expect(memory.rows.get(`${root}/festivalRuns/${id}/jobs/00000`)?.state).toBe("retry");
    vi.setSystemTime(new Date("2026-11-04T00:03:00Z")); vi.mocked(fetch).mockImplementation(async () => Response.json({ messages: [{ id: "wamid.retry" }] }));
    await processFestivalStudio("studio-a"); expect(fetch).toHaveBeenCalledTimes(2); expect(memory.rows.get(`${root}/festivalRuns/${id}`)?.accepted).toBe(1);
  });
  it("uses the same image template language and shape for all sends", async () => {
    await sendFestivalTemplate(account, { id: contactId, name: "Ruchita", phone }, { ...sendSnapshot, templateLanguage: "hi" });
    const body = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    expect(body.template.language.code).toBe("hi"); expect(body.template.components[0].parameters[0].image.link).toBe(sendSnapshot.imageUrl);
  });
  it("clones campaigns without copying their scheduled date", async () => {
    const id = await campaignAction(actor, { id: "campaign-a", requestId: randomUUID(), action: "clone" });
    expect(memory.rows.get(`${root}/festivalCampaigns/${id}`)).toMatchObject({ year: 2028, date: "", status: "draft", locked: false });
  });
});
