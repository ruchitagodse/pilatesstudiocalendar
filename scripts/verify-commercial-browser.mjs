// Local Phase 6 browser harness. Never accepts a production project or host.
import { generateKeyPairSync, randomUUID, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { writeFileSync, mkdirSync } from "node:fs";

const projectId = "demo-studioflow";
if (process.argv.slice(2).join(" ") !== "--emulator-only" || process.env.FIREBASE_PROJECT_ID !== projectId ||
    !/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "") ||
    !/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "")) {
  throw new Error("Use --emulator-only, FIREBASE_PROJECT_ID=demo-studioflow and explicit local Auth/Firestore emulator hosts.");
}
// Reject unsafe invocations before loading the SDK or starting any fixture work.
const [{ cert, initializeApp, deleteApp }, { getAuth }, { getFirestore, Timestamp }] = await Promise.all([
  import("firebase-admin/app"), import("firebase-admin/auth"), import("firebase-admin/firestore"),
]);
const privateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" });
const clientEmail = "phase6@demo-studioflow.iam.gserviceaccount.com";
const app = initializeApp({ projectId, credential: cert({ projectId, clientEmail, privateKey }) }, "phase6-browser");
const db = getFirestore(app), auth = getAuth(app), suffix = randomUUID().slice(0, 8);
const studioId = `phase6-browser-${suffix}`, root = db.doc(`studios/${studioId}`);
const appOrigin = "http://127.0.0.1:3106", helperOrigin = "http://127.0.0.1:4176";
const limits = { maxCustomers: 5, maxTrainers: 2, maxMonthlyBookings: 5 };
const commercial = { schemaVersion: 1, revision: 1, planId: "growth", planName: "Growth", templateVersion: 1, templateLimits: limits,
  overrides: { maxCustomers: null, maxTrainers: null, maxMonthlyBookings: null }, limits, migrationState: "pending_migration", enforcementEnabled: false };
await root.set({ name: "Phase 6 Verification Studio", timezone: "Asia/Kolkata", status: "active", commercial,
  bookingUsageState: { schemaVersion: 1, coverage: "complete", trackingStartedAt: Timestamp.now() }, settings: { theme: "ember-dark" } });
const identities = { owner: ["owner"], staff: ["staff"], trainer: ["trainer"], customer: ["customer"], platform: [] };
const sessions = new Map();
for (const [role, roles] of Object.entries(identities)) {
  const uid = `phase6-${role}-${suffix}`, email = `${uid}@example.test`;
  await auth.createUser({ uid, email, emailVerified: true, displayName: `Phase 6 ${role}` });
  if (role === "platform") await db.doc(`platformAdmins/${uid}`).set({ status: "active" });
  else {
    await root.collection("members").doc(uid).set({ uid, email, displayName: `Phase 6 ${role}`, roles, status: "active" });
    await db.doc(`userMemberships/${uid}`).set({ studioId, roles, status: "active" });
  }
  const token = await auth.createCustomToken(uid);
  const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=local-fixture`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, returnSecureToken: true }) });
  const signedIn = await response.json();
  if (!response.ok || !signedIn.idToken) throw new Error("Local fixture sign-in failed.");
  const cookie = await auth.createSessionCookie(signedIn.idToken, { expiresIn: 3600000 });
  sessions.set(role, { uid, cookie });
}
for (let index = 0; index < 3; index++) await root.collection("members").doc(`fixture-customer-${index}`).set({ status: "active", roles: ["customer"], displayName: "Fixture customer" });
await root.collection("members").doc("fixture-trainer").set({ status: "active", roles: ["trainer"], displayName: "Fixture trainer" });
await root.collection("usage").doc("current").set({ schemaVersion: 1, revision: 1, membershipState: "ready", activeCustomers: 4, activeTrainers: 2 });
const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date());
const month = `${parts.find(p => p.type === "year").value}-${parts.find(p => p.type === "month").value}`;
for (let index = 0; index < 25; index++) {
  const date = new Date(`${month}-15T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() - index);
  const key = date.toISOString().slice(0, 7);
  await root.collection("bookingUsage").doc(key).set({ schemaVersion: 1, revision: 1, activeBookings: index === 0 ? 5 : 1, countingBasis: "tracked_reservation_roots", updatedAt: Timestamp.now() });
}
// Templates are seeded only after automated suites finish; this harness owns a fresh demo emulator.
for (const [id, name] of [["starter", "Starter"], ["growth", "Growth"], ["pro", "Pro"]]) await db.doc(`platformPlans/${id}`).set({ schemaVersion: 1, planId: id, name, status: "active", version: 1, defaults: limits });

async function evidence() {
  const records = [];
  async function scan(ref) {
    const snapshot = await ref.get(); records.push([ref.path, snapshot.data()]);
    for (const collection of await ref.listCollections()) for (const row of (await collection.get()).docs) await scan(row.ref);
  }
  await scan(root);
  records.sort((a, b) => a[0].localeCompare(b[0]));
  return { studioId, enforcementEnabled: (await root.get()).data().commercial.enforcementEnabled,
    documentCount: records.length, snapshotHash: createHash("sha256").update(JSON.stringify(records)).digest("hex") };
}
const baseline = await evidence();
mkdirSync("node_modules/.cache", { recursive: true });
writeFileSync("node_modules/.cache/phase6-browser-baseline.json", JSON.stringify(baseline, null, 2));
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3106"], {
  stdio: ["ignore", "inherit", "inherit"], windowsHide: true,
  env: { ...process.env, NODE_ENV: "production", FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: privateKey,
    PROSPERA_CAPACITY_CONTACT_URL: "mailto:capacity@example.test" },
});
const helper = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, helperOrigin), identity = sessions.get(url.pathname.slice(4));
    if (url.pathname.startsWith("/as/") && identity) {
      const target = url.searchParams.get("view");
      const path = target === "platform" ? `/super-admin/studios/${studioId}` : target === "plans" ? "/super-admin/plans" : target === "dashboard" ? "/studio" : "/studio/usage";
      response.writeHead(302, { "Set-Cookie": `studioflow_session=${identity.cookie}; HttpOnly; SameSite=Lax; Path=/`, Location: `${appOrigin}${path}`, "Cache-Control": "no-store" }); response.end();
    } else if (url.pathname === "/evidence") {
      response.setHeader("Content-Type", "application/json"); response.end(JSON.stringify({ baseline, current: await evidence() }));
    } else if (url.pathname === "/stop" && request.method === "POST") {
      response.end("Stopping local verification harness."); void stop();
    } else if (url.pathname === "/logout") {
      response.writeHead(302, { "Set-Cookie": "studioflow_session=; Max-Age=0; HttpOnly; Path=/", Location: `${appOrigin}/studio/usage` }); response.end();
    } else { response.writeHead(404); response.end("Local emulator fixture endpoint."); }
  } catch { response.writeHead(500); response.end("Local fixture operation failed."); }
});
helper.listen(4176, "127.0.0.1", () => console.log(JSON.stringify({ mode: "emulator-only", appOrigin, helperOrigin, studioId, roles: Object.keys(identities), enforcementEnabled: false })));
let stopping = false;
async function stop() {
  if (stopping) return; stopping = true;
  const final = await evidence();
  writeFileSync("node_modules/.cache/phase6-browser-final.json", JSON.stringify({ baseline, current: final, unchanged: baseline.snapshotHash === final.snapshotHash }, null, 2));
  child.kill(); helper.close(); await deleteApp(app); process.exit(0);
}
process.on("SIGINT", stop); process.on("SIGTERM", stop);
child.on("exit", () => { if (!stopping) { helper.close(); void deleteApp(app).then(() => process.exit(1)); } });
