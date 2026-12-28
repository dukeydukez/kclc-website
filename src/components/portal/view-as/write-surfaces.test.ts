import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Every client component that can reach a server action must know when the
// portal is a read-only view: it calls useViewAs( and disables or hides its
// write controls. The proxy and the database refuse the write anyway; this
// keeps the screen from offering what it can't do. "Server action" means any
// module under src/lib/portal that starts with "use server" (the */actions
// modules plus content-actions, digest-actions, unlock, attachments, offboard).

const ROOT = path.resolve(__dirname, "..");
const LIB = path.resolve(__dirname, "../../../lib/portal");

/** Path (relative to src/components/portal) or directory prefix ending in "/", with why it may skip useViewAs. */
const ALLOWED: Record<string, string> = {
  "SignOutButton.tsx": "sign-out stays allowed while viewing; it ends the view",
  "PortalFrame.tsx": "provides the view-as context itself and reads viewer.viewAs directly",
  "view-as/": "the view-as controls (Exit, Switch person) are the one allowed write",
  "auth/": "signed-out screens (sign in, sign up, reset, pending): never reached while viewing",
  "TotpSetup.tsx": "two-step setup: its page shows the hidden notice while viewing",
  "TotpVerify.tsx": "two-step verify: its page shows the hidden notice while viewing",
  "TotpCodeForm.tsx": "two-step code form: only on the hidden security pages",
  "admin/MinistriesScreen.tsx": "server component; its one write control is ActionButton, which disables itself while viewing",
};

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

const serverModules = new Set(
  walk(LIB)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .filter((f) => /^\s*["']use server["']/.test(readFileSync(f, "utf8")))
    .map((f) => `@/lib/portal/${path.relative(LIB, f).replace(/\.tsx?$/, "").split(path.sep).join("/")}`),
);

const components = walk(ROOT)
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .map((f) => ({ rel: path.relative(ROOT, f).split(path.sep).join("/"), source: readFileSync(f, "utf8") }));

// Value imports only: `import type { ... }` never reaches the action.
const importsAction = (source: string) =>
  [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["'](@\/lib\/portal\/[^"']+)["']/gm)].some((m) => serverModules.has(m[1]));

const allowed = (rel: string) => Object.keys(ALLOWED).some((k) => (k.endsWith("/") ? rel.startsWith(k) : rel === k));

describe("write surfaces", () => {
  it("finds the server action modules", () => {
    expect(serverModules.has("@/lib/portal/files/actions")).toBe(true);
    expect(serverModules.has("@/lib/portal/files/unlock")).toBe(true);
  });

  it("every client component that imports a portal action respects read-only", () => {
    const writers = components.filter((c) => importsAction(c.source));
    expect(writers.length).toBeGreaterThan(20);
    const missing = writers.filter((c) => !allowed(c.rel) && !c.source.includes("useViewAs(")).map((c) => c.rel);
    expect(missing).toEqual([]);
  });

  it("every allow-list entry has a reason", () => {
    for (const reason of Object.values(ALLOWED)) expect(reason.length).toBeGreaterThan(10);
  });
});
