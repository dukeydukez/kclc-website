// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/portal" }));
vi.mock("@/lib/portal/auth/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/portal/shell/actions", () => ({ shellAccess: async () => ({ admin: false, plans: false }) }));

const { BetaBadge } = await import("./BetaBadge");
const { PortalShell } = await import("./PortalShell");
const { AuthCard } = await import("./AuthCard");
const { PORTAL_IS_BETA } = await import("@/lib/portal/beta");

afterEach(cleanup);

describe("BetaBadge", () => {
  it("reads as Beta", () => {
    render(<BetaBadge tone="navy" show />);
    expect(screen.getByText("Beta")).toBeTruthy();
  });

  it("renders nothing when the portal is out of beta", () => {
    const { container } = render(<BetaBadge tone="light" show={false} />);
    expect(container.textContent).toBe("");
  });

  // These follow the flag, so turning beta off at launch needs no test edits.
  it("follows the flag in the shell wordmark (sidebar and mobile header)", () => {
    render(<PortalShell isAdmin={false}><p>Body</p></PortalShell>);
    expect(screen.queryAllByText("Beta").length >= 2).toBe(PORTAL_IS_BETA);
  });

  it("follows the flag on the sign-in card", () => {
    render(<AuthCard title="Sign in">form</AuthCard>);
    const label = screen.getByText(/Staff Portal/).textContent?.replace(/\s+/g, " ").trim();
    expect(label).toBe(PORTAL_IS_BETA ? "Staff Portal Beta" : "Staff Portal");
  });
});
