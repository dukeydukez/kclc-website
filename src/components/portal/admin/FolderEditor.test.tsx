// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FolderEntry } from "@/lib/portal/admin/load";
import { SENSITIVE_COPY } from "@/lib/portal/files/sensitive";

const setFolderSensitive = vi.fn();
const updateFolder = vi.fn();
const deleteFolder = vi.fn();
vi.mock("@/lib/portal/admin/content-actions", () => ({
  createFolder: vi.fn(),
  deleteFolder: (...a: unknown[]) => deleteFolder(...a),
  updateFolder: (...a: unknown[]) => updateFolder(...a),
  setFolderSensitive: (...a: unknown[]) => setFolderSensitive(...a),
}));
vi.mock("@/lib/portal/admin/actions", () => ({ setPlanApprover: vi.fn(), setMinistryWritesPlan: vi.fn() }));

const { FolderRow, FoldersTable } = await import("./FolderEditor");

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

const row = (f: FolderEntry, superAdmin: boolean, preview = false) =>
  render(
    <table>
      <tbody>
        <FolderRow folder={f} ministryName="Intercession" superAdmin={superAdmin} preview={preview} />
      </tbody>
    </table>,
  );

describe("FolderRow Sensitive switch", () => {
  it("shows the switch and its hint to a super admin on a ministry folder", () => {
    row(folder({ sensitive: true }), true);
    expect(screen.getByRole("switch", { name: "Sensitive folder: Altar Call" })).toBeTruthy();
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
      fireEvent.click(screen.getByRole("switch", { name: "Sensitive folder: Altar Call" }));
    });
    expect(setFolderSensitive).toHaveBeenCalledWith("3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", true);
  });

  it("guard: hides the switch from a content admin", () => {
    row(folder(), false);
    expect(screen.queryByRole("switch", { name: "Sensitive folder: Altar Call" })).toBeNull();
  });

  it("guard: hides the switch on a church-wide folder", () => {
    row(folder({ visibility: "all", ministryId: null }), true);
    expect(screen.queryByRole("switch", { name: "Sensitive folder: Altar Call" })).toBeNull();
  });
});

describe("FolderRow table semantics", () => {
  it("names the Sensitive column only for a super admin, and keeps explicit table roles", () => {
    const folders = [folder()];
    const { container, unmount } = render(<FoldersTable folders={folders} ministries={[{ id: "m1", name: "Intercession" }]} superAdmin />);
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent?.trim())).toEqual(["Name", "Sensitive", "Who can see it", "Ministry", "Order", "Actions"]);
    expect(container.querySelector("table")?.getAttribute("role")).toBe("table");
    expect(container.querySelectorAll("[role=rowgroup]")).toHaveLength(2);
    const sw = screen.getByRole("switch", { name: "Sensitive folder: Altar Call" });
    const cells = screen.getAllByRole("cell");
    expect(cells[0].contains(sw)).toBe(false);
    const hint = document.getElementById(sw.getAttribute("aria-describedby") ?? "");
    expect(hint && cells[0].contains(hint)).toBe(true);
    unmount();
    render(<FoldersTable folders={folders} ministries={[]} superAdmin={false} />);
    expect(screen.queryByRole("columnheader", { name: "Sensitive" })).toBeNull();
  });
});

describe("FolderRow preview (dev only)", () => {
  it("shows the switch-off hint while off and the switch-on hint while on, following the live switch", async () => {
    setFolderSensitive.mockResolvedValue({ ok: true, message: "Saved." });
    row(folder({ sensitive: false }), true);
    const sw = screen.getByRole("switch", { name: "Sensitive folder: Altar Call" });
    expect(screen.getByText(SENSITIVE_COPY.adminSwitchHintOff)).toBeTruthy();
    expect(screen.queryByText(SENSITIVE_COPY.adminSwitchHint)).toBeNull();
    const hintId = sw.getAttribute("aria-describedby") as string;
    expect(document.getElementById(hintId)?.textContent).toBe(SENSITIVE_COPY.adminSwitchHintOff);
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(screen.getByText(SENSITIVE_COPY.adminSwitchHint)).toBeTruthy();
    expect(screen.queryByText(SENSITIVE_COPY.adminSwitchHintOff)).toBeNull();
    expect(document.getElementById(hintId)?.textContent).toBe(SENSITIVE_COPY.adminSwitchHint);
  });

  it("puts the hint back when the server refuses the flip", async () => {
    setFolderSensitive.mockResolvedValue({ ok: false, error: "No." });
    row(folder({ sensitive: false }), true);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Sensitive folder: Altar Call" }));
    });
    expect(screen.getByText(SENSITIVE_COPY.adminSwitchHintOff)).toBeTruthy();
  });

  it("flips the Sensitive switch locally and never calls the server", async () => {
    row(folder({ sensitive: true }), true, true);
    const sw = screen.getByRole("switch", { name: "Sensitive folder: Altar Call" });
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      fireEvent.click(sw);
    });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(setFolderSensitive).not.toHaveBeenCalled();
  });

  it("Save does nothing on the server", async () => {
    row(folder(), true, true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(updateFolder).not.toHaveBeenCalled();
    expect(deleteFolder).not.toHaveBeenCalled();
  });
});

describe("FoldersTable", () => {
  it("names each folder's ministry, church-wide or archived, and only super admins get the switch", () => {
    const folders = [
      folder({ id: "a1", name: "Altar Call", ministryId: "m1" }),
      folder({ id: "b2", name: "Policies", visibility: "all", ministryId: null }),
      folder({ id: "c3", name: "Old plans", ministryId: "gone" }),
    ];
    const { unmount } = render(<FoldersTable folders={folders} ministries={[{ id: "m1", name: "Intercession" }]} superAdmin />);
    expect(screen.getByText("Intercession")).toBeTruthy();
    expect(screen.getByText("Church-wide")).toBeTruthy();
    expect(screen.getByText("Archived ministry")).toBeTruthy();
    expect(screen.getAllByRole("switch", { name: /^Sensitive folder: / })).toHaveLength(2);
    unmount();
    render(<FoldersTable folders={folders} ministries={[]} superAdmin={false} />);
    expect(screen.queryByRole("switch", { name: "Sensitive folder: Altar Call" })).toBeNull();
  });
});
