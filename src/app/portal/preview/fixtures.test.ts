import { describe, expect, it } from "vitest";
import { CHANGES } from "@/lib/portal/changes/entries";
import { previewHome } from "./fixtures";

describe("preview home fixture", () => {
  it("shows the newest real change on the Portal row, so the card matches the page", () => {
    expect(previewHome("full", "portal").whatsNew?.latestChange?.title).toBe(CHANGES[0].title);
    expect(previewHome("full", "overflow").whatsNew?.latestChange?.title).toBe(CHANGES[0].title);
  });
});
