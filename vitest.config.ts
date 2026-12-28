import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, ".worktrees/**", ".vercel/**"],
    testTimeout: process.env.FIRESTORE_EMULATOR_HOST ? 20_000 : 5_000,
    // Integration files share one local emulator; each race test still runs
    // simultaneous SDK operations inside its own isolated studio fixture.
    maxWorkers: process.env.FIRESTORE_EMULATOR_HOST ? 2 : undefined,
  },
  resolve: { alias: {
    "@": fileURLToPath(new URL("./", import.meta.url)),
    "server-only": fileURLToPath(new URL("./tests/server-only.ts", import.meta.url)),
  } },
});
