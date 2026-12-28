// Separate from the original read-only dry run. Production writes are hard-disabled.
import { pathToFileURL } from "node:url";

export function parseMigrationArguments(args, environment) {
  const flags = new Set(["--emulator-only", "--confirm-writers"]), allowed = new Set(["project", "studio", "run", "actor", "command", "reason", "steps"]);
  const values = {};
  for (const arg of args) {
    if (flags.has(arg)) {
      if (values[arg]) throw new Error("MIGRATION_DUPLICATE_ARGUMENT");
      values[arg] = true; continue;
    }
    const match = /^--([a-z]+)=(.*)$/.exec(arg);
    if (!match || !allowed.has(match[1]) || Object.hasOwn(values, match[1])) throw new Error("MIGRATION_INPUT_INVALID");
    values[match[1]] = match[2];
  }
  if (!values["--emulator-only"] || !/^(127\.0\.0\.1|localhost):\d+$/.test(environment.FIRESTORE_EMULATOR_HOST ?? "") ||
      !/^demo-[A-Za-z0-9_-]+$/.test(values.project ?? "") || values.project !== environment.FIREBASE_PROJECT_ID) throw new Error("MIGRATION_PRODUCTION_APPLY_DISABLED");
  if (![values.studio, values.run, values.actor].every(value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value)) ||
      !["start", "step", "status", "restart", "cancel"].includes(values.command)) throw new Error("MIGRATION_INPUT_INVALID");
  const steps = values.steps === undefined ? 25 : Number(values.steps);
  if (!Number.isSafeInteger(steps) || steps < 1 || steps > 200) throw new Error("MIGRATION_STEP_LIMIT_INVALID");
  if (values.command === "start" && (!values["--confirm-writers"] || typeof values.reason !== "string" || values.reason.trim().length < 8 || values.reason.length > 300)) throw new Error("MIGRATION_WRITER_CONFIRMATION_REQUIRED");
  return { projectId: values.project, command: values.command, steps,
    input: { studioId: values.studio, runId: values.run, actorUid: values.actor, reason: values.reason?.trim(), confirmWriters: values["--confirm-writers"] === true } };
}

export async function runMigrationCommand(args = process.argv.slice(2), environment = process.env) {
  const options = parseMigrationArguments(args, environment);
  if (process.env.FIRESTORE_EMULATOR_HOST !== environment.FIRESTORE_EMULATOR_HOST) throw new Error("MIGRATION_PRODUCTION_APPLY_DISABLED");
  const [{ initializeApp, deleteApp }, { getFirestore }, engine] = await Promise.all([
    import("firebase-admin/app"), import("firebase-admin/firestore"), import("./lib/commercial-migration.mjs"),
  ]);
  const app = initializeApp({ projectId: options.projectId }, "commercial-migration-tool");
  try {
    const db = getFirestore(app), { command, input } = options;
    if (command === "start") await engine.startCommercialMigration(db, input, environment);
    else if (command === "restart") await engine.restartCommercialMigration(db, input, environment);
    else if (command === "cancel") await engine.cancelCommercialMigration(db, input, environment);
    else if (command === "step") for (let index = 0; index < options.steps; index++) {
      const result = await engine.stepCommercialMigration(db, input, environment);
      if (["ready_for_review", "needs_review", "cancelled"].includes(result.state)) break;
    }
    return await engine.getCommercialMigrationStatus(db, input, environment);
  } finally { await deleteApp(app); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrationCommand().then(result => process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
