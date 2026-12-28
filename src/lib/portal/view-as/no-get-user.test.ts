import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// While viewing as someone, auth.getUser() still names the real admin. Every
// portal file reads the person through getPortalViewer() instead; only these
// may ask auth who is signed in. src/proxy.ts is outside the roots and allowed.
const ROOT = process.cwd();
const ROOTS = ["src/lib/portal", "src/app/portal", "src/app/api/portal"];
const ALLOWED = ["src/lib/portal/auth/actions.ts", "src/lib/portal/files/unlock.ts", "src/lib/portal/view-as/viewer.ts"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("auth reads", () => {
  it("only the allow-list calls auth.getUser or auth.getClaims", () => {
    const callers = ROOTS.flatMap((r) => sources(join(ROOT, r)))
      .filter((file) => /auth\.(getUser|getClaims)\(/.test(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file).split("\\").join("/"))
      .sort();
    expect(callers).toEqual(ALLOWED);
  });
});
