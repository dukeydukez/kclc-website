import { describe, expect, it } from "vitest";
import {
  ALLOWED_MIME,
  MAX_BYTES,
  displayName,
  formatBytes,
  isUploadPathFor,
  mimeForName,
  safeNameOf,
  storagePathFor,
  validateUpload,
} from "./rules";

const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("validateUpload", () => {
  it("rejects 60 MB pdf", () => {
    const out = validateUpload({ name: "report.pdf", size: 60 * 1024 * 1024, mime: "application/pdf" });
    expect(out.ok).toBe(false);
  });

  it("rejects page.html even as application/pdf", () => {
    expect(validateUpload({ name: "page.html", size: 100, mime: "application/pdf" }).ok).toBe(false);
  });

  it("rejects logo.svg", () => {
    expect(validateUpload({ name: "logo.svg", size: 100, mime: "image/svg+xml" }).ok).toBe(false);
    expect(validateUpload({ name: "logo.svg", size: 100, mime: "image/png" }).ok).toBe(false);
  });

  it("accepts plan.docx with the Word MIME", () => {
    expect(validateUpload({ name: "plan.docx", size: 2048, mime: WORD })).toEqual({ ok: true, safeName: "plan.docx" });
  });

  it("safeName strips paths and odd characters (\"../Board Mins (Dec).pdf\" → \"Board-Mins-Dec.pdf\")", () => {
    expect(safeNameOf("../Board Mins (Dec).pdf")).toBe("Board-Mins-Dec.pdf");
    expect(validateUpload({ name: "../Board Mins (Dec).pdf", size: 1, mime: "application/pdf" })).toEqual({
      ok: true,
      safeName: "Board-Mins-Dec.pdf",
    });
  });

  it("storagePathFor starts with the folder id", () => {
    const path = storagePathFor(FOLDER, "plan.docx");
    expect(path.startsWith(`${FOLDER}/`)).toBe(true);
    expect(path).toMatch(/^[0-9a-f-]{36}\/[0-9a-f-]{36}-plan\.docx$/);
    expect(storagePathFor(FOLDER, "plan.docx")).not.toBe(path);
  });

  it("accepts exactly 50 MB and rejects one byte more, and empty files", () => {
    expect(validateUpload({ name: "a.pdf", size: MAX_BYTES, mime: "application/pdf" }).ok).toBe(true);
    expect(validateUpload({ name: "a.pdf", size: MAX_BYTES + 1, mime: "application/pdf" }).ok).toBe(false);
    expect(validateUpload({ name: "a.pdf", size: 0, mime: "application/pdf" }).ok).toBe(false);
  });

  it("rejects htm, js and exe whatever the MIME says", () => {
    for (const name of ["a.htm", "a.js", "setup.exe", "a.HTML", "plan.pdf.exe"]) {
      expect(validateUpload({ name, size: 10, mime: "application/pdf" }).ok, name).toBe(false);
    }
  });

  it("rejects a MIME that doesn't match the extension, and unknown types", () => {
    expect(validateUpload({ name: "photo.jpg", size: 10, mime: "application/pdf" }).ok).toBe(false);
    expect(validateUpload({ name: "notes.txt", size: 10, mime: "text/plain" }).ok).toBe(false);
    expect(validateUpload({ name: "noext", size: 10, mime: "application/pdf" }).ok).toBe(false);
    expect(validateUpload({ name: "a.pdf", size: 10, mime: "" }).ok).toBe(false);
  });

  it("accepts every allowed family with its MIME, case-insensitively", () => {
    const ok = [
      ["Photo.JPG", "image/jpeg"],
      ["shot.heic", "image/heic"],
      ["song.mp3", "audio/mpeg"],
      ["memo.m4a", "audio/x-m4a"],
      ["memo.m4a", "audio/mp4"],
      ["take.wav", "audio/wav"],
      ["clip.mov", "video/quicktime"],
      ["budget.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
      ["deck.ppt", "application/vnd.ms-powerpoint"],
    ] as const;
    for (const [name, mime] of ok) expect(validateUpload({ name, size: 10, mime }).ok, name).toBe(true);
  });

  it("every allowed MIME is one the bucket accepts", () => {
    expect(ALLOWED_MIME).toContain("application/pdf");
    expect(ALLOWED_MIME).not.toContain("image/svg+xml");
    expect(ALLOWED_MIME).not.toContain("text/html");
  });
});

describe("helpers", () => {
  it("safeNameOf keeps a readable name and never returns an empty stem", () => {
    expect(safeNameOf("C:\\Users\\me\\Résumé final.PDF")).toBe("Resume-final.pdf");
    expect(safeNameOf("((( ))).pdf")).toBe("file.pdf");
    expect(safeNameOf(`${"a".repeat(300)}.pdf`)).toHaveLength(104);
  });

  it("displayName keeps the original base name, trimmed and capped", () => {
    expect(displayName("../Board Mins (Dec).pdf")).toBe("Board Mins (Dec).pdf");
    expect(displayName(`  ${"b".repeat(300)}.pdf `)).toHaveLength(255);
  });

  it("mimeForName gives the canonical type for a known extension only", () => {
    expect(mimeForName("x.heic")).toBe("image/heic");
    expect(mimeForName("x.svg")).toBeNull();
  });

  it("isUploadPathFor ties a path to its folder and file name", () => {
    const path = storagePathFor(FOLDER, "plan.docx");
    expect(isUploadPathFor(path, FOLDER, "plan.docx")).toBe(true);
    expect(isUploadPathFor(path, FOLDER, "other.docx")).toBe(false);
    expect(isUploadPathFor(path, "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d", "plan.docx")).toBe(false);
    expect(isUploadPathFor(`${FOLDER}/../x/plan.docx`, FOLDER, "plan.docx")).toBe(false);
  });

  it("formatBytes reads like a person wrote it", () => {
    expect(formatBytes(900)).toBe("900 bytes");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1_572_864)).toBe("1.5 MB");
  });
});
