// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadFolder = vi.fn();
const readFolderForMetadata = vi.fn();
vi.mock("@/lib/portal/files/load", () => ({
  loadFolder: (id: string) => loadFolder(id),
  readFolderForMetadata: (id: string) => readFolderForMetadata(id),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/portal/files/unlock", () => ({ unlockSensitiveFolder: vi.fn(), lockSensitiveFolders: vi.fn() }));
vi.mock("@/lib/portal/files/actions", () => ({ downloadUrl: vi.fn(), viewUrl: vi.fn(), deleteFile: vi.fn(), beginUpload: vi.fn() }));
vi.mock("@/lib/portal/supabase/browser", () => ({ createPortalBrowserClient: () => ({}) }));

const { default: FolderPage, generateMetadata } = await import("./page");

const ID = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const params = Promise.resolve({ folderId: ID });
const card = { id: ID, name: "Altar Call", owner: "Intercession", churchWide: false, access: "This ministry only", sensitive: true };

beforeEach(() => {
  loadFolder.mockReset();
  readFolderForMetadata.mockReset();
});
afterEach(cleanup);

describe("/portal/files/[folderId] metadata", () => {
  it("is Locked folder for a sensitive folder, never its name", async () => {
    readFolderForMetadata.mockResolvedValue({ id: ID, name: "Altar Call", sensitive: true });
    const meta = await generateMetadata({ params });
    expect(String(meta.title)).toMatch(/^Locked folder \|/);
    expect(JSON.stringify(meta)).not.toContain("Altar Call");
    expect(loadFolder).not.toHaveBeenCalled();
  });

  it("is the folder name for a normal folder", async () => {
    readFolderForMetadata.mockResolvedValue({ id: ID, name: "Policies", sensitive: false });
    expect(String((await generateMetadata({ params })).title)).toMatch(/^Policies \|/);
  });

  it("guard: falls back to the portal title when the folder can't be read", async () => {
    readFolderForMetadata.mockResolvedValue(null);
    expect((await generateMetadata({ params })).title).toBeUndefined();
  });
});

describe("/portal/files/[folderId] page", () => {
  it("shows the unlock screen for a locked sensitive folder", async () => {
    loadFolder.mockResolvedValue({ kind: "locked", folder: card, hasFactor: true });
    render(await FolderPage({ params }));
    expect(screen.getByRole("heading", { level: 1, name: "This folder is locked" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unlock folder" })).toBeTruthy();
  });

  it("guard: a hidden folder is not found", async () => {
    loadFolder.mockResolvedValue({ kind: "not_found" });
    await expect(FolderPage({ params })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
