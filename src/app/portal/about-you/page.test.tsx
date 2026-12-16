// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyDetailsLoad } from "@/lib/portal/birthdays/load";

const connection = vi.fn(async () => {});
let loaded: MyDetailsLoad = {
  kind: "ok",
  fullName: "Grace Adeyemi",
  details: { preferredName: null, month: null, day: null, year: null, answered: false },
};

vi.mock("next/server", () => ({ connection }));
vi.mock("server-only", () => ({}));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("next/image", async () => {
  const { createElement } = await import("react");
  return { default: ({ priority: _p, ...rest }: { alt: string; priority?: boolean }) => createElement("img", rest) };
});
vi.mock("@/lib/portal/birthdays/load", () => ({ loadMyDetails: async () => loaded }));
vi.mock("@/lib/portal/birthdays/actions", () => ({ saveMyDetails: vi.fn() }));
vi.mock("@/lib/portal/auth/actions", () => ({ signOut: vi.fn() }));

const { default: AboutYouPage } = await import("./page");

afterEach(cleanup);

const renderPage = async (params: Record<string, string> = {}) =>
  render(await AboutYouPage({ searchParams: Promise.resolve(params) }));

describe("/portal/about-you", () => {
  it("renders per request, with the form, the copy and a way to sign out", async () => {
    await renderPage({ next: "/portal/plans" });
    expect(connection).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("About you");
    expect(screen.getByLabelText(/What should we call you\?/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByText(/^So we can greet you the way the church does, and remember your day\./).textContent).toContain("change your answers any time on My account");
    expect((document.querySelector('input[name="next"]') as HTMLInputElement).value).toBe("/portal/plans");
  });

  it("passes an off-site next as /portal", async () => {
    await renderPage({ next: "https://evil.com" });
    expect((document.querySelector('input[name="next"]') as HTMLInputElement).value).toBe("/portal");
  });

  it("shows an alert, and still a sign-out, when the details can't load", async () => {
    loaded = { kind: "error" };
    await renderPage();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByLabelText(/What should we call you\?/)).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("shows the session-ended alert when signed out", async () => {
    loaded = { kind: "signed_out" };
    await renderPage();
    expect(screen.getByRole("alert").textContent).toMatch(/session has ended/);
  });
});
