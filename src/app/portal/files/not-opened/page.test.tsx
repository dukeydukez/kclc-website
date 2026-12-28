// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getPortalViewer = vi.fn();
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound }));

const { default: Page } = await import("./page");

const viewing = { uid: "p", realUid: "a", viewingAs: { id: "p", firstName: "Celine" } };
const open = async (why?: string) => render(await Page({ searchParams: Promise.resolve(why ? { why } : {}) }));

beforeEach(() => {
  vi.clearAllMocks();
  getPortalViewer.mockResolvedValue(viewing);
});
afterEach(cleanup);

describe("/portal/files/not-opened", () => {
  it("says a sensitive file stays closed, with the way back to Files", async () => {
    await open("sensitive");
    expect(screen.getByRole("heading", { name: "This file didn’t open", level: 1 })).toBeTruthy();
    expect(screen.getByText("This folder is sensitive. Its files stay closed while viewing.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to Files" }).getAttribute("href")).toBe("/portal/files");
  });

  it("shows fixed copy for an unknown reason, never the URL's text", async () => {
    const { container } = await open("<b>zzqx</b>");
    expect(screen.getByText("We couldn’t find that file.")).toBeTruthy();
    expect(container.textContent).not.toContain("zzqx");
  });

  it("is not found outside view-as", async () => {
    getPortalViewer.mockResolvedValue({ uid: "a", realUid: "a", viewingAs: null });
    await expect(open("sensitive")).rejects.toThrow("NEXT_NOT_FOUND");
    getPortalViewer.mockResolvedValue(null);
    await expect(open("sensitive")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("uses the portal's serif page title and no eyebrow", async () => {
    const { container } = await open("sensitive");
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.className).toContain("font-[family-name:var(--font-display)]");
    expect(h1.className).not.toMatch(/\bfont-bold\b/);
    expect(container.textContent).not.toMatch(/read-only/i);
  });

  it("doesn't tell the admin to download from a page with no download", async () => {
    await open("preview");
    expect(screen.getByText("This file can’t be previewed.")).toBeTruthy();
  });
});
