import { expect, type Page, test } from "@playwright/test";

// No horizontal scroll and no clipped text at phone and desktop widths
// (WCAG 1.4.10 reflow). Fixture routes render without Supabase under `next dev`.
const ROUTES = [
  "/portal/preview",
  "/portal/preview?state=empty",
  "/portal/sign-in",
  "/portal/preview/pending",
  "/portal/preview/calendar",
  "/portal/preview/calendar?view=agenda",
  "/portal/preview/calendar?view=queue",
  "/portal/preview/calendar/new",
  "/portal/preview/calendar/new?state=warnings",
  "/portal/preview/calendar/event",
  "/portal/preview/files",
  "/portal/preview/files?q=minutes",
  "/portal/preview/files/folder",
  "/portal/preview/files/folder?state=uploading",
  "/portal/preview/files/folder?state=error",
  "/portal/preview/files/folder?as=leadership",
  "/portal/preview/files/folder?state=empty",
  "/portal/preview/files/sensitive",
  "/portal/preview/files/sensitive?state=wrong",
  "/portal/preview/files/sensitive?state=paused",
  "/portal/preview/files/sensitive?state=too_new",
  "/portal/preview/files/sensitive?state=no_factor",
  "/portal/preview/files/sensitive?state=unlocked",
  "/portal/preview/files/sensitive?state=expired",
  "/portal/preview/files/sensitive?state=record_full",
  "/portal/preview/files/sensitive?state=missing",
  "/portal/preview/security/setup",
  "/portal/preview/security/setup?state=nowait",
  "/portal/preview/updates",
  "/portal/preview/updates?ministry=church-wide",
  "/portal/preview/updates?state=empty",
  "/portal/preview/updates/new",
  "/portal/preview/updates/new?state=error",
  "/portal/preview/updates/new?state=done",
  "/portal/preview/updates/new?state=edit",
  "/portal/preview/ministries",
  "/portal/preview/ministries?state=sensitive",
  "/portal/preview/directory",
  "/portal/preview/directory?state=empty",
  "/portal/preview/directory?state=contact",
  "/portal/preview/directory?state=limit",
  "/portal/preview/directory?state=sent",
  // Phase 2
  "/portal/preview/forum",
  "/portal/preview/forum?category=prayer-and-needs",
  "/portal/preview/forum?state=empty",
  "/portal/preview/forum?as=admin",
  "/portal/preview/forum/new?category=prayer-and-needs",
  "/portal/preview/forum/new?category=prayer-and-needs&state=error",
  "/portal/preview/forum/thread",
  "/portal/preview/forum/thread?state=locked",
  "/portal/preview/forum/thread?state=removed",
  "/portal/preview/forum/thread?state=limit",
  "/portal/preview/forum/thread?state=attachments",
  "/portal/preview/plans",
  "/portal/preview/plans?as=lead",
  "/portal/preview/plans?form=none",
  "/portal/preview/admin/offboard",
  "/portal/preview/admin/offboard?state=done",
  "/portal/preview/admin/offboard?state=clear",
  "/portal/preview/admin/offboard?state=retry",
  "/portal/preview/admin/ministries",
  "/portal/preview/admin/ministries?as=content",
  "/portal/preview/admin/folders",
  "/portal/preview/admin/folders?state=off",
  "/portal/preview/admin/sensitive-access",
  "/portal/preview/admin/sensitive-access?folder=00000000-0000-4000-8000-000000000310",
  "/portal/preview/admin/sensitive-access?state=empty",
  "/portal/preview/admin/person",
  "/portal/preview/admin/person?state=none",
  "/portal/preview/admin/person?state=broken",
  "/portal/preview/admin/person?state=missing",
  "/portal/preview/admin/people",
  "/portal/preview/admin/people?state=empty",
  "/portal/preview/account",
  "/portal/preview/account?avatar=none",
  "/portal/preview/calendar/new?as=leadership",
  "/portal/preview/admin/digest",
  "/portal/preview/admin/digest?as=staff",
  "/portal/preview/admin/digest?state=off",
  "/portal/preview/admin/digest?state=done",
  "/portal/preview/admin/digest?state=unfinished",
  "/portal/preview/admin/digest?state=aal1",
  "/portal/preview/admin/digest?state=test",
  "/portal/preview/admin/digest?state=test-unfinished",
  "/portal/preview/admin/digest?state=empty&as=staff",
  // Birthdays
  "/portal/preview/about-you",
  "/portal/preview/about-you?state=no",
  "/portal/preview/about-you?state=yes",
  "/portal/preview/account?feed=on",
  "/portal/preview/account?about=none",
  "/portal/preview/account?alerts=ready",
  "/portal/preview/account?alerts=subscribed",
  "/portal/preview/account?alerts=denied",
  "/portal/preview/account?alerts=guide",
  "/portal/preview/account?alerts=update",
  "/portal/preview/account?alerts=unsupported",
  "/portal/preview/account?alerts=lost",
  "/portal/preview?alerts=card",
  "/portal/preview?alerts=guide",
  "/portal/preview?alerts=lost",
  "/portal/preview?birthday=others",
  "/portal/preview?birthday=mine",
  "/portal/preview/directory?years=1",
  "/portal/preview/admin/person?state=about",
  // Public site: /events with the dev fixtures (PORTAL_PREVIEW_FIXTURES in playwright.config.ts).
  "/events",
];

const WIDTHS = [390, 1440];
/** The admin folders table stacks up to 1280, so check the widths in between where it once overflowed. */
const MID_WIDTHS = [700, 768, 1024, 1280];
const MID_ROUTES = ["/portal/preview/admin/folders", "/portal/preview/admin/folders?state=off"];

type Clip = { text: string; reason: string };

/**
 * Text whose box leaves the viewport horizontally, or leaves an ancestor that
 * clips its overflow. Screen-reader-only text is clipped on purpose and skipped,
 * as is text inside a box collapsed to zero height (hidden, not clipped),
 * as is decoration marked data-clip-ok (aria-hidden separators cut off at a line start).
 * Text above a box's top edge is reported unless the box has been scrolled down
 * past it (scrollTop), and the same for the left edge and scrollLeft: what's
 * scrolled past is a scroll back away; what sits above an unscrolled box isn't.
 * Text below the bottom edge is exempt only in a vertical scroller (overflow-y
 * auto or scroll) inside a dialog or the sidebar (dialog, aside), where the
 * fold is a scroll away by design; anywhere else it's reported.
 */
async function clippedText(page: Page): Promise<Clip[]> {
  return page.evaluate(() => {
    const out: { text: string; reason: string }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const SLACK = 1;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = (node.textContent ?? "").trim();
      const el = node.parentElement;
      if (!text || !el || el.closest(".sr-only, [aria-hidden='true'][data-clip-ok]")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width === 0 || r.height === 0) continue;
        if (r.left < -SLACK || r.right > window.innerWidth + SLACK) {
          out.push({ text: text.slice(0, 60), reason: "outside the viewport" });
          break;
        }
        for (let a: HTMLElement | null = el; a && a !== document.body; a = a.parentElement) {
          const cs = getComputedStyle(a);
          if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
          const box = a.getBoundingClientRect();
          // A box deliberately collapsed with max-height: 0 hides its text outright
          // (the site nav's countdown before scrolling); that's hidden, not clipped.
          // A box that collapses to zero height by accident is still reported.
          if (box.height === 0 && cs.maxHeight === "0px") break;
          const foldOk = (cs.overflowY === "auto" || cs.overflowY === "scroll") && a.closest("dialog, aside") !== null;
          // Content scrolled past the top or the left edge is a scroll back away, so it counts as inside.
          const outside =
            r.left < box.left - a.scrollLeft - SLACK ||
            r.right > box.right + SLACK ||
            r.top < box.top - a.scrollTop - SLACK ||
            (!foldOk && r.bottom > box.bottom + SLACK);
          if (outside) {
            out.push({ text: text.slice(0, 60), reason: `clipped by <${a.tagName.toLowerCase()} class="${a.className}">` });
            break;
          }
        }
      }
    }
    return out;
  });
}

test("the guard itself catches clipped and overflowing text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.setContent(`<body style="margin:0">
    <div style="width:80px;overflow:hidden;white-space:nowrap">A title far too long for its box</div>
    <p style="white-space:nowrap;margin-left:300px">Runs past the right edge of a phone screen</p>
    <div style="max-height:0;overflow:hidden"><span>Collapsed on purpose, so hidden</span></div>
    <div style="height:0;overflow:hidden"><span>Collapsed by accident, so reported</span></div>
    <aside><div style="height:20px;overflow-y:auto"><p style="margin:40px 0 0">Below a sidebar scroll fold, so reachable</p></div></aside>
    <aside><div style="width:80px;overflow-y:auto;white-space:nowrap">Cut sideways in a sidebar scroll box</div></aside>
    <aside><div style="height:20px;overflow-y:auto"><p style="margin:-30px 0 0">Above a sidebar scroll box, never reachable</p></div></aside>
    <div style="height:20px;overflow-y:auto"><p style="margin:40px 0 0">Below a fold outside a dialog or the sidebar</p></div>
    <div style="height:20px;overflow-x:auto"><p style="margin:-30px 0 0">Above a horizontal scroller</p></div>
    <aside><div id="scrolled-down" style="height:20px;overflow-y:auto"><p style="margin:0;line-height:20px;white-space:nowrap">Scrolled past the top, so reachable</p><p style="margin:0;line-height:20px">In view</p></div></aside>
    <div id="scrolled-left" style="width:80px;margin-left:100px;overflow-x:auto"><p style="width:120px;margin:0;font-size:10px;white-space:nowrap">Scrolled left, fine</p></div>
  </body>`);
  await page.evaluate(() => {
    (document.getElementById("scrolled-down") as HTMLElement).scrollTop = 20;
    (document.getElementById("scrolled-left") as HTMLElement).scrollLeft = 40;
  });
  const clips = await clippedText(page);
  expect(clips.map((c) => c.text)).toEqual([
    "A title far too long for its box",
    "Runs past the right edge of a phone screen",
    "Collapsed by accident, so reported",
    "Cut sideways in a sidebar scroll box",
    "Above a sidebar scroll box, never reachable",
    "Below a fold outside a dialog or the sidebar",
    "Above a horizontal scroller",
  ]);
});

for (const width of WIDTHS) {
  for (const route of ROUTES) {
    test(`${route} at ${width}px: no horizontal overflow, no clipped text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response?.status(), `${route} should load`).toBe(200);

      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth, "page must not scroll sideways").toBeLessThanOrEqual(innerWidth);
      expect(await clippedText(page)).toEqual([]);
    });
  }
}

for (const width of MID_WIDTHS) {
  for (const route of MID_ROUTES) {
    test(`${route} at ${width}px: no horizontal overflow, no clipped text`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response?.status(), `${route} should load`).toBe(200);
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth, "page must not scroll sideways").toBeLessThanOrEqual(innerWidth);
      expect(await clippedText(page)).toEqual([]);
    });
  }
}

// About you with Save pressed before a choice: the error shows, nothing overflows or clips.
for (const width of WIDTHS) {
  test(`/portal/preview/about-you error state at ${width}px: no horizontal overflow, no clipped text`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/portal/preview/about-you", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Choose whether to share your birthday.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await clippedText(page)).toEqual([]);
  });
}

// A short desktop window (1440x600): the sidebar's brand and account row are
// pinned, so My account and Sign out are in view with no scrolling; only the
// middle (sections and Follow Kingsway) scrolls, never sideways, and every
// focus ring (2px outline, 2px offset) fits inside that scroll box.
test("the portal sidebar keeps Sign out in view on a short desktop window, with focus rings unclipped", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 600 });
  for (const route of ["/portal/preview", "/portal/preview/forum?as=admin"]) {
    const response = await page.goto(route, { waitUntil: "networkidle" });
    expect(response?.status(), `${route} should load`).toBe(200);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth, "page must not scroll sideways").toBeLessThanOrEqual(innerWidth);
    expect(await clippedText(page)).toEqual([]);

    const aside = page.locator("aside");
    await expect(aside.getByRole("button", { name: /sign out/i })).toBeInViewport({ ratio: 1 });
    await expect(aside.getByRole("link", { name: "My account" })).toBeInViewport({ ratio: 1 });

    const middle = aside.locator(":scope > div.overflow-y-auto");
    const box = await middle.evaluate((m) => ({
      scrolls: m.scrollHeight > m.clientHeight,
      sideways: m.scrollWidth > m.clientWidth,
    }));
    expect(box.scrolls, "the sidebar's middle should scroll in a 600px window").toBe(true);
    expect(box.sideways, "the sidebar must not scroll sideways").toBe(false);

    // Every focusable in the scrolling middle, grown by its 4px ring, fits inside
    // the scroll box's sides; the first and last fit its top and bottom at each end.
    const RING = 4;
    const outside = await middle.evaluate((m, ring) => {
      const bad: string[] = [];
      const all = Array.from(m.querySelectorAll<HTMLElement>("a, button"));
      const name = (el: HTMLElement) => el.textContent || el.getAttribute("aria-label");
      const edge = () => m.getBoundingClientRect();
      for (const el of all) {
        const r = el.getBoundingClientRect();
        if (r.left - ring < edge().left || r.right + ring > edge().right) bad.push(`${name(el)}: side`);
      }
      m.scrollTop = 0;
      const first = all[0].getBoundingClientRect();
      if (first.top - ring < edge().top) bad.push(`${name(all[0])}: top`);
      m.scrollTop = m.scrollHeight;
      const last = all[all.length - 1].getBoundingClientRect();
      if (last.bottom + ring > edge().bottom) bad.push(`${name(all[all.length - 1])}: bottom`);
      return bad;
    }, RING);
    expect(outside).toEqual([]);
  }
});

// WCAG 2.3.3: with reduced motion asked for, scrolling is instant, transitions
// are effectively off and the dialog backdrop is a flat tint.
test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("turns off smooth scroll, transitions and the backdrop blur", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/portal/preview/directory?state=contact", { waitUntil: "networkidle" });
    const motion = await page.evaluate(() => {
      const dialog = document.querySelector("dialog") as HTMLDialogElement;
      const button = document.querySelector("button") as HTMLButtonElement;
      return {
        scroll: getComputedStyle(document.documentElement).scrollBehavior,
        transition: parseFloat(getComputedStyle(button).transitionDuration),
        dialogOpen: dialog.open,
        backdrop: getComputedStyle(dialog, "::backdrop").backdropFilter,
      };
    });
    expect(motion.scroll).toBe("auto");
    expect(motion.transition).toBeLessThan(0.001);
    expect(motion.dialogOpen).toBe(true);
    expect(motion.backdrop).toBe("none");
  });
});

// The 404 has no dark hero, so the site nav's fill layer starts shown and its countdown shows in full.
const navFill = (page: Page) =>
  page.evaluate(() => {
    const fill = document.querySelector("nav.fixed [data-nav-fill]") as HTMLElement;
    const cs = getComputedStyle(fill);
    return `${cs.backgroundColor} at opacity ${cs.opacity}`;
  });
test("the 404 shows a solid nav and an unclipped countdown", async ({ page }) => {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    const response = await page.goto("/this-page-does-not-exist", { waitUntil: "networkidle" });
    expect(response?.status()).toBe(404);
    await expect.poll(() => navFill(page)).toBe("rgba(19, 21, 55, 0.88) at opacity 1");
    await expect.poll(async () => (await clippedText(page)).filter((c) => /Next Service|\d+[dhms]/.test(c.text))).toEqual([]);
  }
});

// Before hydration, or with JavaScript off, the 404's nav must still read:
// the solid background comes from CSS, not from an effect.
test.describe("404 without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the nav is solid navy and its logo and links are visible", async ({ page }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/this-page-does-not-exist");
      const nav = page.locator("nav.fixed");
      expect(await navFill(page)).toBe("rgba(19, 21, 55, 0.88) at opacity 1");
      await expect(nav.getByRole("img", { name: "Kingsway Community Life Centre" })).toBeVisible();
      if (width >= 1024) {
        for (const label of ["About", "Visit", "Watch", "Give", "Connect"]) {
          await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
        }
      } else {
        await expect(nav.getByRole("button", { name: "Open menu" })).toBeVisible();
      }
    }
  });
});

// WCAG 2.4.11: at 390 the fixed tab bar must never cover the focused control.
// Each walk runs from load until focus leaves the document, so every stop is
// checked and a focus trap fails the test instead of passing quietly.
// Each route keeps a floor of about half the stops counted on Dec 14, 2026, so a
// preview that loses its forms fails instead of passing on one link.
const TAB_WALKS: [route: string, minStops: number][] = [
  ["/portal/preview/directory", 5],
  ["/portal/preview/forum", 10],
  ["/portal/preview/forum/thread?state=attachments", 5],
  ["/portal/preview/forum/thread?as=admin", 12],
  ["/portal/preview/forum/new", 7],
  ["/portal/preview/plans", 5],
  ["/portal/preview/plans?as=lead", 7],
  ["/portal/preview/admin/offboard?state=confirm", 7],
  ["/portal/preview/admin/offboard?state=done", 7],
  ["/portal/preview/admin/offboard?state=retry", 7],
  ["/portal/preview/admin/offboard?state=unknown", 7],
  ["/portal/preview/admin/offboard?state=clear", 7],
  ["/portal/preview/admin/ministries", 24],
  ["/portal/preview/account", 9],
  ["/portal/preview/admin/person", 4],
  ["/portal/preview/admin/digest", 8],
  ["/portal/preview/files/sensitive", 2],
  ["/portal/preview/files/sensitive?state=unlocked", 4],
  ["/portal/preview/admin/sensitive-access", 4],
];
const MAX_STOPS = 300;

for (const [route, minStops] of TAB_WALKS) {
  test(`tabbing through ${route} at 390 never hides focus under the tab bar`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route, { waitUntil: "networkidle" });
    let checked = 0;
    let left = false;
    for (let i = 0; i < MAX_STOPS; i++) {
      await page.keyboard.press("Tab");
      // Wait for any focus scroll (smooth scrolling) to settle.
      await page.waitForFunction(
        () =>
          new Promise((done) => {
            let last = scrollY;
            let still = 0;
            const tick = () => {
              if (scrollY === last) still++;
              else [still, last] = [0, scrollY];
              if (still > 5) done(true);
              else requestAnimationFrame(tick);
            };
            tick();
          }),
      );
      const focus = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return { left: true } as const;
        if (!el.closest("#portal-content")) return null;
        const bar = document.querySelector("nav[aria-label='Portal'].fixed") as HTMLElement;
        return { left: false, name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim(), bottom: el.getBoundingClientRect().bottom, barTop: bar.getBoundingClientRect().top } as const;
      });
      if (focus?.left) {
        left = i > 0;
        break;
      }
      if (!focus) continue;
      checked++;
      // 16px clear of the bar, matching BAR_CLEARANCE and the scroll padding (WCAG 2.4.11).
      expect(focus.bottom, `"${focus.name}" must clear the tab bar by 16px`).toBeLessThanOrEqual(focus.barTop - 16);
    }
    expect(left, "focus must leave the document (no trap)").toBe(true);
    expect(checked, `${route} should offer at least ${minStops} focus stops`).toBeGreaterThanOrEqual(minStops);
  });
}

// The More sheet at 390: open, nothing clipped or overflowing, Escape closes it.
test("the More sheet opens at 390 with nothing clipped, and Escape closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/portal/preview/forum?as=admin", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("region", { name: "More sections" });
  await expect(sheet).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await clippedText(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More" })).toBeFocused();
});

// The picture crop step at both widths: open on a placeholder, nothing clipped
// or overflowing, the photo takes focus, arrow keys work, Escape closes it and
// focus returns to the picture button.
for (const width of WIDTHS) {
  test(`the picture crop dialog at ${width}px: nothing clipped, keyboard works, Escape closes it`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/portal/preview/account?state=crop", { waitUntil: "networkidle" });
    const dialog = page.getByRole("dialog", { name: "Crop your picture" });
    await expect(dialog).toBeVisible();
    const stage = dialog.getByRole("group", { name: "Photo position" });
    await expect(stage).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await clippedText(page)).toEqual([]);
    const zoom = dialog.getByLabel("Zoom");
    await zoom.focus();
    await page.keyboard.press("ArrowRight");
    await expect(zoom).not.toHaveAttribute("aria-valuetext", "100%");
    await stage.focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Replace picture" })).toBeFocused();
  });
}

// Tapping the dimmed scrim behind the More sheet closes it.
test("tapping the More sheet scrim closes it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/portal/preview/forum?as=admin", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("region", { name: "More sections" });
  await expect(sheet).toBeVisible();
  const url = page.url();
  // Top of the screen, well clear of the sheet and the tab bar. Clicking the
  // backdrop itself fails if anything else (a header link) sits on top of it.
  await page.locator("[data-more-backdrop]").click({ position: { x: 195, y: 60 } });
  await expect(sheet).toHaveCount(0);
  expect(page.url()).toBe(url);
  await expect(page.getByRole("button", { name: "More" })).toBeFocused();
});

// Church Center's giving modal belongs to the public site; portal pages never fetch it.
test("only public pages load the Church Center giving script", async ({ page }) => {
  const fetched: string[] = [];
  await page.route("https://js.churchcenter.com/**", (route) => {
    fetched.push(new URL(page.url()).pathname);
    return route.fulfill({ contentType: "text/javascript", body: "" });
  });
  for (const path of ["/portal/preview", "/portal/preview/directory", "/portal/sign-in"]) {
    await page.goto(path, { waitUntil: "networkidle" });
  }
  expect(fetched, "portal pages fetched the Church Center script").toEqual([]);
  await page.goto("/give", { waitUntil: "networkidle" });
  expect(fetched).toEqual(["/give"]);
});
