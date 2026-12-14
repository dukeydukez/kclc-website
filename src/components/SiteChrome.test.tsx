// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

let pathname = "/about";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const { default: SiteChrome } = await import("./SiteChrome");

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
});
