// Phase 1 is deliberately dry-run-only: no writes, apply mode, seeding or enforcement.
import { cert, initializeApp, deleteApp } from "firebase-admin/app";
import { FieldPath, getFirestore } from "firebase-admin/firestore";
import { analyzeCommercialHistory } from "../lib/commercial-history.mjs";
import { pathToFileURL } from "node:url";

export function parseDryRunArguments(args, environment) {
  if (args.some(arg => !/^--(project|studio)=/.test(arg) && arg !== "--dry-run")) throw new Error("Only --dry-run, --project and --studio are supported. There is no apply mode.");
  const get = name => args.filter(arg => arg.startsWith(`--${name}=`));
  if (get("project").length !== 1 || get("studio").length !== 1 || !args.includes("--dry-run")) throw new Error("Explicit --dry-run --project=... --studio=... are required.");
  const projectId = get("project")[0].slice(10), studioId = get("studio")[0].slice(9);
  if (!projectId || projectId !== environment.FIREBASE_PROJECT_ID || !/^[A-Za-z0-9_-]+$/.test(studioId)) throw new Error("Project must match FIREBASE_PROJECT_ID and studio must be a document ID.");
  if (environment.FIRESTORE_EMULATOR_HOST && (!/^(127\.0\.0\.1|localhost):\d+$/.test(environment.FIRESTORE_EMULATOR_HOST) || !projectId.startsWith("demo-"))) throw new Error("Use a local emulator and demo project only.");
  return { projectId, studioId };
}

async function pages(collection) {
  const records = [];
  let cursor;
  while (true) {
    let query = collection.orderBy(FieldPath.documentId()).limit(200);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    records.push(...page.docs.map(doc => ({ ...doc.data(), id: doc.id })));
    if (page.size < 200) return records;
    cursor = page.docs.at(-1);
  }
}

export async function runCommercialDryRun(args = process.argv.slice(2), environment = process.env) {
  const { projectId, studioId } = parseDryRunArguments(args, environment);
  const startedAt = new Date().toISOString();
  const app = initializeApp({ projectId, ...(!environment.FIRESTORE_EMULATOR_HOST ? { credential: cert({ projectId, clientEmail: environment.FIREBASE_CLIENT_EMAIL, privateKey: environment.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n") }) } : {}) }, "commercial-dry-run");
  try {
    const db = getFirestore(app), studio = db.doc(`studios/${studioId}`);
    if (!(await studio.get()).exists) throw new Error("Studio not found.");
    const [members, bookings] = await Promise.all([pages(studio.collection("members")), pages(studio.collection("bookings"))]);
    const references = [...new Set(bookings.filter(b => /^[A-Za-z0-9_-]+$/.test(b.subscriptionId ?? "") && /^[A-Za-z0-9_-]+$/.test(b.reservationLedgerId ?? "")).map(b => `${b.subscriptionId}/${b.reservationLedgerId}`))];
    const reservations = [];
    for (let offset = 0; offset < references.length; offset += 100) {
      const keys = references.slice(offset, offset + 100);
      const docs = await db.getAll(...keys.map(key => { const [subscriptionId, ledgerId] = key.split("/"); return studio.collection("subscriptions").doc(subscriptionId).collection("ledger").doc(ledgerId); }));
      docs.forEach((doc, index) => { if (doc.exists) reservations.push({ ...doc.data(), id: doc.id, ownerSubscriptionId: keys[index].split("/")[0] }); });
    }
    return { mode: "dry-run", projectId, studioId, startedAt, completedAt: new Date().toISOString(), consistency: "observational_scan_requires_cutover_revalidation", ...analyzeCommercialHistory({ members, bookings, reservations, studioId }) };
  } finally { await deleteApp(app); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCommercialDryRun().then(report => process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
