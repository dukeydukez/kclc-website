import { describe, expect, it } from "vitest";
import { type FileRow, type FolderRow, fileEntry, folderCard, formatDay, kindOf, likePattern, parseQuery, previewOf, sortFolders } from "./view";

const folder = (over: Partial<FolderRow>): FolderRow => ({ id: "f", name: "Policies", ministry_id: null, visibility: "all", sort_order: 0, ...over });
const file: FileRow = {
  id: "x",
  folder_id: "f",
  name: "Board Mins (Dec).pdf",
  size_bytes: 1_572_864,
  mime: "application/pdf",
  uploaded_by: "u1",
  created_at: "2027-01-01T03:30:00Z",
};

describe("file library view", () => {
  it("dates read Month Day, Year in Toronto, even near midnight UTC", () => {
    expect(formatDay("2027-01-01T03:30:00Z")).toBe("December 31, 2026");
  });

  it("labels folders by owner and access", () => {
    const ministries = new Map([["m1", "Youth"]]);
    expect(folderCard(folder({}), ministries)).toMatchObject({ owner: "Church-wide", churchWide: true, access: "All staff" });
    expect(folderCard(folder({ ministry_id: "m1", visibility: "ministry" }), ministries)).toMatchObject({
      owner: "Youth",
      churchWide: false,
      access: "This ministry only",
    });
    expect(folderCard(folder({ visibility: "leadership" }), ministries).access).toBe("Leadership only");
  });

  it("lists church-wide folders first, then by sort order", () => {
    const rows = [folder({ id: "a", ministry_id: "m1", sort_order: 1 }), folder({ id: "b", sort_order: 20 }), folder({ id: "c", sort_order: 10 })];
    expect(sortFolders(rows).map((r) => r.id)).toEqual(["c", "b", "a"]);
  });

  it("shapes a file with uploader, size and kind, and names a missing uploader kindly", () => {
    expect(fileEntry(file, new Map([["u1", "Odette Fraser"]]))).toEqual({
      id: "x",
      name: "Board Mins (Dec).pdf",
      kind: "PDF",
      size: "1.5 MB",
      uploadedBy: "Odette Fraser",
      uploadedOn: "December 31, 2026",
      preview: "pdf",
    });
    expect(fileEntry({ ...file, uploaded_by: null }, new Map()).uploadedBy).toBe("A former member");
    expect(fileEntry(file, new Map(), new Map([["f", "Policies"]])).folder).toEqual({ id: "f", name: "Policies" });
  });

  it("previews only PDFs and images every browser can show", () => {
    expect(previewOf("application/pdf")).toBe("pdf");
    for (const mime of ["image/jpeg", "image/png", "image/webp", "IMAGE/PNG"]) expect(previewOf(mime), mime).toBe("image");
    for (const mime of ["image/heic", "image/heif", "image/svg+xml", "application/msword", "video/mp4", ""]) {
      expect(previewOf(mime), mime).toBeNull();
    }
    expect(fileEntry({ ...file, mime: "application/msword" }, new Map()).preview).toBeNull();
  });

  it("names file kinds", () => {
    expect(kindOf("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe("Word");
    expect(kindOf("application/vnd.ms-excel")).toBe("Excel");
    expect(kindOf("video/quicktime")).toBe("Video");
  });

  it("escapes LIKE wildcards and trims the query", () => {
    expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
    expect(parseQuery("  minutes ")).toBe("minutes");
    expect(parseQuery(["a"])).toBe("");
  });
});
