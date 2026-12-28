import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { parseLeadConnections } from "@/lib/meta-leads/config";
import { assertEnquiryAuthority, enquiryId, normalizeLead, parseLeadNotifications } from "@/lib/meta-leads/logic";

const memory = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), failCommit: false }));
vi.mock("@/lib/firebase/reads", () => ({ readQuery: (ref: { get(): unknown }) => ref.get(), readDocument: async (path: string) => ({ exists: memory.rows.has(path), data: () => memory.rows.get(path) }), withFirestoreQuota: (fn: () => unknown) => fn() }));
vi.mock("@/lib/firebase/admin", () => {
  type Ref = { path: string };
  const snapshot = (path: string) => ({ exists: memory.rows.has(path), data: () => memory.rows.get(path) });
  const ref = (path: string): object => ({ path, id: path.split("/").at(-1), collection: (name: string) => ({ doc: (id: string) => ref(`${path}/${name}/${id}`) }), get: async () => snapshot(path) });
  return { getAdminDb: () => ({ doc: ref, runTransaction: async (fn: (tx: object) => Promise<unknown>) => {
    const writes: (() => void)[] = [];
    const result = await fn({ get: async (r: Ref) => snapshot(r.path), create: (r: Ref, data: Record<string, unknown>) => writes.push(() => { if (memory.rows.has(r.path)) throw new Error("Duplicate document"); memory.rows.set(r.path, data); }) });
    if (memory.failCommit) throw new Error("Database unavailable");
    writes.forEach(write => write()); return result;
  } }) };
});
import { getEnquiry, importLead, connectionSummary } from "@/lib/meta-leads/service";
import { GET, POST } from "@/app/api/webhooks/meta-leads/route";
import type { Principal } from "@/lib/auth/server";

const connection = { studioId: "studio-a", pageId: "12345", pageName: "Test Page", formIds: ["67890"], pageAccessToken: "fake-page-token", appSecret: "fake-secret", verifyToken: "fake-verify-token-1234", graphVersion: "v23.0" };
const actor: Principal = { uid: "staff-a", studioId: "studio-a", roles: ["staff"], workspace: "/studio", email: null, superAdmin: false };
const notification = { pageId: "12345", formId: "67890", leadId: "11111", adId: null };
const lead = { id: "11111", form_id: "67890", created_time: "2026-11-03T10:00:00+0000", field_data: [{ name: "phone_number", values: ["+919876543210"] }, { name: "full_name", values: ["Test Customer"] }, { name: "email", values: ["test@example.test"] }] };
function event(pageId = connection.pageId, formId = connection.formIds[0]) { return { object: "page", entry: [{ id: pageId, changes: [{ field: "leadgen", value: { leadgen_id: notification.leadId, page_id: pageId, form_id: formId } }] }] }; }
function request(body = JSON.stringify(event()), secret = connection.appSecret) { return new Request("https://studio.test/api/webhooks/meta-leads", { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` }, body }); }
beforeEach(() => {
  memory.rows.clear(); memory.failCommit = false; memory.rows.set("studios/studio-a", { status: "active" });
  vi.stubEnv("META_LEAD_CONNECTIONS", JSON.stringify([connection]));
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json(lead)));
});
describe("Meta Page configuration and lead parsing", () => {
  it("rejects ambiguous Page ownership, unsafe identifiers and missing form allowlists", () => {
    expect(() => parseLeadConnections(JSON.stringify([connection, { ...connection, studioId: "studio-b" }]))).toThrow();
    expect(() => parseLeadConnections(JSON.stringify([{ ...connection, studioId: "../other" }]))).toThrow();
    expect(() => parseLeadConnections(JSON.stringify([{ ...connection, formIds: [] }]))).toThrow();
  });
  it("validates Page identity and deduplicates notification IDs", () => {
    const raw = event(); raw.entry.push(raw.entry[0]);
    expect(parseLeadNotifications(raw)).toEqual([notification]);
    raw.entry[0].changes[0].value.page_id = "999";
    expect(() => parseLeadNotifications(raw)).toThrow("Page mismatch");
  });
  it("maps by field names rather than positions, and verifies retrieved identity", () => {
    expect(normalizeLead(lead, notification)).toMatchObject({ name: "Test Customer", phone: "+919876543210", email: "test@example.test" });
    expect(() => normalizeLead({ ...lead, form_id: "999" }, notification)).toThrow("identity mismatch");
    expect(() => normalizeLead({ ...lead, id: "999" }, notification)).toThrow("identity mismatch");
  });
  it("does not fabricate missing contact details or establish WhatsApp consent", () => {
    expect(normalizeLead({ ...lead, field_data: [] }, notification)).toMatchObject({ name: "Name not supplied", phone: "", email: "" });
  });
  it("allows Owner/Staff only, and keeps server credentials out of summaries", () => {
    expect(assertEnquiryAuthority(actor)).toBe("studio-a");
    for (const roles of [["customer"], ["trainer"], []]) expect(() => assertEnquiryAuthority({ ...actor, roles })).toThrow();
    expect(() => assertEnquiryAuthority({ ...actor, workspace: "/access-denied" })).toThrow();
    expect(connectionSummary(actor)).toEqual([{ pageId: "12345", pageName: "Test Page", formCount: 1 }]);
    expect(connectionSummary({ ...actor, studioId: "studio-b" })).toEqual([]);
  });
});
describe("Meta lead capture", () => {
  it("stores the enquiry and one content-free audit atomically, and deduplicates retries", async () => {
    expect(await importLead(connection, notification)).toBe("created");
    const path = `studios/studio-a/enquiries/${enquiryId(connection.pageId, lead.id)}`;
    expect(memory.rows.get(path)).toMatchObject({ name: "Test Customer", status: "new", source: "meta_lead_form", whatsappConsent: "not_evaluated" });
    expect(await importLead(connection, notification)).toBe("duplicate");
    expect(fetch).toHaveBeenCalledTimes(1);
    const audits = [...memory.rows].filter(([path]) => path.includes("/auditEvents/"));
    expect(audits).toHaveLength(1); expect(JSON.stringify(audits)).not.toContain("Test Customer");
  });
  it("does not retrieve unconfigured Pages/forms or inactive studios", async () => {
    expect(await importLead(connection, { ...notification, pageId: "999" })).toBe("ignored");
    expect(await importLead(connection, { ...notification, formId: "999" })).toBe("ignored");
    memory.rows.set("studios/studio-a", { status: "deactivated" });
    expect(await importLead(connection, notification)).toBe("inactive"); expect(fetch).not.toHaveBeenCalled();
  });
  it("uses the configured Page bearer token and does not copy it into storage", async () => {
    await importLead(connection, notification);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(String(url)).not.toContain(connection.pageAccessToken);
    expect(options?.headers).toEqual({ Authorization: `Bearer ${connection.pageAccessToken}` });
    expect(JSON.stringify([...memory.rows.values()])).not.toContain(connection.pageAccessToken);
  });
  it("preserves retryability after retrieval or transaction failure", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("provider failure", { status: 500 }));
    await expect(importLead(connection, notification)).rejects.toThrow("retrieval failed");
    expect(memory.rows.size).toBe(1);
    memory.failCommit = true; await expect(importLead(connection, notification)).rejects.toThrow("Database unavailable");
    expect(memory.rows.size).toBe(1);
    memory.failCommit = false; expect(await importLead(connection, notification)).toBe("created");
  });
  it("denies cross-studio detail lookup and customer/trainer access", async () => {
    await importLead(connection, notification);
    const id = enquiryId(connection.pageId, lead.id);
    expect(await getEnquiry({ ...actor, studioId: "studio-b" }, id)).toBeNull();
    await expect(getEnquiry({ ...actor, roles: ["customer"] }, id)).rejects.toThrow("Access denied");
    expect(await getEnquiry(actor, "../other")).toBeNull();
  });
});
describe("Meta lead webhook HTTP boundary", () => {
  it("verifies challenges and rejects an invalid token", async () => {
    const response = await GET(new Request(`https://studio.test/api/webhooks/meta-leads?hub.mode=subscribe&hub.verify_token=${connection.verifyToken}&hub.challenge=challenge`));
    expect(response.status).toBe(200); expect(await response.text()).toBe("challenge");
    expect((await GET(new Request("https://studio.test/api/webhooks/meta-leads?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=c"))).status).toBe(403);
  });
  it("rejects invalid signatures and oversized payloads before retrieval", async () => {
    expect((await POST(request(undefined, "wrong-secret"))).status).toBe(401);
    expect((await POST(request("x".repeat(1024 * 1024 + 1)))).status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not route another app's signed events into a studio", async () => {
    const other = { ...connection, pageId: "999", studioId: "studio-b", appSecret: "other-secret" };
    vi.stubEnv("META_LEAD_CONNECTIONS", JSON.stringify([connection, other]));
    const response = await POST(request(JSON.stringify(event("999"))));
    expect(await response.json()).toMatchObject({ ignored: 1, created: 0 }); expect(fetch).not.toHaveBeenCalled();
  });
  it("acknowledges durable capture, reports duplicates, and returns 503 on retrieval failure", async () => {
    expect(await (await POST(request())).json()).toMatchObject({ created: 1 });
    expect(await (await POST(request())).json()).toMatchObject({ duplicate: 1 });
    memory.rows.clear(); memory.rows.set("studios/studio-a", { status: "active" });
    vi.mocked(fetch).mockRejectedValueOnce(new Error("Network timeout"));
    expect((await POST(request())).status).toBe(503);
  });
  it("returns 503 when configuration is missing and 400 for malformed signed events", async () => {
    expect((await POST(request("{}"))).status).toBe(400);
    vi.stubEnv("META_LEAD_CONNECTIONS", "[]");
    expect((await POST(request())).status).toBe(503);
  });
});
