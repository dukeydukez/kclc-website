// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileEntry } from "@/lib/portal/files/view";

const viewUrl = vi.hoisted(() => vi.fn());
const downloadUrl = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/portal/files/actions", () => ({ viewUrl, downloadUrl, deleteFile: vi.fn() }));

const { FileList } = await import("./FileList");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  viewUrl.mockReset();
});

const entry = (over: Partial<FileEntry>): FileEntry => ({
  id: "f1", name: "file", kind: "File", size: "1 KB", uploadedBy: "Odette", uploadedOn: "December 1, 2026", preview: null, ...over,
});

describe("FileList previews", () => {
  it("shows a lazy, fixed-size, decorative thumbnail for images (the name is right beside it)", () => {
    const { container } = render(<FileList canDelete={false} files={[entry({ name: "choir.jpg", preview: "image", thumbUrl: "https://signed/t" })]} />);
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("alt")).toBe("");
    expect(screen.getByText("choir.jpg")).toBeTruthy();
    expect(img.getAttribute("src")).toBe("https://signed/t");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("width")).toBe("48");
    expect(img.getAttribute("height")).toBe("48");
    expect(img.className).toContain("object-contain");
  });

  it("hides a thumbnail whose link fails to load", () => {
    const { container } = render(<FileList canDelete={false} files={[entry({ name: "choir.jpg", preview: "image", thumbUrl: "https://signed/t" })]} />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
  });

  it("offers View next to Download for PDFs and images only", () => {
    render(
      <FileList
        canDelete={false}
        files={[
          entry({ id: "a", name: "plan.pdf", preview: "pdf" }),
          entry({ id: "b", name: "choir.png", preview: "image" }),
          entry({ id: "c", name: "notes.docx", preview: null }),
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "View plan.pdf (opens in a new tab)" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View choir.png (opens in a new tab)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /View notes\.docx/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Download/ })).toHaveLength(3);
  });

  it("opens the signed view link in a new tab without an opener", async () => {
    const tab = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    viewUrl.mockResolvedValue({ ok: true, url: "https://signed/view" });
    render(<FileList canDelete={false} files={[entry({ name: "plan.pdf", preview: "pdf" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "View plan.pdf (opens in a new tab)" }));
    expect(open).toHaveBeenCalledWith("", "_blank");
    await waitFor(() => expect(tab.location.href).toBe("https://signed/view"));
    expect(tab.opener).toBeNull();
    expect(viewUrl).toHaveBeenCalledWith("f1", undefined);
  });

  it("passes a sensitive folder's id with the download, so a re-locked folder gets the locked-again copy", async () => {
    downloadUrl.mockResolvedValue({ ok: false, error: "This folder locked again. Enter your code to keep going." });
    render(<FileList canDelete={false} folderId="s1" files={[entry({ name: "names.pdf" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "Download names.pdf" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("This folder locked again. Enter your code to keep going."));
    expect(downloadUrl).toHaveBeenCalledWith("f1", "s1");
  });

  it("closes the blank tab and shows the error when the link is refused", async () => {
    const tab = { opener: null, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    viewUrl.mockResolvedValue({ ok: false, error: "We couldn’t find that file." });
    render(<FileList canDelete={false} files={[entry({ name: "plan.pdf", preview: "pdf" })]} />);
    fireEvent.click(screen.getByRole("button", { name: "View plan.pdf (opens in a new tab)" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(tab.close).toHaveBeenCalled();
  });
});

describe("FileList previewError (dev preview only)", () => {
  it("shows the message once, on the first row, without calling the server", () => {
    render(<FileList canDelete={false} previewError="That’s as many files as one unlock allows." files={[entry({ id: "a", name: "one.pdf" }), entry({ id: "b", name: "two.pdf" })]} />);
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].textContent).toBe("That’s as many files as one unlock allows.");
    // Capped width, so a long line wraps beside the buttons instead of squeezing the file name.
    expect(alerts[0].className).toContain("max-w-");
    expect(downloadUrl).not.toHaveBeenCalled();
  });

  it("shows nothing without it", () => {
    render(<FileList canDelete={false} files={[entry({ id: "a", name: "one.pdf" })]} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
