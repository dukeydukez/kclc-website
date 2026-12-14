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
  it("is on until v1 launches", () => {
    expect(PORTAL_IS_BETA).toBe(true);
  });

  it("reads as Beta", () => {
    render(<BetaBadge tone="navy" />);
    expect(screen.getByText("Beta")).toBeTruthy();
  });

  it("renders nothing when the portal is out of beta", () => {
    const { container } = render(<BetaBadge tone="light" show={false} />);
    expect(container.textContent).toBe("");
  });

  it("sits next to Staff Portal in the shell wordmark (sidebar and mobile header)", () => {
    render(<PortalShell isAdmin={false}><p>Body</p></PortalShell>);
    expect(screen.getAllByText("Beta").length).toBeGreaterThanOrEqual(2);
  });

  it("shows on the sign-in card", () => {
    render(<AuthCard title="Sign in">form</AuthCard>);
    expect(screen.getByText("Beta")).toBeTruthy();
    expect(screen.getByText(/Staff Portal/).textContent?.replace(/\s+/g, " ").trim()).toBe("Staff Portal Beta");
  });
});
