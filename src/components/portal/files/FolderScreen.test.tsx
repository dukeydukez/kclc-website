// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FolderData } from "@/lib/portal/files/load";

const refresh = vi.fn();
const downloadUrl = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/portal/files/actions", () => ({
  beginUpload: vi.fn(),
  finishUpload: vi.fn(),
  abandonUpload: vi.fn(),
  downloadUrl,
  viewUrl: vi.fn(),
  deleteFile: vi.fn(),
}));
vi.mock("@/lib/portal/files/unlock", () => ({ lockSensitiveFolders: vi.fn() }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: () => ({}) }));

const { FolderScreen } = await import("./FolderScreen");
const { SENSITIVE_COPY } = await import("@/lib/portal/files/sensitive");

afterEach(cleanup);

function data(canUpload: boolean, churchWide: boolean): FolderData {
  return {
    folder: { id: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", name: "Policies", owner: "Church-wide", churchWide, access: "All staff", sensitive: false },
    files: [],
    canUpload,
    canDelete: false,
    deleteNote: null,
  } as unknown as FolderData;
}

describe("FolderScreen upload help", () => {
  it("names who may add to a church-wide folder when the caller can't", () => {
    render(<FolderScreen basePath="/portal/files" data={data(false, true)} />);
    expect(
      screen.getByText("Leadership, admins and ministry leads add files to church-wide folders. Ask one of them to upload it for you."),
    ).toBeTruthy();
  });

  it("shows the upload form, not the help, when the caller can upload", () => {
    render(<FolderScreen basePath="/portal/files" data={data(true, true)} />);
    expect(screen.getByLabelText("Choose a file")).toBeTruthy();
    expect(screen.queryByText(/ministry leads add files/)).toBeNull();
  });
});

describe("FolderScreen for an unlocked sensitive folder", () => {
  const sensitive = (): FolderData => ({
    folder: { id: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", name: "Altar Call", owner: "Intercession", churchWide: false, access: "This ministry only", sensitive: true },
    files: [
      { id: "f1", name: "Prayer requests December.pdf", kind: "PDF", size: "120 KB", uploadedBy: "Odette Fraser", uploadedOn: "December 3, 2026", preview: "pdf" },
    ],
    canUpload: true,
    canDelete: true,
    deleteNote: null,
    lockAt: "2026-12-16T20:42:00.000Z",
  });

  afterEach(() => vi.useRealTimers());

  it("shows the banner with Lock now, then hides file names at lockAt and refreshes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T20:41:00.000Z"));
    refresh.mockReset();
    render(<FolderScreen basePath="/portal/files" data={sensitive()} />);
    expect(screen.getByText("Unlocked until 3:42 p.m. It locks again on its own.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lock now" })).toBeTruthy();
    expect(screen.getByText("Prayer requests December.pdf")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.queryByText("Prayer requests December.pdf")).toBeNull();
    expect(screen.getByText("This folder locked again. Enter your code to keep going.")).toBeTruthy();
    // The code form comes back in place of the list.
    expect(screen.getByLabelText(/6-digit code/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unlock folder" })).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("a real Download click that hits the cap shows the record-full message in the banner, not under the file", async () => {
    downloadUrl.mockResolvedValue({ ok: false, error: SENSITIVE_COPY.recordFull });
    render(<FolderScreen basePath="/portal/files" data={sensitive()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Download Prayer requests/ }));
    });
    const banner = screen.getByRole("button", { name: "Lock now" }).closest("div")?.parentElement as HTMLElement;
    expect(within(banner).getByText(SENSITIVE_COPY.recordFull)).toBeTruthy();
    expect(screen.getAllByText(SENSITIVE_COPY.recordFull)).toHaveLength(1);
    const file = screen.getByText("Prayer requests December.pdf").closest("li") as HTMLElement;
    expect(within(file).queryByText(SENSITIVE_COPY.recordFull)).toBeNull();
  });

  it("guard: a normal folder has no banner", () => {
    render(<FolderScreen basePath="/portal/files" data={{ ...sensitive(), lockAt: null, folder: { ...sensitive().folder, sensitive: false } }} />);
    expect(screen.queryByRole("button", { name: "Lock now" })).toBeNull();
  });
});
