import { describe, expect, it } from "vitest";
import { AVATAR_COPY } from "./copy";

describe("AVATAR_COPY.consent", () => {
  it("names the person by first name, past an honorific", () => {
    expect(AVATAR_COPY.consent("Jordan Clarke")).toBe(
      "Add a picture only with Jordan’s OK. It should be a clear photo of them: no children, no group shots, no logos.",
    );
    expect(AVATAR_COPY.consent("Rev. Marcus Reid")).toMatch(/^Add a picture only with Marcus’s OK\./);
  });

  it("keeps a hyphenated first name whole", () => {
    expect(AVATAR_COPY.consent("Jean-Luc Moreau")).toMatch(/^Add a picture only with Jean‑Luc’s OK\./);
  });

  it("falls back to this person's when there's no usable first name", () => {
    for (const name of ["", "  ", "Smith, Keisha"]) {
      expect(AVATAR_COPY.consent(name)).toMatch(/^Add a picture only with this person’s OK\./);
    }
  });
});
