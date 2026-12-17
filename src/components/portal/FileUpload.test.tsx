// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const beginUpload = vi.fn();
const finishUpload = vi.fn();
const abandonUpload = vi.fn();
vi.mock("@/lib/portal/files/actions", () => ({
  beginUpload: (...a: unknown[]) => beginUpload(...a),
  finishUpload: (...a: unknown[]) => finishUpload(...a),
  abandonUpload: (...a: unknown[]) => abandonUpload(...a),
}));
const uploadToSignedUrl = vi.fn();
vi.mock("@/lib/portal/supabase/browser", () => ({
  createPortalBrowserClient: () => ({ storage: { from: () => ({ uploadToSignedUrl }) } }),
}));

const { FileUpload } = await import("./FileUpload");
const { BannerNoticeContext } = await import("./files/BannerNotice");
const { SENSITIVE_COPY } = await import("@/lib/portal/files/sensitive");

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";

function choose(name: string, type: string) {
  render(<FileUpload folderId={FOLDER} folderName="Policies" />);
  const input = screen.getByLabelText("Choose a file") as HTMLInputElement;
  const file = new File(["%PDF-1.7"], name, { type });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  fireEvent.submit(input.closest("form") as HTMLFormElement);
  return input;
}

afterEach(cleanup);
beforeEach(() => {
  beginUpload.mockReset();
  finishUpload.mockReset();
  abandonUpload.mockReset();
  abandonUpload.mockResolvedValue({ ok: true });
  uploadToSignedUrl.mockReset();
});

describe("FileUpload in an unlocked sensitive folder", () => {
  it("sends the record-full message to the banner, not under the upload field", async () => {
    const toBanner = vi.fn();
    beginUpload.mockResolvedValue({ ok: true, path: `${FOLDER}/x-plan.pdf`, token: "tok" });
    uploadToSignedUrl.mockResolvedValue({ data: { path: "p", fullPath: "p" }, error: null });
    finishUpload.mockResolvedValue({ ok: false, error: SENSITIVE_COPY.recordFull });
    render(
      <BannerNoticeContext.Provider value={toBanner}>
        <FileUpload folderId={FOLDER} folderName="Altar Call" />
      </BannerNoticeContext.Provider>,
    );
    const input = screen.getByLabelText("Choose a file") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File(["%PDF-1.7"], "plan.pdf", { type: "application/pdf" })], configurable: true });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    await waitFor(() => expect(toBanner).toHaveBeenCalledWith(SENSITIVE_COPY.recordFull));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("FileUpload", () => {
  it("announces a server refusal from beginUpload in one alert tied to the input", async () => {
    beginUpload.mockResolvedValue({ ok: false, error: "You can’t upload to this folder." });
    const input = choose("plan.pdf", "application/pdf");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("You can’t upload to this folder.");
    expect(input.getAttribute("aria-describedby")).toContain(alert.id);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toBe("");
    expect(uploadToSignedUrl).not.toHaveBeenCalled();
  });

  it("announces a finishUpload refusal and asks the server to clean up the object", async () => {
    beginUpload.mockResolvedValue({ ok: true, path: `${FOLDER}/x-plan.pdf`, token: "tok" });
    uploadToSignedUrl.mockResolvedValue({ data: { path: "p", fullPath: "p" }, error: null });
    finishUpload.mockResolvedValue({ ok: false, error: "You can only attach files to your own updates." });
    choose("plan.pdf", "application/pdf");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("You can only attach files to your own updates.");
    await waitFor(() => expect(abandonUpload).toHaveBeenCalledWith({ folderId: FOLDER, path: `${FOLDER}/x-plan.pdf`, name: "plan.pdf" }));
  });

  it("refuses an SVG in the browser without calling the server", async () => {
    choose("logo.svg", "image/svg+xml");
    expect((await screen.findByRole("alert")).textContent).toContain("can’t be uploaded");
    expect(beginUpload).not.toHaveBeenCalled();
  });

  it("announces progress in the status region while uploading", async () => {
    beginUpload.mockResolvedValue({ ok: true, path: `${FOLDER}/x-plan.pdf`, token: "tok" });
    uploadToSignedUrl.mockReturnValue(new Promise(() => {}));
    choose("plan.pdf", "application/pdf");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Uploading plan.pdf…"));
  });
});
