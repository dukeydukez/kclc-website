import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Sensitive folders: portal search must never return a file or folder name.
// It reads only through search_portal, which covers updates, calendar and forum.
const SOURCE = readFileSync(path.resolve(__dirname, "load.ts"), "utf8");

describe("search leaves files out", () => {
  it("guard: load.ts calls only search_portal and reads no table", () => {
    const rpcs = [...SOURCE.matchAll(/\.rpc\(\s*["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
    expect(rpcs).toEqual(["search_portal"]);
    expect(SOURCE).not.toMatch(/\.from\(/);
  });
});
