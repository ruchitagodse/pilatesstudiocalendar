import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

describe("Phase 6 browser harness isolation", () => {
  it.each([
    { args: [], project: "demo-studioflow", firestore: "127.0.0.1:8096", auth: "127.0.0.1:9096" },
    { args: ["--emulator-only"], project: "production-project", firestore: "127.0.0.1:8096", auth: "127.0.0.1:9096" },
    { args: ["--emulator-only"], project: "demo-studioflow", firestore: "firestore.example.test:443", auth: "127.0.0.1:9096" },
    { args: ["--emulator-only"], project: "demo-studioflow", firestore: "127.0.0.1:8096", auth: "" },
  ])("rejects an unconfirmed or nonlocal environment before seeding ($project / $firestore / $auth)", ({ args, project, firestore, auth }) => {
    const result = spawnSync(process.execPath, ["scripts/verify-commercial-browser.mjs", ...args], {
      encoding: "utf8", timeout: 10000,
      env: { ...process.env, FIREBASE_PROJECT_ID: project, FIRESTORE_EMULATOR_HOST: firestore, FIREBASE_AUTH_EMULATOR_HOST: auth },
    });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Use --emulator-only");
    expect(result.stdout).toBe("");
  });
});
