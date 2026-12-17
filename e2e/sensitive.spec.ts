import { type Browser, expect, type Page, test } from "@playwright/test";
import { totp } from "./totp";

// Sensitive (locked) folders, end to end, against a STAGING Supabase project,
// never production.
//
// Needs, all of them (staging values only, never committed):
//   E2E_STAGING_BASE_URL                the deployed staging portal
//   E2E_STAGING_SENSITIVE_FOLDER_ID     a sensitive ministry folder holding at least one file
//   E2E_STAGING_MEMBER_EMAIL            an approved member of the ministry that owns it
//   E2E_STAGING_MEMBER_PASSWORD
//   E2E_STAGING_MEMBER_TOTP_SECRET      base32 secret of the member's authenticator
//   E2E_STAGING_SUPER_ADMIN_EMAIL       an approved super admin
//   E2E_STAGING_SUPER_ADMIN_PASSWORD
//   E2E_STAGING_SUPER_ADMIN_TOTP_SECRET
//   E2E_STAGING_LEADER_EMAIL            approved leadership who is NOT on that ministry
//   E2E_STAGING_LEADER_PASSWORD
//   E2E_STAGING_LEADER_TOTP_SECRET
//
// Without every one of them each test skips with a reason, so the default run
// (laptop or CI with no staging project) stays green.

const ENV = {
  baseUrl: "E2E_STAGING_BASE_URL",
  folderId: "E2E_STAGING_SENSITIVE_FOLDER_ID",
  memberEmail: "E2E_STAGING_MEMBER_EMAIL",
  memberPassword: "E2E_STAGING_MEMBER_PASSWORD",
  memberTotp: "E2E_STAGING_MEMBER_TOTP_SECRET",
  superEmail: "E2E_STAGING_SUPER_ADMIN_EMAIL",
  superPassword: "E2E_STAGING_SUPER_ADMIN_PASSWORD",
  superTotp: "E2E_STAGING_SUPER_ADMIN_TOTP_SECRET",
  leaderEmail: "E2E_STAGING_LEADER_EMAIL",
  leaderPassword: "E2E_STAGING_LEADER_PASSWORD",
  leaderTotp: "E2E_STAGING_LEADER_TOTP_SECRET",
} as const;

const MISSING = Object.values(ENV).filter((k) => !process.env[k]);
const env = (key: keyof typeof ENV) => process.env[ENV[key]] ?? "";

type Person = { email: string; password: string; totpSecret: string };
const MEMBER: Person = { email: env("memberEmail"), password: env("memberPassword"), totpSecret: env("memberTotp") };
const SUPER_ADMIN: Person = { email: env("superEmail"), password: env("superPassword"), totpSecret: env("superTotp") };
const LEADER: Person = { email: env("leaderEmail"), password: env("leaderPassword"), totpSecret: env("leaderTotp") };
const FOLDER_URL = `/portal/files/${env("folderId")}`;

test.describe.configure({ mode: "serial" });
test.skip(MISSING.length > 0, `Staging sensitive folders not configured: set ${MISSING.join(", ")}. See e2e/sensitive.spec.ts.`);
test.use({ baseURL: env("baseUrl") || undefined });

/** The last 30-second step each secret's code was used in, so no code is entered twice. */
const usedStep = new Map<string, number>();

/** A code from a step this secret hasn't used yet, waiting for the next step if needed. */
async function freshCode(secret: string): Promise<string> {
  const step = () => Math.floor(Date.now() / 30_000);
  while (usedStep.get(secret) === step()) {
    await new Promise((done) => setTimeout(done, 30_000 - (Date.now() % 30_000) + 250));
  }
  usedStep.set(secret, step());
  return totp(secret);
}

/** Signs in with password and the two-step code, in a fresh context. */
async function signedIn(browser: Browser, person: Person): Promise<Page> {
  const context = await browser.newContext({ acceptDownloads: true });
  try {
    const page = await context.newPage();
    await page.goto("/portal/sign-in");
    await page.getByLabel("Email").fill(person.email);
    await page.getByLabel("Password").fill(person.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/portal/sign-in"));
    await page.waitForLoadState("networkidle");
    // The sign-in action redirects to /portal and the proxy sends it on to the
    // verify step, but the client router can keep /portal in the address bar,
    // so look for the verify form rather than the URL.
    const verify = page.getByRole("heading", { level: 1, name: "Enter your code" });
    if (page.url().includes("/portal/security/verify") || (await verify.isVisible())) {
      await page.getByLabel(/code/i).fill(await freshCode(person.totpSecret));
      await page.getByRole("button", { name: "Verify" }).click();
      await expect(verify).toBeHidden({ timeout: 30_000 });
      await page.waitForLoadState("networkidle");
    }
    return page;
  } catch (err) {
    await context.close();
    throw err;
  }
}

async function as(browser: Browser, person: Person, run: (page: Page) => Promise<void>): Promise<void> {
  const page = await signedIn(browser, person);
  try {
    await run(page);
  } finally {
    await page.context().close();
  }
}

let downloadedName = "";

test("a member unlocks with their code, downloads a file, locks it and sees the lock screen", async ({ browser }) => {
  await as(browser, MEMBER, async (page) => {
    await page.goto(FOLDER_URL);
    await expect(page.getByRole("heading", { level: 1, name: "This folder is locked" })).toBeVisible();

    await page.getByLabel("6-digit code").fill(await freshCode(MEMBER.totpSecret));
    await page.getByRole("button", { name: "Unlock folder" }).click();
    await expect(page.getByRole("button", { name: "Lock now" })).toBeVisible();

    const download = page.getByRole("button", { name: /^Download / }).first();
    await expect(download).toBeVisible();
    downloadedName = ((await download.getAttribute("aria-label")) ?? "").replace(/^Download /, "");
    const [file] = await Promise.all([page.waitForEvent("download"), download.click()]);
    expect(file.suggestedFilename()).toBeTruthy();

    await page.getByRole("button", { name: "Lock now" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "This folder is locked" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Download / })).toHaveCount(0);
  });
});

test("a super admin sees the member's rows on the record page", async ({ browser }) => {
  test.skip(!downloadedName, "Needs the member test to have downloaded a file first.");
  await as(browser, SUPER_ADMIN, async (page) => {
    await page.goto(`/portal/admin/sensitive-access?folder=${encodeURIComponent(env("folderId"))}`);
    const rows = page.locator("tbody tr");
    for (const kind of ["Unlocked with code", "Opened folder", "Downloaded file", "Locked"]) {
      await expect(rows.filter({ hasText: kind }).first()).toBeVisible();
    }
    await expect(rows.filter({ hasText: "Downloaded file" }).filter({ hasText: downloadedName }).first()).toBeVisible();
  });
});

test("leadership who isn't on the ministry gets a 404 at the folder URL", async ({ browser }) => {
  await as(browser, LEADER, async (page) => {
    const response = await page.goto(FOLDER_URL);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("button", { name: "Unlock folder" })).toHaveCount(0);
  });
});
