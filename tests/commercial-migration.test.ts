import { describe, expect, it } from "vitest";
import { parseMigrationArguments, runMigrationCommand } from "../scripts/reconcile-commercial-usage.mjs";
import { assertMigrationEnvironment } from "../scripts/lib/commercial-migration.mjs";

const environment = { ...process.env, FIREBASE_PROJECT_ID: "demo-studioflow", FIRESTORE_EMULATOR_HOST: "127.0.0.1:8096" };
const args = ["--emulator-only", "--project=demo-studioflow", "--studio=studio-a", "--run=review-a", "--actor=platform-operator", "--command=start", "--confirm-writers", "--reason=Verified local writer deployment"];
describe("commercial migration CLI safety", () => {
  it("requires an explicit demo target, actor, run, writer acknowledgment and reason", () => {
    expect(parseMigrationArguments(args, environment)).toMatchObject({ command: "start", steps: 25, input: { studioId: "studio-a", runId: "review-a", actorUid: "platform-operator", confirmWriters: true } });
    for (const bad of [args.slice(1), args.filter(arg => arg !== "--confirm-writers"), [...args, "--apply"], [...args, "--enable-enforcement"], [...args, "--approve-production"], [...args, "--studio=other"], args.map(arg => arg === "--studio=studio-a" ? "--studio=../other" : arg)]) expect(() => parseMigrationArguments(bad, environment)).toThrow();
    expect(() => parseMigrationArguments(args, { ...environment, FIRESTORE_EMULATOR_HOST: "remote.example.test:443" })).toThrow("MIGRATION_PRODUCTION_APPLY_DISABLED");
    expect(() => parseMigrationArguments(args.map(arg => arg === "--project=demo-studioflow" ? "--project=production" : arg), { ...environment, FIREBASE_PROJECT_ID: "production" })).toThrow("MIGRATION_PRODUCTION_APPLY_DISABLED");
  });
  it("bounds command work and rejects unsupported commands instead of guessing defaults", () => {
    for (const steps of ["0", "201", "1.5", "NaN"]) expect(() => parseMigrationArguments([...args, `--steps=${steps}`], environment)).toThrow("MIGRATION_STEP_LIMIT_INVALID");
    expect(() => parseMigrationArguments(args.map(arg => arg === "--command=start" ? "--command=finalize" : arg), environment)).toThrow("MIGRATION_INPUT_INVALID");
    expect(parseMigrationArguments([...args, "--steps=1"], environment).steps).toBe(1);
  });
  it("rejects production commands before SDK initialization, even when called directly", async () => {
    await expect(runMigrationCommand(args, { ...environment, FIREBASE_PROJECT_ID: "production" })).rejects.toThrow("MIGRATION_PRODUCTION_APPLY_DISABLED");
    expect(() => assertMigrationEnvironment({ projectId: "production" }, environment)).toThrow("MIGRATION_PRODUCTION_APPLY_DISABLED");
  });
});
