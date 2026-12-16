import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Sensitive folders: the weekly digest email must never carry a file or folder
// name, so no digest source may read the files or folders tables or link a file.
const DIR = path.resolve(__dirname);
const FORBIDDEN = [/["'`]files["'`]/, /["'`]folders["'`]/, /files\//];

describe("digest leaves files out", () => {
  it("guard: no digest source references files, folders or files/", () => {
    const sources = readdirSync(DIR).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"));
    expect(sources.length).toBeGreaterThan(0);
    for (const name of sources) {
      const text = readFileSync(path.join(DIR, name), "utf8");
      for (const pattern of FORBIDDEN) expect({ name, hit: pattern.test(text) }).toEqual({ name, hit: false });
    }
  });
});
