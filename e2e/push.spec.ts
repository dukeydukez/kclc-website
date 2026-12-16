import { expect, test } from "@playwright/test";

// Local dev server only (playwright.config.ts sets PORTAL_PUSH_ENABLED and the
// preview fixtures). Registering a worker asks the person for nothing.
test("a portal preview page registers the worker at /portal without CSP violations", async ({ page, baseURL }) => {
  const messages: string[] = [];
  page.on("console", (m) => messages.push(m.text()));
  await page.goto("/portal/preview");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(`${baseURL}/portal`);
  expect(messages.filter((m) => m.includes("Content Security Policy") || m.includes("Refused to"))).toEqual([]);
});

test("the worker file is served uncached with its own CSP", async ({ request }) => {
  const res = await request.get("/portal-sw.js");
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(res.headers()["content-type"]).toMatch(/javascript/);
  expect(res.headers()["content-security-policy"]).toBe("default-src 'self'; script-src 'self'");
});
