// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FolderData } from "@/lib/portal/files/load";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/portal/files/actions", () => ({ beginUpload: vi.fn(), finishUpload: vi.fn(), abandonUpload: vi.fn() }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: () => ({}) }));

const { FolderScreen } = await import("./FolderScreen");

afterEach(cleanup);

function data(canUpload: boolean, churchWide: boolean): FolderData {
  return {
    folder: { id: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", name: "Policies", churchWide, ministryName: null, visibility: "all" },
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
