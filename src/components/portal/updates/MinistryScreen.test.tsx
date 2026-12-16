// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MinistryData } from "@/lib/portal/updates/load";

vi.mock("next/link", () => ({
  default: ({ href, prefetch, children, ...rest }: { href: string; prefetch?: boolean; children: ReactNode }) => (
    <a href={href} data-prefetch={String(prefetch)} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/portal/files/actions", () => ({ downloadUrl: vi.fn(), viewUrl: vi.fn(), deleteFile: vi.fn() }));
vi.mock("@/lib/portal/updates/actions", () => ({ togglePin: vi.fn() }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: vi.fn() }));

const { MinistryScreen } = await import("./MinistryScreen");

const LOCKED = "88888888-8888-4888-8888-888888888888";
const data: MinistryData = {
  ministry: { id: "m1", name: "Intercession", slug: "intercession", description: null },
  posts: [],
  folders: [],
  lockedFolders: [{ id: LOCKED, name: "Altar Call", owner: "Intercession", churchWide: false, access: "This ministry only", sensitive: true }],
  events: [],
  canPost: false,
};

afterEach(cleanup);

describe("MinistryScreen locked folders", () => {
  it("shows a sensitive folder as a card with no files, the hint and an unprefetched link", () => {
    render(<MinistryScreen data={data} updatesPath="/portal/updates" filesPath="/portal/files" />);
    expect(screen.getByRole("heading", { name: "Altar Call" })).toBeTruthy();
    expect(screen.getByText("Needs your code")).toBeTruthy();
    expect(screen.queryByText("This ministry has no folders yet.")).toBeNull();
    const link = screen.getByRole("link", { name: "Open folder" });
    expect(link.getAttribute("href")).toBe(`/portal/files/${LOCKED}`);
    expect(link.getAttribute("data-prefetch")).toBe("false");
  });
});
