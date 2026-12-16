// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FolderEntry } from "@/lib/portal/admin/load";

const setFolderSensitive = vi.fn();
vi.mock("@/lib/portal/admin/content-actions", () => ({
  createFolder: vi.fn(),
  deleteFolder: vi.fn(),
  updateFolder: vi.fn(),
  setFolderSensitive: (...a: unknown[]) => setFolderSensitive(...a),
}));
vi.mock("@/lib/portal/admin/actions", () => ({ setPlanApprover: vi.fn(), setMinistryWritesPlan: vi.fn() }));

const { FolderRow } = await import("./FolderEditor");

afterEach(cleanup);

const folder = (over: Partial<FolderEntry> = {}): FolderEntry => ({
  id: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f",
  name: "Altar Call",
  visibility: "ministry",
  ministryId: "m1",
  sortOrder: 0,
  sensitive: false,
  ...over,
});

const row = (f: FolderEntry, superAdmin: boolean) =>
  render(
    <table>
      <tbody>
        <FolderRow folder={f} ministryName="Intercession" superAdmin={superAdmin} />
      </tbody>
    </table>,
  );

describe("FolderRow Sensitive switch", () => {
  it("shows the switch and its hint to a super admin on a ministry folder", () => {
    row(folder(), true);
    expect(screen.getByRole("switch", { name: "Sensitive" })).toBeTruthy();
    expect(
      screen.getByText(
        "Only this ministry’s members and super admins can open it, with their two-step code each time. Only super admins can change its members.",
      ),
    ).toBeTruthy();
  });

  it("flips through setFolderSensitive", async () => {
    setFolderSensitive.mockResolvedValue({ ok: true, message: "Saved." });
    row(folder(), true);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Sensitive" }));
    });
    expect(setFolderSensitive).toHaveBeenCalledWith("3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", true);
  });

  it("guard: hides the switch from a content admin", () => {
    row(folder(), false);
    expect(screen.queryByRole("switch", { name: "Sensitive" })).toBeNull();
  });

  it("guard: hides the switch on a church-wide folder", () => {
    row(folder({ visibility: "all", ministryId: null }), true);
    expect(screen.queryByRole("switch", { name: "Sensitive" })).toBeNull();
  });
});
