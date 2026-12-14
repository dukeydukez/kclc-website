import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { previewDirectory } from "./directory/fixtures";
import { previewHome } from "./fixtures";
import { PREVIEW_VIEWER, forumShell } from "./viewer";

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

  const FOLDER = `files${path.sep}folder`;
  const FORUM = `forum${path.sep}`;
  const shells = pages(ROOT)
    .filter((f) => readFileSync(f, "utf8").includes("<PortalShell"))
    .map((f) => [path.relative(ROOT, f), f]);

  // Two deliberate exceptions, each checked on its own below: the ?as=leadership
  // folder variant, and the forum, which previews a staff member unless ?as=admin.
  it.each(shells.filter(([name]) => !name.startsWith(FOLDER) && !name.startsWith(FORUM)))(
    "%s takes the shell's Admin and Plans tabs from the shared viewer",
    (_name, file) => {
      expect(readFileSync(file, "utf8")).toMatch(/<PortalShell isAdmin=\{PREVIEW_VIEWER\.isAdmin\} plans=\{PREVIEW_VIEWER\.plans\}/);
    },
  );

  it.each(shells.filter(([name]) => name.startsWith(FORUM)))("%s takes its shell from forumShell", (_name, file) => {
    expect(readFileSync(file, "utf8")).toMatch(/<PortalShell \{\.\.\.forumShell\(admin\)\}/);
  });

  it("the folder preview shows Plans for both its viewers", () => {
    const src = readFileSync(path.join(ROOT, "files", "folder", "page.tsx"), "utf8");
    expect(src).toMatch(/<PortalShell isAdmin=\{viewer === "admin"\} plans /);
  });

  it("the forum previews a staff member's nav unless ?as=admin", () => {
    expect(forumShell(false)).toEqual({ isAdmin: false, plans: false });
    expect(forumShell(true)).toEqual({ isAdmin: PREVIEW_VIEWER.isAdmin, plans: PREVIEW_VIEWER.plans });
  });
});
