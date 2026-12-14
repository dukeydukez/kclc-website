import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Portal copy uses the curly apostrophe (’). A straight one between letters,
// or after a plural ("leads' "), on a line that isn't a comment, is copy that
// slipped through. Tests are skipped; they quote the copy they check.
const ROOTS = ["src/app/portal", "src/components/portal", "src/lib/portal", "src/app/api/portal"];
const STRAIGHT = /[A-Za-z0-9.!?})]'[A-Za-z]|[a-z]s' /;
const COMMENT = /^\s*(\/\/|\*|\/\*|\{\/\*)/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("portal copy", () => {
  it("uses curly apostrophes", () => {
    const hits = ROOTS.flatMap(sources).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .flatMap((line, i) => (!COMMENT.test(line) && STRAIGHT.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
