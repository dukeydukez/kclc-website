import { defineConfig, devices } from "@playwright/test";

// Two projects, both kept out of `npm test` (Vitest only collects src/**):
// - overflow: the layout regression guard on the local dev server, because the
//   fixture preview routes only exist under `next dev`;
// - portal: the end-to-end flows against a staging deployment (E2E_BASE_URL,
//   and E2E_STAGING_* for sensitive folders). Each spec skips itself when its
//   staging variables are absent, so the default run stays green without staging.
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
  projects: [
    { name: "overflow", testMatch: /overflow\.spec\.ts$/ },
    { name: "push", testMatch: /push\.spec\.ts$/ },
    {
      name: "portal",
      testMatch: /(portal|sensitive)\.spec\.ts$/,
      timeout: 120_000,
      use: { ...devices["Desktop Chrome"], ...(process.env.E2E_BASE_URL ? { baseURL: process.env.E2E_BASE_URL } : {}) },
    },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    // The public /events page renders its filled fixtures under `next dev` only.
    env: { PORTAL_PREVIEW_FIXTURES: "1", PORTAL_PUSH_ENABLED: "true" },
    url: `http://localhost:${PORT}/portal/sign-in`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
