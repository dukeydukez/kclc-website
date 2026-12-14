// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/about";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const { default: SiteChrome, NotFoundMain, SiteMain } = await import("./SiteChrome");

afterEach(cleanup);

describe("SiteChrome", () => {
  it("hides children on /portal/calendar and shows them on /about", () => {
    pathname = "/portal/calendar";
    const { unmount } = render(<SiteChrome><p>chrome</p></SiteChrome>);
    expect(screen.queryByText("chrome")).toBeNull();
    unmount();

    pathname = "/about";
    render(<SiteChrome><p>chrome</p></SiteChrome>);
    expect(screen.getByText("chrome")).toBeTruthy();
  });

  it("hides children on /portal exactly", () => {
    pathname = "/portal";
    render(<SiteChrome><p>chrome</p></SiteChrome>);
    expect(screen.queryByText("chrome")).toBeNull();
  });

  it("keeps the chrome on look-alike paths such as /portals", () => {
    pathname = "/portals";
    render(<SiteChrome><p>chrome</p></SiteChrome>);
    expect(screen.getByText("chrome")).toBeTruthy();
  });

  it("wraps public pages in <main> but leaves the portal to supply its own", () => {
    pathname = "/about";
    const { unmount } = render(<SiteMain><p>page</p></SiteMain>);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    unmount();

    pathname = "/portal/calendar";
    render(<SiteMain><p>page</p></SiteMain>);
    expect(screen.queryByRole("main")).toBeNull();
    expect(screen.getByText("page")).toBeTruthy();
  });

  it("gives a portal 404 exactly one <main>, since no shell wraps it", () => {
    pathname = "/portal/files/missing";
    const { unmount } = render(<SiteMain><NotFoundMain><p>404</p></NotFoundMain></SiteMain>);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    unmount();

    pathname = "/no-such-page";
    render(<SiteMain><NotFoundMain><p>404</p></NotFoundMain></SiteMain>);
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });
});
