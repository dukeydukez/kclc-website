// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/portal";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
vi.mock("@/lib/portal/auth/actions", () => ({ signOut: vi.fn() }));
const adminAccess = vi.fn(async () => false);
vi.mock("@/lib/portal/shell/actions", () => ({ adminAccess: () => adminAccess() }));

const { PortalShell } = await import("./PortalShell");
const { PortalFrame } = await import("./PortalFrame");

afterEach(cleanup);

const navs = () => screen.getAllByRole("navigation", { name: "Portal" });

describe("PortalShell", () => {
  it("shows the five staff tabs and no Admin tab for non-admins", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    for (const nav of navs()) {
      const labels = within(nav).getAllByRole("link").map((a) => a.textContent);
      expect(labels).toEqual(["Home", "Updates", "Calendar", "Files", "Directory"]);
    }
  });

  it("adds the Admin tab for admins", () => {
    render(<PortalShell isAdmin><p>body</p></PortalShell>);
    for (const nav of navs()) {
      expect(within(nav).getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/portal/admin");
    }
  });

  it("marks the current section with aria-current in both navs", () => {
    pathname = "/portal/calendar/new";
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    for (const nav of navs()) {
      expect(within(nav).getByRole("link", { name: "Calendar" }).getAttribute("aria-current")).toBe("page");
      expect(within(nav).getByRole("link", { name: "Home" }).getAttribute("aria-current")).toBeNull();
    }
  });

  it("keeps the mobile header to an Account link; Sign out lives in the sidebar and on Account", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Account" }).getAttribute("href")).toBe("/portal/account");
    expect(within(header).queryByRole("button", { name: "Sign out" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Sign out" })).toHaveLength(1);
  });

  it("is the page's one main landmark, and the skip link lands on it", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    const mains = screen.getAllByRole("main");
    expect(mains).toHaveLength(1);
    expect(mains[0].id).toBe("portal-content");
    expect(within(mains[0]).getByText("body")).toBeTruthy();
  });

  it("offers a skip link to the content", () => {
    render(<PortalShell isAdmin={false}><p>body</p></PortalShell>);
    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#portal-content");
  });
});

describe("PortalFrame", () => {
  it("wraps signed-in screens in the shell", () => {
    pathname = "/portal";
    render(<PortalFrame isAdmin={false}><p>body</p></PortalFrame>);
    expect(navs()).toHaveLength(2);
  });

  it("leaves the sign-in page bare", () => {
    pathname = "/portal/sign-in";
    render(<PortalFrame isAdmin={false}><p>body</p></PortalFrame>);
    expect(screen.queryAllByRole("navigation")).toHaveLength(0);
    expect(screen.getByText("body")).toBeTruthy();
  });

  it("re-checks admin access after a client navigation, since the layout isn't re-rendered", async () => {
    pathname = "/portal";
    adminAccess.mockReset();
    adminAccess.mockResolvedValue(false);
    const view = render(<PortalFrame isAdmin><p>body</p></PortalFrame>);
    expect(adminAccess).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(2);

    pathname = "/portal/calendar";
    await act(async () => view.rerender(<PortalFrame isAdmin><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.queryAllByRole("link", { name: "Admin" })).toHaveLength(0));
    expect(adminAccess).toHaveBeenCalledTimes(1);
  });

  it("shows the Admin tab once access is granted mid-session", async () => {
    pathname = "/portal";
    adminAccess.mockReset();
    adminAccess.mockResolvedValue(true);
    const view = render(<PortalFrame isAdmin={false}><p>body</p></PortalFrame>);
    pathname = "/portal/files";
    await act(async () => view.rerender(<PortalFrame isAdmin={false}><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(2));
  });

  it("fails closed: a failed access check hides the Admin tab", async () => {
    pathname = "/portal";
    adminAccess.mockReset();
    adminAccess.mockRejectedValue(new Error("network"));
    const view = render(<PortalFrame isAdmin><p>body</p></PortalFrame>);
    expect(screen.getAllByRole("link", { name: "Admin" })).toHaveLength(2);
    pathname = "/portal/updates";
    await act(async () => view.rerender(<PortalFrame isAdmin><p>body</p></PortalFrame>));
    await waitFor(() => expect(screen.queryAllByRole("link", { name: "Admin" })).toHaveLength(0));
  });
});
