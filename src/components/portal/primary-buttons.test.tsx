// @vitest-environment jsdom
// One primary on light surfaces: the portal's navy button. Gold fills belong on navy.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarFeedSection } from "./account/CalendarFeedSection";
import { TotpCodeForm } from "./TotpCodeForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/portal/account/actions", () => ({ rotateCalendarFeedToken: vi.fn(), setFeedMinistries: vi.fn() }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: vi.fn() }));

afterEach(cleanup);

const isNavyPrimary = (el: HTMLElement) => {
  expect(el.className).toMatch(/\bbg-navy\b/);
  expect(el.className).toMatch(/\btext-white\b/);
  expect(el.className).not.toMatch(/\bbg-gold\b/);
  expect(el.className).toMatch(/\bmin-h-11\b/);
};

describe("primary buttons on light surfaces", () => {
  it("Create my calendar link is the navy primary", () => {
    render(<CalendarFeedSection hasFeed={false} ministries={[]} selected={[]} />);
    isNavyPrimary(screen.getByRole("button", { name: "Create my calendar link" }));
  });

  it("the two-step code button is the navy primary", () => {
    render(<TotpCodeForm factorId="f1" next="/portal" submitLabel="Verify" />);
    const button = screen.getByRole("button", { name: "Verify" });
    isNavyPrimary(button);
    // One text size only: buttonClass sets text-sm, so a second size would fight it.
    expect(button.className).toMatch(/\btext-sm\b/);
    expect(button.className).not.toMatch(/\btext-base\b/);
  });
});
