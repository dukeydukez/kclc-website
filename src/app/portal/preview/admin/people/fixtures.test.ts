import { describe, expect, it } from "vitest";
import { previewDirectory } from "../../directory/fixtures";
import { PREVIEW_PEOPLE } from "./fixtures";

describe("People preview fixtures", () => {
  const cards = new Map(previewDirectory().cards.map((c) => [c.id, c]));

  it("keeps a suspended row, so the Reinstate control has a capture", () => {
    expect(PREVIEW_PEOPLE.some((p) => p.status === "suspended")).toBe(true);
  });

  it("never shows a suspended person in the directory preview, as the real loader drops them", () => {
    for (const p of PREVIEW_PEOPLE.filter((x) => x.status !== "approved")) {
      expect(cards.has(p.id), p.fullName).toBe(false);
    }
  });

  it("agrees with the directory preview on everyone they share", () => {
    for (const p of PREVIEW_PEOPLE.filter((x) => cards.has(x.id))) {
      const card = cards.get(p.id)!;
      expect(p.status, p.fullName).toBe("approved");
      expect(p.fullName).toBe(card.name);
      expect(p.roleTitle ?? "").toBe(card.roleTitle);
    }
  });
});
