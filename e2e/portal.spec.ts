import { createHmac } from "node:crypto";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

// End-to-end flow against a STAGING Supabase project, never production.
//
// Needs:
//   E2E_BASE_URL        the deployed staging portal, e.g. a Vercel preview URL
//   E2E_ADMIN_EMAIL     an approved admin on that staging project
//   E2E_ADMIN_PASSWORD
// Optional:
//   E2E_ADMIN_TOTP_SECRET  base32 secret of the admin's authenticator, when the
//                          admin's two-step date has passed (it usually has)
//
// Staging set-up the flow relies on:
//   - Auth "Confirm email" is off, so a new sign-up can sign in straight away
//     and land on the pending page;
//   - Turnstile uses Cloudflare's always-pass test keys;
//   - the seed data is loaded (ministries, folders including Board & Finance,
//     the Main church area location).
//
// Without the three required variables every test skips with a reason, so
// `npm run test:e2e` stays green on a laptop with no staging project.

const BASE_URL = process.env.E2E_BASE_URL ?? "";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "";
const ADMIN_TOTP = process.env.E2E_ADMIN_TOTP_SECRET ?? "";
const MISSING = ["E2E_BASE_URL", "E2E_ADMIN_EMAIL", "E2E_ADMIN_PASSWORD"].filter((k) => !process.env[k]);

const RUN = Date.now().toString(36);
const PERSON = {
  name: `E2E Tester ${RUN}`,
  email: `e2e+${RUN}@example.com`,
  password: `Staging-${RUN}-pass!`,
};
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

test.describe.configure({ mode: "serial" });
test.skip(MISSING.length > 0, `Staging portal not configured: set ${MISSING.join(", ")}. See e2e/portal.spec.ts.`);
test.use({ baseURL: BASE_URL || undefined });

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s) from a base32 secret. */
function totp(secret: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = secret
    .replace(/[\s=]/g, "")
    .toUpperCase()
    .split("")
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g)?.map((b) => parseInt(b, 2)) ?? []);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/portal/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/portal/sign-in"));
}

async function adminPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  if (page.url().includes("/portal/security/verify")) {
    test.skip(!ADMIN_TOTP, "The staging admin needs two-step sign-in: set E2E_ADMIN_TOTP_SECRET.");
    await page.getByLabel(/code/i).fill(totp(ADMIN_TOTP));
    await page.getByRole("button", { name: "Verify" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/portal/security"));
  }
  return page;
}

/** A Wednesday about four months out: past the lead time, never a blackout Sunday. */
function farWednesday(): string {
  const d = new Date(Date.now() + 120 * 86_400_000);
  d.setUTCDate(d.getUTCDate() + ((3 - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

let personPage: Page;
let personContext: BrowserContext | undefined;
let boardFolderUrl = "";

test.afterAll(async () => {
  await personContext?.close();
});

test("a new person signs up and waits on the pending page", async ({ browser }) => {
  personContext = await browser.newContext();
  personPage = await personContext.newPage();
  await personPage.goto("/portal/sign-up");
  await personPage.getByLabel("Full name").fill(PERSON.name);
  await personPage.getByLabel("Email").fill(PERSON.email);
  await personPage.getByLabel("Role or title").fill("Media Coordinator");
  await personPage.getByLabel("Ministries you serve in").fill("Media");
  await personPage.getByLabel("Password").fill(PERSON.password);
  await personPage.getByRole("button", { name: "Request access" }).click();
  await expect(personPage.getByText(/Check your email/)).toBeVisible();

  await signIn(personPage, PERSON.email, PERSON.password);
  await expect(personPage).toHaveURL(/\/portal\/pending/);
  await expect(personPage.getByRole("heading", { name: /on the list/ })).toBeVisible();
});

test("an admin approves them as staff in a ministry", async ({ browser }) => {
  const admin = await adminPage(browser);
  await admin.goto("/portal/admin/people");
  const card = admin.locator("li, article, section").filter({ hasText: PERSON.name }).last();
  await expect(card).toBeVisible();
  await card.getByLabel("Church role").selectOption("staff");
  await card.locator("select").nth(1).selectOption("team");
  await card.getByRole("button", { name: `Approve ${PERSON.name}` }).click();
  await expect(admin.getByText(/is approved/)).toBeVisible();

  // Remember where Board & Finance lives, for the refusal check at the end.
  await admin.goto("/portal/files");
  await admin.getByRole("link", { name: /Board & Finance/ }).first().click();
  await admin.waitForURL(/\/portal\/files\/[0-9a-f-]{36}/);
  boardFolderUrl = new URL(admin.url()).pathname;
  await admin.context().close();
});

test("they sign in and post an update in their ministry", async () => {
  await personPage.context().clearCookies();
  await signIn(personPage, PERSON.email, PERSON.password);
  await expect(personPage).toHaveURL(/\/portal\/?$/);

  await personPage.goto("/portal/updates/new");
  await personPage.getByLabel("Title").fill(`E2E update ${RUN}`);
  await personPage.getByLabel("Update").fill("Posted by the end-to-end run. Safe to delete.");
  await personPage.getByRole("button", { name: "Post update" }).click();
  await expect(personPage.getByText(`E2E update ${RUN}`).first()).toBeVisible();
});

test("proposing an event that overlaps a booking shows the clash warning", async () => {
  const date = farWednesday();
  async function propose(title: string) {
    await personPage.goto("/portal/calendar/new");
    await personPage.getByLabel("Event name").fill(title);
    await personPage.getByLabel("Start date").fill(date);
    await personPage.getByLabel("Start time").fill("19:00");
    await personPage.getByLabel("End date").fill(date);
    await personPage.getByLabel("End time").fill("21:00");
    await personPage.getByLabel("Location").selectOption({ label: "Main church area" });
    await personPage.getByRole("button", { name: /Submit/ }).click();
  }

  await propose(`E2E booking ${RUN}`);
  const anyway = personPage.getByRole("button", { name: "Submit anyway" });
  if (await anyway.isVisible().catch(() => false)) await anyway.click();
  await personPage.waitForURL(/\/portal\/calendar\/[0-9a-f-]{36}/);

  await propose(`E2E clash ${RUN}`);
  await expect(personPage.getByText("The main church area is already booked")).toBeVisible();
  await expect(personPage.getByText(new RegExp(`Clashes with.*E2E booking ${RUN}`))).toBeVisible();
});

test("they upload a PDF and download it again", async () => {
  await personPage.goto("/portal/files");
  const hrefs = await personPage.locator('a[href^="/portal/files/"]').evaluateAll((links) =>
    links.map((a) => a.getAttribute("href") ?? "").filter((h) => /^\/portal\/files\/[0-9a-f-]{36}$/.test(h)),
  );
  let uploaded = false;
  for (const href of [...new Set(hrefs)]) {
    if (uploaded) break;
    await personPage.goto(href);
    const input = personPage.getByLabel("Choose a file");
    if (!(await input.isVisible().catch(() => false))) continue;
    await input.setInputFiles({ name: `e2e-${RUN}.pdf`, mimeType: "application/pdf", buffer: PDF });
    await personPage.getByRole("button", { name: "Upload file" }).click();
    await expect(personPage.getByText(`e2e-${RUN}.pdf`).first()).toBeVisible({ timeout: 30_000 });
    uploaded = true;
  }
  expect(uploaded, "no folder offered this staff member an upload form").toBe(true);

  const download = personPage.waitForEvent("download");
  await personPage.getByRole("button", { name: `Download e2e-${RUN}.pdf` }).click();
  const file = await download;
  expect(file.suggestedFilename()).toContain(".pdf");
});

test("staff are refused the Board & Finance folder", async () => {
  expect(boardFolderUrl, "the admin step didn't find Board & Finance").not.toBe("");
  await personPage.goto("/portal/files");
  await expect(personPage.getByRole("link", { name: /Board & Finance/ })).toHaveCount(0);
  const res = await personPage.goto(boardFolderUrl);
  expect(res?.status()).toBe(404);
});
