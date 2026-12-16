import { describe, expect, it } from "vitest";
import { SECTIONS, SEEN_SECTIONS } from "./sections";

// Sensitive folders: file and folder names must never reach What's new, so
// neither list may grow a files or folders section.
describe("What's new leaves files out", () => {
  it("guard: SECTIONS and SEEN_SECTIONS contain no files or folders", () => {
    for (const list of [SECTIONS, SEEN_SECTIONS] as readonly (readonly string[])[]) {
      expect(list).not.toContain("files");
      expect(list).not.toContain("folders");
    }
  });
});
