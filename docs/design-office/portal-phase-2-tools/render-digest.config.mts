// Vitest config for the one-off digest render. Run from the repo root:
//   OUT=<dir> npx vitest run --config docs/design-office/portal-phase-2-tools/render-digest.config.mts
import path from "node:path";
import { defineConfig } from "vitest/config";

const root = path.resolve(import.meta.dirname, "../../..");
export default defineConfig({
  root,
  resolve: { alias: { "@": path.resolve(root, "src") } },
  test: { environment: "node", include: ["docs/design-office/portal-phase-2-tools/render-digest.run.ts"] },
});
