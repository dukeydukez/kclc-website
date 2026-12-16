import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";

// Birthdays are never events: the public events code must not reach the
// birthday module or the birthday columns. The words are split so this file
// doesn't match itself.
const ROOTS = ["src/lib/events", "src/app/events"];
const FORBIDDEN = [["portal", "birthdays"].join("/"), ["birthday", "month"].join("_")];
const SELF = basename(import.meta.url.replace(/^file:\/\//, ""));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && name !== SELF ? [path] : [];
  });
}

describe("public events code", () => {
  it("guard: nothing under src/lib/events or src/app/events references birthdays", () => {
    const files = ROOTS.flatMap(sources);
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((f) => FORBIDDEN.some((word) => readFileSync(f, "utf8").includes(word)));
    expect(offenders).toEqual([]);
  });
});
