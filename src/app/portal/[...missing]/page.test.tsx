import { describe, expect, it, vi } from "vitest";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound }));

const { default: MissingPortalPage } = await import("./page");

describe("/portal/[...missing]", () => {
  it("sends any unknown portal path to the portal's own not-found page", () => {
    expect(() => MissingPortalPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
