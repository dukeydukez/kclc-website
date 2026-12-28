import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Every portal file that can write must know when the portal is a read-only view:
// it reads `readOnly` from useViewAs() and disables or hides its write controls.
// The proxy and the database refuse the write anyway; this keeps the screen from
// offering what it can't do.
//
// A write surface is a non-test .ts/.tsx file under src/components/portal, or a
// "use client" file under src/app/portal, that value-imports either
//   - a server action: any module under src/lib/portal that starts with "use server"
//     (the */actions modules plus content-actions, digest-actions, unlock, attachments,
//     offboard), or
//   - the browser Supabase client (@/lib/portal/supabase/browser): storage uploads and MFA.

const SRC = path.resolve(__dirname, "../../..");
const LIB = path.join(SRC, "lib/portal");
const BROWSER_CLIENT = "@/lib/portal/supabase/browser";

/** Path relative to src/, or a directory prefix ending in "/", with why it may skip useViewAs. */
const ALLOWED: Record<string, string> = {
  "components/portal/SignOutButton.tsx": "sign-out stays allowed while viewing; it ends the view",
  "components/portal/PortalFrame.tsx": "provides the view-as context itself and reads viewer.viewAs directly",
  "components/portal/view-as/": "the view-as controls (Exit, Switch person) are the one allowed write",
  "components/portal/auth/": "signed-out screens (sign in, sign up, reset, pending): never reached while viewing",
  "components/portal/TotpSetup.tsx": "two-step setup: its page shows the hidden notice while viewing",
  "components/portal/TotpVerify.tsx": "two-step verify: its page shows the hidden notice while viewing",
  "components/portal/TotpCodeForm.tsx": "two-step code form: only on the hidden security pages",
  "components/portal/admin/MinistriesScreen.tsx":
    "server component; its one write control is ActionButton, which disables itself while viewing",
  "components/portal/admin/PersonAccountActions.tsx":
    "passes resetTwoFactor to ActionButton, which disables itself while viewing; it reads only firstName for its note",
  "components/portal/push/usePushDevice.ts":
    "hook behind PushOptInCard and PushSettingsSection, both render nothing while viewing; PushDeviceCheck is not mounted while viewing",
};

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

const isSource = (f: string) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f);
const rel = (f: string) => path.relative(SRC, f).split(path.sep).join("/");
const isClient = (source: string) => /^\s*["']use client["']/.test(source);

const serverModules = new Set(
  walk(LIB)
    .filter(isSource)
    .filter((f) => /^\s*["']use server["']/.test(readFileSync(f, "utf8")))
    .map((f) => `@/${rel(f).replace(/\.tsx?$/, "")}`),
);

const files = [
  ...walk(path.join(SRC, "components/portal")).filter(isSource).map((f) => ({ rel: rel(f), source: readFileSync(f, "utf8") })),
  ...walk(path.join(SRC, "app/portal"))
    .filter(isSource)
    .map((f) => ({ rel: rel(f), source: readFileSync(f, "utf8") }))
    .filter((f) => isClient(f.source)),
];

// Value imports only: `import type { ... }` never reaches the action.
const valueImports = (source: string) =>
  [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["'](@\/lib\/portal\/[^"']+)["']/gm)].map((m) => m[1]);

const writes = (source: string) => valueImports(source).some((m) => serverModules.has(m) || m === BROWSER_CLIENT);

const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** Destructures readOnly from useViewAs() and then uses it somewhere else in the file. */
const readsReadOnly = (source: string) => {
  const code = withoutComments(source);
  if (!/const\s*\{[^}]*\breadOnly\b[^}]*\}\s*=\s*useViewAs\(\)/.test(code)) return false;
  return (code.match(/\breadOnly\b/g) ?? []).length >= 2;
};

const allowed = (path: string) => Object.keys(ALLOWED).some((k) => (k.endsWith("/") ? path.startsWith(k) : path === k));

describe("write surfaces", () => {
  it("finds the server action modules", () => {
    expect(serverModules.has("@/lib/portal/files/actions")).toBe(true);
    expect(serverModules.has("@/lib/portal/files/unlock")).toBe(true);
  });

  it("scans .ts hooks and app/portal client files too", () => {
    expect(files.some((f) => f.rel === "components/portal/push/usePushDevice.ts")).toBe(true);
    expect(files.some((f) => f.rel.startsWith("app/portal/"))).toBe(true);
  });

  it("every portal file that can write reads readOnly from useViewAs()", () => {
    const writers = files.filter((f) => writes(f.source));
    expect(writers.length).toBeGreaterThan(20);
    const missing = writers.filter((f) => !allowed(f.rel) && !readsReadOnly(f.source)).map((f) => f.rel);
    expect(missing).toEqual([]);
  });

  it("counts only a readOnly that is read, not a bare call or a comment", () => {
    expect(readsReadOnly("useViewAs();")).toBe(false);
    expect(readsReadOnly("// const { readOnly } = useViewAs();")).toBe(false);
    expect(readsReadOnly("const { readOnly } = useViewAs();")).toBe(false);
    expect(readsReadOnly("const { readOnly, firstName } = useViewAs();\n<button disabled={readOnly} />")).toBe(true);
  });

  it("every allow-list entry has a reason", () => {
    for (const reason of Object.values(ALLOWED)) expect(reason.length).toBeGreaterThan(10);
  });
});
