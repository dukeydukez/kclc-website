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
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await signIn(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    if (page.url().includes("/portal/security/verify")) {
      test.skip(!ADMIN_TOTP, "The staging admin needs two-step sign-in: set E2E_ADMIN_TOTP_SECRET.");
      await page.getByLabel(/code/i).fill(totp(ADMIN_TOTP));
      await page.getByRole("button", { name: "Verify" }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/portal/security"));
    }
    return page;
  } catch (err) {
    await context.close();
    throw err;
  }
}

/** Signs the admin in, runs `run`, and always closes the admin's context. */
async function asAdmin(browser: Browser, run: (admin: Page) => Promise<void>): Promise<void> {
  const admin = await adminPage(browser);
  try {
    await run(admin);
  } finally {
    await admin.context().close();
  }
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
  await asAdmin(browser, async (admin) => {
    await admin.goto("/portal/admin");
    const card = queueCard(admin, PERSON.name);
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
  });
});

/** The one-time About you gate: an approved person who hasn't answered lands here after sign-in. */
async function declineAboutYou(page: Page) {
  await expect(page).toHaveURL(/\/portal\/about-you/);
  await page.getByRole("radio", { name: "I\u2019d rather not share" }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/portal\/?$/);
}

// Staging needs the birthdays migration applied first. This person answers
// straight after approval, or every later step would land on the gate.
test("an approved person who hasn't answered About you is sent there once, and can decline", async () => {
  await personPage.context().clearCookies();
  await signIn(personPage, PERSON.email, PERSON.password);
  await declineAboutYou(personPage);

  // Answered once: signing in again goes straight to the portal.
  await personPage.context().clearCookies();
  await signIn(personPage, PERSON.email, PERSON.password);
  await expect(personPage).toHaveURL(/\/portal\/?$/);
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

// ---------------------------------------------------------------------------
// Phase 2: forum, plan tracker, public events, digest and offboarding.
//
// Same staging rules as above, plus the five Phase 2 migrations
// (20261215000100 to 20261215000500) pushed to the STAGING project. That push
// needs Dwayne's separate OK; production stays behind the Task 0 push gate.
// Approving an event emails its owner, so staging runs with a Resend test key
// or no key at all, never a live one.
//
// The admin stands in for leadership: portal.is_leadership() is true for
// admin and leadership alike.

const LEAD = {
  name: `E2E Lead ${RUN}`,
  email: `e2e-lead+${RUN}@example.com`,
  password: `Staging-${RUN}-lead!`,
};

let threadUrl = "";
let leadPage: Page;
let leadContext: BrowserContext | undefined;
let leadMinistry = "";

test.afterAll(async () => {
  await leadContext?.close();
});

/** One waiting person's card on the Approvals queue, picked out by its data-person-id. */
function queueCard(admin: Page, name: string) {
  return admin.locator("li[data-person-id]").filter({ has: admin.getByText(name, { exact: true }) });
}

/** The admin People table row for one person. */
function peopleRow(admin: Page, name: string) {
  return admin.locator("tr").filter({ hasText: name });
}

test("a staff member starts a Prayer & Needs thread and sees the guidance line", async () => {
  await personPage.goto("/portal/forum/new?category=prayer-and-needs");
  await expect(personPage.getByText("Please don’t post anyone’s private details without their permission.")).toBeVisible();
  await expect(personPage.getByLabel("Category")).toHaveValue("prayer");
  await personPage.getByLabel("Title").fill(`E2E prayer ${RUN}`);
  await personPage.getByLabel("Message").fill("Posted by the end-to-end run. Safe to delete.");
  await personPage.getByRole("button", { name: "Post thread" }).click();
  await personPage.waitForURL(/\/portal\/forum\/[0-9a-f-]{36}$/);
  threadUrl = new URL(personPage.url()).pathname;
  await expect(personPage.getByRole("heading", { name: `E2E prayer ${RUN}` })).toBeVisible();
  await expect(personPage.getByLabel("Your reply")).toBeVisible();
});

test("an admin locks the thread and the staff member's reply box disappears", async ({ browser }) => {
  expect(threadUrl, "the thread step didn't post a thread").not.toBe("");
  await asAdmin(browser, async (admin) => {
    await admin.goto(threadUrl);
    await admin.getByRole("group", { name: "Thread actions" }).getByRole("button", { name: "Lock" }).click();
    await expect(admin.getByText("This thread is locked.")).toBeVisible();
  });

  await personPage.goto(threadUrl);
  await expect(personPage.getByText("This thread is locked.")).toBeVisible();
  await expect(personPage.getByLabel("Your reply")).toHaveCount(0);
  await expect(personPage.getByRole("button", { name: "Post reply" })).toHaveCount(0);
});

test("a ministry lead signs up and an admin approves them as lead", async ({ browser }) => {
  leadContext = await browser.newContext();
  leadPage = await leadContext.newPage();
  await leadPage.goto("/portal/sign-up");
  await leadPage.getByLabel("Full name").fill(LEAD.name);
  await leadPage.getByLabel("Email").fill(LEAD.email);
  await leadPage.getByLabel("Role or title").fill("Ministry Lead");
  await leadPage.getByLabel("Ministries you serve in").fill("Media");
  await leadPage.getByLabel("Password").fill(LEAD.password);
  await leadPage.getByRole("button", { name: "Request access" }).click();
  await expect(leadPage.getByText(/Check your email/)).toBeVisible();

  await asAdmin(browser, async (admin) => {
    await admin.goto("/portal/admin");
    const card = queueCard(admin, LEAD.name);
    await expect(card).toBeVisible();
    await card.getByLabel("Church role").selectOption("staff");
    const ministrySelect = card.locator('select[id^="min-"]').first();
    const selectId = await ministrySelect.getAttribute("id");
    leadMinistry = ((await card.locator(`label[for="${selectId}"]`).textContent()) ?? "").trim();
    expect(leadMinistry, "no ministry offered on the approve form").not.toBe("");
    await ministrySelect.selectOption("lead");
    await card.getByRole("button", { name: `Approve ${LEAD.name}` }).click();
    await expect(admin.getByText(/is approved/)).toBeVisible();
  });

  await signIn(leadPage, LEAD.email, LEAD.password);
  await declineAboutYou(leadPage);
});

/** The plan board card for one ministry. */
function planRow(page: Page, ministry: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: ministry, exact: true }) });
}

test("a lead sets their ministry plan to Initial and leadership sees it on the board", async ({ browser }) => {
  expect(leadMinistry, "the approve step didn't pick a ministry").not.toBe("");
  await leadPage.goto("/portal/plans");
  const row = planRow(leadPage, leadMinistry);
  await row.getByLabel("Status").selectOption("initial");
  await row.getByRole("button", { name: `Save ${leadMinistry} plan` }).click();
  await expect(row.getByRole("alert")).toHaveCount(0);

  await asAdmin(browser, async (admin) => {
    await admin.goto("/portal/plans");
    await expect(planRow(admin, leadMinistry).getByLabel("Status")).toHaveValue("initial");
  });
});

test.fixme("leadership marks an event Public and, once confirmed, it appears on /events", async ({ browser }) => {
  // Pending Task 10: the public /events page is parked until Dwayne approves it.
  const title = `E2E public ${RUN}`;
  await asAdmin(browser, async (admin) => {
    const date = farWednesday();
    await admin.goto("/portal/calendar/new");
    await admin.getByLabel("Event name").fill(title);
    await admin.getByLabel("Start date").fill(date);
    await admin.getByLabel("Start time").fill("10:00");
    await admin.getByLabel("End date").fill(date);
    await admin.getByLabel("End time").fill("11:00");
    await admin.getByLabel("Public (on kclcministries.org once confirmed)").check();
    await admin.getByLabel("Summary for the website").fill("A test event from the end-to-end run.");
    await admin.getByRole("button", { name: /Submit/ }).click();
    const anyway = admin.getByRole("button", { name: "Submit anyway" });
    if (await anyway.isVisible().catch(() => false)) await anyway.click();
    await admin.waitForURL(/\/portal\/calendar\/[0-9a-f-]{36}/);
    const approve = admin.getByRole("button", { name: `Approve ${title}` });
    if (await approve.isVisible().catch(() => false)) await approve.click();
  });

  const visitor = await (await browser.newContext()).newPage();
  try {
    const res = await visitor.goto("/events");
    expect(res?.status()).toBe(200);
    await expect(visitor.getByText(title)).toBeVisible();
  } finally {
    await visitor.context().close();
  }
});

test.fixme("the digest route refuses a call without the cron secret", async ({ request }) => {
  // Pending Task 8: the digest cron route is parked until Dwayne approves it.
  const res = await request.get("/api/portal/digest");
  expect(res.status()).toBe(401);
});

test("an admin offboards the lead, who is refused and sees no data", async ({ browser }) => {
  await asAdmin(browser, async (admin) => {
    await admin.goto("/portal/admin/people");
    await peopleRow(admin, LEAD.name).getByRole("link", { name: `Offboard ${LEAD.name}` }).click();
    await admin.waitForURL(/\/portal\/admin\/people\/[0-9a-f-]{36}\/offboard$/);
    await admin.getByRole("button", { name: `Offboard ${LEAD.name}` }).click();
    await admin.getByRole("group", { name: `Offboard ${LEAD.name}` }).getByRole("button", { name: "Confirm" }).click();
    await expect(admin.getByText(`${LEAD.name} is offboarded.`)).toBeVisible();
  });

  // Their open session is signed out on the next request.
  await leadPage.goto("/portal");
  await expect(leadPage).toHaveURL(/\/portal\/sign-in\?blocked=1/);
  await expect(leadPage.getByText(/Your account isn’t active/)).toBeVisible();
  await leadPage.goto("/portal/plans");
  await expect(leadPage).toHaveURL(/\/portal\/sign-in/);
  await expect(leadPage.getByRole("heading", { name: "Ministry plans" })).toHaveCount(0);

  // And they can't sign back in.
  await leadPage.goto("/portal/sign-in");
  await leadPage.getByLabel("Email").fill(LEAD.email);
  await leadPage.getByLabel("Password").fill(LEAD.password);
  await leadPage.getByRole("button", { name: "Sign in", exact: true }).click();
  await leadPage.waitForLoadState("networkidle");
  await expect(leadPage).toHaveURL(/\/portal\/sign-in/);
});

test("reinstating the lead brings back sign-in but not their ministries", async ({ browser }) => {
  await asAdmin(browser, async (admin) => {
    await admin.goto("/portal/admin/people");
    const row = peopleRow(admin, LEAD.name);
    await row.getByRole("button", { name: "Reinstate" }).click();
    await row.getByRole("group", { name: "Reinstate" }).getByRole("button", { name: "Confirm" }).click();
    await admin.reload();
    await expect(peopleRow(admin, LEAD.name).locator("td").nth(2)).toHaveText("None");
  });

  await leadPage.context().clearCookies();
  await signIn(leadPage, LEAD.email, LEAD.password);
  // Suspending cleared their About you answer, so the gate asks again.
  await declineAboutYou(leadPage);
  // No ministries means no lead role, so the plan board is a 404 for them.
  const res = await leadPage.goto("/portal/plans");
  expect(res?.status()).toBe(404);
});
