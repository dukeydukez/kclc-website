import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// One <main> per page. Signed-in screens get it from PortalShell and bare auth
// screens from AuthCard; the root layout skips its own on /portal.
const ROOTS = ["src/app/portal", "src/components/portal"];
const ALLOWED = new Set([
  "src/components/portal/PortalShell.tsx",
  "src/components/portal/AuthCard.tsx",
  // The 404 page: a <main> only on /portal, where no shell wraps it.
  "src/app/not-found.tsx",
]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [full] : [];
  });
}

describe("portal landmarks", () => {
  it("renders <main> only from the shell and the auth card", () => {
    const offenders = ROOTS.flatMap(sources).filter((f) => !ALLOWED.has(f) && /<main[\s>]/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});

describe("portal page column", () => {
  it("builds every screen's outer column from pageClass, so the left edge never moves", () => {
    const offenders = ROOTS.flatMap(sources).filter(
      (f) => f !== "src/components/portal/ui.tsx" && /className="mx-auto max-w-/.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
