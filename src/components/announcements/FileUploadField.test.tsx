// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
vi.mock("@vercel/blob/client", () => ({ upload: (...a: unknown[]) => upload(...a) }));

const getPass = vi.fn();
const invalidate = vi.fn();
vi.mock("./UploadPass", () => ({
  useUploadPass: () => ({ getPass, invalidate, owner: null, interactive: false }),
  UploadCheck: () => null,
}));

const { default: FileUploadField } = await import("./FileUploadField");

const blob = { url: "https://x.public.blob.vercel-storage.com/announcements/a.png", pathname: "announcements/a.png" };

async function pick() {
  render(
    <FileUploadField id="designFiles" label="Your design" accept="image/png" allowedTypes={["image/png"]} maxFiles={3} help="" onChange={() => {}} />,
  );
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await act(async () => {
    fireEvent.change(input, { target: { files: [new File(["png"], "flyer.png", { type: "image/png" })] } });
  });
}

afterEach(() => {
  cleanup();
  upload.mockReset();
  getPass.mockReset();
  invalidate.mockReset();
});

describe("FileUploadField", () => {
  it("earns a fresh pass and retries once when the first upload is refused", async () => {
    getPass.mockResolvedValueOnce("pass-1").mockResolvedValueOnce("pass-2");
    upload.mockRejectedValueOnce(new Error("refused")).mockResolvedValueOnce(blob);
    await pick();
    expect(await screen.findByText(/Uploaded/)).toBeTruthy();
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls.map((c) => (c[2] as { clientPayload?: string }).clientPayload)).toEqual(["pass-1", "pass-2"]);
  });

  it("shows Retry after the second refusal instead of looping", async () => {
    getPass.mockResolvedValue("pass");
    upload.mockRejectedValue(new Error("refused"));
    await pick();
    expect(await screen.findByText(/Upload didn’t finish/)).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("doesn't retry when no pass is in use (a plain network failure)", async () => {
    getPass.mockResolvedValue(null);
    upload.mockRejectedValue(new Error("offline"));
    await pick();
    expect(await screen.findByText(/Upload didn’t finish/)).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("shows the security check's own message when the check fails", async () => {
    getPass.mockRejectedValue(new Error("The security check didn’t pass. Please try again."));
    await pick();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/security check didn’t pass/);
    expect(upload).not.toHaveBeenCalled();
  });
});
