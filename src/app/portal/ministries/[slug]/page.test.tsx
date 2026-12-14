import { describe, expect, it, vi } from "vitest";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({ notFound, redirect }));
const loadMinistry = vi.fn();
vi.mock("@/lib/portal/updates/load", () => ({ loadMinistry: (...a: unknown[]) => loadMinistry(...a) }));
vi.mock("@/components/portal/updates/MinistryScreen", () => ({ MinistryScreen: () => null }));

const { default: MinistryPage } = await import("./page");
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

describe("/portal/ministries/[slug]", () => {
  it("404s when the ministry is unknown or hidden from the viewer", async () => {
    loadMinistry.mockResolvedValue({ kind: "not_found" });
    await expect(MinistryPage(params("choir"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("sends a signed-out person to sign in", async () => {
    loadMinistry.mockResolvedValue({ kind: "signed_out" });
    await expect(MinistryPage(params("youth"))).rejects.toThrow("NEXT_REDIRECT /portal/sign-in?next=%2Fportal%2Fministries%2Fyouth");
  });

  it("renders the page for a visible ministry", async () => {
    loadMinistry.mockResolvedValue({ kind: "ok", data: {} });
    await expect(MinistryPage(params("youth"))).resolves.toBeTruthy();
  });
});
