/** Opt-in live verification: testing Firebase only, real SMTP, never production. */
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";
import { deleteApp, getApps } from "firebase-admin/app";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { getAdminAuth, getAdminDb } from "../lib/firebase/admin";
import { issueOperation } from "../lib/operation-receipts";
import { createTeamInvitation, reissueTeamInvitation, acceptTeamInvitation } from "../lib/team";
import { emailTeamInvitation } from "../lib/invitation-email";

const enabled = process.env.STUDIOFLOW_INVITATION_LIVE_TEST === "testing-only";
const project = "bookingsystem-27cdc";
const roles = ["customer", "staff", "trainer"] as const;
const verifyRun = process.env.STUDIOFLOW_INVITATION_VERIFY_RUN;
const run = verifyRun ?? randomUUID().slice(0, 8);
const studioId = `invitation-verification-${run}`;
const evidence: { role: string; checks: string[] }[] = [];
const privateValues = new Set<string>();
let origin: string;
let recipient: string;
let owner: Principal;

function check(condition: unknown, label: string): asserts condition {
  // Never dump HTTP bodies, credentials, session cookies or acceptance tokens.
  if (!condition) throw new Error(`Invitation testing check failed: ${label}`);
}
function decode(value: string) {
  return value.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
async function request(url: string, init?: RequestInit) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(30_000), redirect: "manual" });
}
async function redirectsTo(response: Response, path: string) {
  const location = response.headers.get("location");
  if (location) return new URL(location, origin).pathname === path;
  const body = await response.text();
  // App Router can stream the redirect after sending an HTTP 200 shell.
  const meta = [...body.matchAll(/<meta\b[^>]*>/g)].map((match) => match[0]).find((tag) => /http-equiv="refresh"/i.test(tag));
  const target = meta?.match(/content="[^";]*;\s*url=([^"]*)"/i)?.[1];
  if (target) return new URL(decode(target), origin).pathname === path;
  return body.includes(`NEXT_REDIRECT;replace;${path};`) || body.includes(`NEXT_REDIRECT;push;${path};`);
}
async function signIn(email: string, password: string, signup: boolean) {
  const endpoint = signup ? "signUp" : "signInWithPassword";
  const response = await request(`https://identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=${process.env.NEXT_PUBLIC_FIREBASE_API_KEY}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const result = await response.json();
  check(response.ok && result.idToken && result.localId, `Firebase ${endpoint} succeeded`);
  privateValues.add(result.idToken);
  const session = await request(`${origin}/api/auth/session`, {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ idToken: result.idToken }),
  });
  const cookie = session.headers.getSetCookie().find((value) => value.startsWith("studioflow_session="))?.split(";")[0];
  check(session.ok && cookie, "application issued authenticated session");
  privateValues.add(cookie);
  return { uid: result.localId as string, cookie };
}
function acceptanceForm(html: string) {
  const form = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)].map((match) => match[0]).find((value) => /name="invitationId"/.test(value) && /name="token"/.test(value));
  check(form, "authenticated acceptance form is rendered");
  const data = new FormData();
  for (const match of form.matchAll(/<input\b[^>]*>/g)) {
    const attrs = Object.fromEntries([...match[0].matchAll(/([\w$:-]+)="([^"]*)"/g)].map((attribute) => [attribute[1], decode(attribute[2])]));
    if (attrs.type === "hidden" && attrs.name) data.append(attrs.name, attrs.value ?? "");
  }
  check([...data.keys()].some((name) => name.startsWith("$ACTION_")), "server action identity is present");
  return data;
}

describe.skipIf(!enabled)("live invitation testing environment (real SMTP, opt-in)", () => {
  beforeAll(async () => {
    check(!process.env.FIRESTORE_EMULATOR_HOST && !process.env.FIREBASE_AUTH_EMULATOR_HOST && !getApps().length, "isolated testing process");
    Object.assign(process.env, { NODE_ENV: "development" });
    loadEnvConfig(process.cwd(), true, { info() {}, error() {} }, true);
    check(process.env.FIREBASE_PROJECT_ID === project && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === project, "both Firebase projects are testing");
    check(process.env.FIREBASE_CLIENT_EMAIL?.endsWith(`@${project}.iam.gserviceaccount.com`), "credential belongs to testing project");
    const url = new URL(process.env.APP_URL ?? "");
    check(url.origin === "https://studioflow-615s.vercel.app", "application origin is the verified testing app");
    origin = url.origin;
    recipient = process.env.INVITATION_TEST_RECIPIENT ?? "";
    check(/^[^+\s@]+@gmail\.com$/.test(recipient), "explicit controlled Gmail inbox is provided");
    for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"]) check(process.env[key], `${key} is configured`);
    const page = await request(origin);
    const html = await page.text();
    check(page.status === 200 && /Studio Calendar by PROSPERA/.test(html), "application responds with expected brand");
    const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((match) => match[1]);
    const sources = await Promise.all(scripts.map(async (path) => {
      const scriptUrl = new URL(path, origin); check(scriptUrl.origin === origin, "same-origin application script");
      return (await request(scriptUrl.toString())).text();
    }));
    check(sources.some((source) => source.includes(project)) && !sources.some((source) => source.includes("studiocalendar-91fb0")), "hosted Firebase configuration is testing");
    const db = getAdminDb(); check(getApps()[0]?.options.credential?.constructor.name === "ServiceAccountCredential", "Admin uses the checked service-account credential");
    const uid = `invitation-test-owner-${run}`;
    check(/^[a-f0-9]{8}$/.test(run), "test run identifier is valid");
    owner = { uid, studioId, roles: ["owner"], workspace: "/studio", email: `${uid}@example.test`, superAdmin: false };
    if (verifyRun) {
      const fixture = (await db.doc(`studios/${studioId}`).get()).data();
      check(fixture?.testRun === run && fixture.status === "active", "existing isolated test fixture belongs to this run");
      return;
    }
    // New isolated fixture only; existing studios, owners and accounts are untouched.
    await getAdminAuth().createUser({ uid, email: `${uid}@example.test`, displayName: "Invitation verification Owner" });
    const batch = db.batch();
    batch.create(db.doc(`studios/${studioId}`), { name: `StudioFlow Invitation Test ${run}`, status: "active", timezone: "Asia/Kolkata", testRun: run });
    batch.create(db.doc(`studios/${studioId}/members/${uid}`), { uid, email: `${uid}@example.test`, roles: ["owner"], status: "active", displayName: "Invitation verification Owner" });
    batch.create(db.doc(`userMemberships/${uid}`), { studioId, roles: ["owner"], status: "active" });
    batch.create(db.doc(`studios/${studioId}/usage/current`), { schemaVersion: 1, revision: 1, membershipState: "ready", activeCustomers: 0, activeTrainers: 0 });
    await batch.commit();
  }, 120_000);

  afterAll(async () => {
    mkdirSync("node_modules/.cache", { recursive: true });
    const result = { project, origin, studioId, run, mode: verifyRun ? "inspect-existing-run" : "create-send-accept", results: evidence, productionDataModified: false, deploymentPerformed: false, inboxReceiptConfirmed: false };
    const json = JSON.stringify(result, null, 2);
    for (const value of privateValues) check(!json.includes(value), "evidence excludes secrets");
    writeFileSync(`node_modules/.cache/invitation-verification-${run}.json`, json);
    console.log(JSON.stringify(result));
    await Promise.all(getApps().map((app) => deleteApp(app)));
  });

  it.each(roles)(verifyRun ? "verifies persisted email delivery, acceptance and password sign-in for %s" : "creates, emails, resends and accepts %s through the testing application", async (role) => {
    const result = { role, checks: [] as string[] }; evidence.push(result);
    const db = getAdminDb(), email = recipient.replace("@", `+sf-${role}-${run}@`);
    if (verifyRun) {
      // Finish inspecting this task's accounts without generating more emails.
      const prior = JSON.parse(readFileSync(`node_modules/.cache/invitation-verification-${run}.json`, "utf8"));
      check(prior.project === project && prior.studioId === studioId, "earlier evidence belongs to the same testing fixture");
      const previous = prior.results.find((row: { role: string }) => row.role === role);
      check(previous?.checks.includes("resend SMTP submission accepted"), "earlier SMTP and resend checks completed");
      result.checks.push(...previous.checks);
      const invitations = await db.collection(`studios/${studioId}/invitations`).where("email", "==", email).get();
      check(invitations.size === 1, "one invitation for this test account");
      const invitation = invitations.docs[0], record = invitation.data();
      const user = await getAdminAuth().getUserByEmail(email);
      check(record.createdBy === owner.uid && record.acceptedBy === user.uid && record.status === "accepted", "application acceptance persisted for this exact test identity");
      const member = (await db.doc(`studios/${studioId}/members/${user.uid}`).get()).data();
      const index = (await db.doc(`userMemberships/${user.uid}`).get()).data();
      check(member?.status === "active" && member.roles?.length === 1 && member.roles[0] === role && member.email === email, "correct active role after application acceptance");
      check(index?.studioId === studioId && index.status === "active" && index.roles?.length === 1 && index.roles[0] === role, "matching trusted membership index");
      const delivery = await db.collection(`studios/${studioId}/auditEvents`).where("targetId", "==", invitation.id).get();
      check(delivery.docs.filter((row) => row.data().action === "membership.invitation_email" && row.data().result === "submitted").length === 2, "both email submissions audited");
      result.checks.push("actual application acceptance persisted", "correct active role and membership index", "one invitation and two audited SMTP submissions");
      // Only the fresh accounts created by this run may receive new test passwords.
      const password = randomBytes(24).toString("base64url"); privateValues.add(password);
      await getAdminAuth().updateUser(user.uid, { password });
      const signedIn = await signIn(email, password, false);
      const entry = await request(`${origin}/entry`, { headers: { Cookie: signedIn.cookie } });
      const expected = role === "staff" ? "/studio" : `/${role}`;
      check(await redirectsTo(entry, expected), "password sign-in routes to assigned workspace");
      result.checks.push("normal password sign-in routes to assigned workspace");
      console.log(JSON.stringify({ role, passed: result.checks }));
      return;
    }
    const input = { email, displayName: `Invitation Test ${role}`, roles: [role] };
    const operationId = await issueOperation(owner, "invitation.create", input);
    const invitation = await createTeamInvitation(owner, { ...input, operationId });
    check(invitation.secret, "fresh invitation returned a secret"); privateValues.add(invitation.secret);
    const ref = db.doc(`studios/${studioId}/invitations/${invitation.invitationId}`);
    check(await emailTeamInvitation(owner, invitation.invitationId, invitation.secret), "initial SMTP submission");
    check((await ref.get()).data()?.emailDelivery.status === "submitted", "initial submission is persisted");
    result.checks.push("initial SMTP submission accepted");
    const original = new URL(`/invite/${invitation.invitationId}?token=${encodeURIComponent(invitation.secret)}`, origin).toString();
    const firstPage = await request(original);
    check(firstPage.ok && (await firstPage.text()).includes("STUDIO INVITATION"), "emailed link opens account setup");
    result.checks.push("original emailed link opens invitation setup");

    const reissueInput = { invitationId: invitation.invitationId };
    const replacement = await reissueTeamInvitation(owner, { ...reissueInput, operationId: await issueOperation(owner, "invitation.reissue", reissueInput) });
    check(replacement.secret, "resend returned a replacement secret"); privateValues.add(replacement.secret);
    check(await emailTeamInvitation(owner, replacement.invitationId, replacement.secret), "replacement SMTP submission");
    result.checks.push("resend SMTP submission accepted");
    const stale = await request(original);
    check((await stale.text()).includes("INVITATION UNAVAILABLE"), "original link is invalid after resend");
    result.checks.push("original link invalidated by resend");
    await expect(acceptTeamInvitation({ uid: owner.uid, email: owner.email! }, invitation.invitationId, replacement.secret)).rejects.toThrow("INVITATION_RECIPIENT_MISMATCH");
    result.checks.push("wrong-email acceptance rejected");

    const password = randomBytes(24).toString("base64url"); privateValues.add(password);
    const account = await signIn(email, password, true);
    const acceptanceUrl = new URL(`/invite/${replacement.invitationId}?token=${encodeURIComponent(replacement.secret)}`, origin).toString();
    const ready = await request(acceptanceUrl, { headers: { Cookie: account.cookie } });
    const form = acceptanceForm(await ready.text());
    const accepted = await request(acceptanceUrl, { method: "POST", headers: { Cookie: account.cookie, Origin: origin, Referer: acceptanceUrl }, body: form });
    // React form actions can return a streamed HTTP 200 rather than a bare 303.
    // The durable Invitation/Membership result below proves acceptance independently.
    check(accepted.status === 200 || [303, 307].includes(accepted.status), "application processed acceptance form");
    const record = (await ref.get()).data(), member = (await db.doc(`studios/${studioId}/members/${account.uid}`).get()).data();
    check(record?.status === "accepted" && record.acceptedBy === account.uid, "invitation accepted by registered identity");
    check(member?.status === "active" && member.email === email && member.roles?.length === 1 && member.roles[0] === role, "correct active membership role");
    result.checks.push("Firebase signup and secure session succeeded", "application acceptance succeeded", "correct active membership created");
    const signedIn = await signIn(email, password, false);
    const entry = await request(`${origin}/entry`, { headers: { Cookie: signedIn.cookie } });
    const expected = role === "staff" ? "/studio" : `/${role}`;
    check(await redirectsTo(entry, expected), "sign-in routes to assigned workspace");
    result.checks.push("sign-in routes to assigned workspace");
    const reopened = await request(acceptanceUrl);
    check(await redirectsTo(reopened, "/"), "accepted link reopens sign-in confirmation");
    result.checks.push("accepted link reopens sign-in confirmation");
    const count = await db.collection(`studios/${studioId}/invitations`).where("email", "==", email).get();
    check(count.size === 1, "resend did not duplicate invitation");
    await expect(acceptTeamInvitation({ uid: account.uid, email }, replacement.invitationId, replacement.secret)).rejects.toThrow("USED_INVITATION");
    result.checks.push("resend keeps one invitation", "second acceptance rejected");
    console.log(JSON.stringify({ role, passed: result.checks }));
  }, 120_000);
});
