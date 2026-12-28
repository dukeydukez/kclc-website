// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ViewAsBanner } from "@/lib/portal/view-as/state";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const { viewUrl, downloadUrl } = vi.hoisted(() => ({ viewUrl: vi.fn(), downloadUrl: vi.fn() }));
vi.mock("@/lib/portal/files/actions", () => ({ viewUrl, downloadUrl, deleteFile: vi.fn() }));

import { ViewAsProvider } from "../view-as/ViewAsContext";
import { FileActions } from "./FileActions";

const FILE = "22222222-2222-4222-8222-222222222222";
const VIEWING: ViewAsBanner = {
  id: "p",
  name: "Celine R.",
  firstName: "Celine",
  role: "staff",
  ministries: [],
  expiresAt: "2026-12-28T12:00:00Z",
  warning: null,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FileActions while viewing as someone", () => {
  it("opens View and Download as plain links to the read-only route, never an action", () => {
    render(
      <ViewAsProvider value={VIEWING}>
        <FileActions fileId={FILE} name="plan.pdf" canDelete={false} viewable />
      </ViewAsProvider>,
    );
    const view = screen.getByRole("link", { name: /View plan\.pdf/ });
    const download = screen.getByRole("link", { name: /Download plan\.pdf/ });
    expect(view.getAttribute("href")).toBe(`/api/portal/view-as/file?source=library&id=${FILE}&kind=view`);
    expect(view.getAttribute("target")).toBe("_blank");
    expect(view.getAttribute("rel")).toContain("noopener");
    expect(download.getAttribute("href")).toBe(`/api/portal/view-as/file?source=library&id=${FILE}&kind=download`);
    // No download attribute: the signed link carries the download disposition, and a
    // refused file must open the not-opened page rather than save it as a file.
    expect(download.hasAttribute("download")).toBe(false);
    expect(viewUrl).not.toHaveBeenCalled();
    expect(downloadUrl).not.toHaveBeenCalled();
  });

  it("keeps the buttons when not viewing", () => {
    render(<FileActions fileId={FILE} name="plan.pdf" canDelete={false} viewable />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: /Download plan\.pdf/ })).toBeTruthy();
  });
});
