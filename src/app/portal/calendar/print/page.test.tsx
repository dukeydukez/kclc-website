// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadMonthExport = vi.fn();
vi.mock("@/lib/portal/calendar/load", () => ({ loadMonthExport: (...args: unknown[]) => loadMonthExport(...args) }));
vi.mock("./print.css", () => ({}));
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});
const notFound = vi.fn(() => {
  throw new Error("not-found");
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to), notFound: () => notFound() }));

const { default: Page, generateMetadata } = await import("./page");
const EMPTY = { month: "2027-01", label: "January 2027", weeks: [], events: [], birthdays: [], filterLabels: [] };
const run = async (params: Record<string, string | string[]>) => render(await Page({ searchParams: Promise.resolve(params) }));

afterEach(cleanup);
beforeEach(() => {
  loadMonthExport.mockReset();
  redirect.mockClear();
  notFound.mockClear();
});

describe("/portal/calendar/print", () => {
  it("prints the asked-for month with the screen's filters", async () => {
    loadMonthExport.mockResolvedValue({ kind: "ok", data: EMPTY });
    await run({ month: "2027-01", team: "media", view: "agenda" });
    expect(loadMonthExport).toHaveBeenCalledWith("2027-01", { supportTeam: "media" }, expect.any(Date));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("January 2027");
    // Back to the same view, with the same filters.
    expect(screen.getByRole("link", { name: "Back to calendar" }).getAttribute("href")).toBe("/portal/calendar?view=agenda&month=2027-01&team=media");
  });

  it("titles the page (and the saved PDF) with the month", async () => {
    const meta = await generateMetadata({ searchParams: Promise.resolve({ month: "2027-01" }) });
    expect(meta.title).toEqual({ absolute: "KCLC Staff Calendar, January 2027" });
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it("is a 404 for a malformed month", async () => {
    await expect(run({ month: "2027-13" })).rejects.toThrow("not-found");
    expect(loadMonthExport).not.toHaveBeenCalled();
  });

  it("sends someone signed out to sign in, then back here", async () => {
    loadMonthExport.mockResolvedValue({ kind: "signed_out" });
    await expect(run({ month: "2027-01", team: "media", view: "month" })).rejects.toThrow(
      `redirect:/portal/sign-in?next=${encodeURIComponent("/portal/calendar/print?view=month&month=2027-01&team=media")}`,
    );
  });

  it("says so when the month can't be read", async () => {
    loadMonthExport.mockResolvedValue({ kind: "error" });
    await run({ month: "2027-01" });
    expect(screen.getByRole("alert").textContent).toMatch(/couldn’t load this month/);
  });
});
