import { defineConfig, devices } from "@playwright/test";

// Layout regression guard for the portal (`npm run test:e2e`). Kept out of
// `npm test`: Vitest only collects src/**. Uses the dev server because the
// fixture preview routes only exist under `next dev`.
const PORT = Number(process.env.E2E_PORT ?? 3100);

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  // Inside .next so artefacts stay out of git without touching .gitignore.
  outputDir: ".next/playwright-results",
  use: { baseURL: `http://localhost:${PORT}`, ...devices["Desktop Chrome"] },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/portal/sign-in`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
