import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { previewDirectory } from "./directory/fixtures";
import { previewHome } from "./fixtures";
import { PREVIEW_VIEWER } from "./viewer";

const ROOT = path.resolve(__dirname);
const pages = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? pages(full) : name === "page.tsx" ? [full] : [];
  });

describe("one preview viewer", () => {
  it("home greets the viewer the directory marks as you", () => {
    const directory = previewDirectory();
    const me = directory.cards.find((c) => c.id === directory.viewerId);
    expect(me?.name).toBe(PREVIEW_VIEWER.fullName);
    expect(me?.roleTitle).toBe(PREVIEW_VIEWER.roleTitle);
    expect(previewHome("full").greeting).toContain(PREVIEW_VIEWER.fullName.split(" ")[0]);
  });

  // The ?as=leadership folder variant is the one deliberate exception: it previews another viewer.
  it.each(pages(ROOT).filter((f) => !f.includes(`files${path.sep}folder`)).map((f) => [path.relative(ROOT, f), f]))(
    "%s takes the shell's Admin tab from the shared viewer",
    (_name, file) => {
      const src = readFileSync(file, "utf8");
      if (!src.includes("<PortalShell")) return;
      expect(src).toMatch(/<PortalShell isAdmin=\{PREVIEW_VIEWER\.isAdmin\}/);
    },
  );
});
