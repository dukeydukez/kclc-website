// Fixture rows for the dev-only file library preview, run through the same
// builders as the live loaders.
import { ASK_ADMIN_NOTE } from "@/lib/portal/files/copy";
import type { FolderData, LibraryData } from "@/lib/portal/files/load";
import { type FileRow, type FolderRow, fileEntry, folderCard, sortFolders } from "@/lib/portal/files/view";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const MINISTRIES = new Map([
  [id(101), "Youth"],
  [id(102), "Worship"],
  [id(103), "Marriage and Family"],
]);
// The preview cast is invented. Each person keeps one role on every preview
// screen: Pastor Marcus Reid (Executive Pastor), Odette Fraser (Operations
// Coordinator), Keisha Campbell-Richards (Youth Pastor), Samuel Osei (Worship
// Leader), Jordan Clarke (Media Lead).
const PEOPLE = new Map([
  [id(901), "Odette Fraser"],
  [id(902), "Pastor Marcus Reid"],
  [id(903), "Keisha Campbell-Richards"],
]);

const folder = (n: number, name: string, sort: number, extra: Partial<FolderRow> = {}): FolderRow => ({
  id: id(n),
  name,
  ministry_id: null,
  visibility: "all",
  sort_order: sort,
  ...extra,
});

const FOLDERS: FolderRow[] = [
  folder(301, "Templates & Forms", 10),
  folder(302, "Brand & Media", 20),
  folder(303, "Policies", 30),
  folder(304, "2027 Vision", 40),
  folder(305, "Meeting Notes", 50, { visibility: "leadership" }),
  folder(306, "Board & Finance", 60, { visibility: "leadership" }),
  folder(307, "Youth", 0, { ministry_id: id(101), visibility: "ministry" }),
  folder(308, "Worship team resources", 0, { ministry_id: id(102) }),
  folder(309, "Marriage course handouts and session recordings", 0, { ministry_id: id(103), visibility: "ministry" }),
];

export const PREVIEW_FOLDER_ID = id(302);

const file = (n: number, name: string, size: number, mime: string, by: number | null, at: string, folderN = 302): FileRow => ({
  id: id(n),
  folder_id: id(folderN),
  name,
  size_bytes: size,
  mime,
  uploaded_by: by === null ? null : id(by),
  created_at: at,
});

const BRAND_FILES: FileRow[] = [
  file(401, "KCLC logo pack (full colour, white, navy).pdf", 8_912_384, "application/pdf", 902, "2026-12-11T19:20:00Z"),
  file(402, "Sunday slide template 2027.pptx", 14_680_064, "application/vnd.openxmlformats-officedocument.presentationml.presentation", 901, "2026-12-09T15:05:00Z"),
  file(403, "Consecration month social graphics.png", 2_516_582, "image/png", 903, "2026-12-03T22:40:00Z"),
  file(404, "Church photography release form.docx", 48_128, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", null, "2026-11-28T14:00:00Z"),
  file(405, "Easter 2026 recap film.mov", 49_283_072, "video/quicktime", 902, "2026-04-06T01:15:00Z"),
];

const names = (rows: FolderRow[]) => new Map(rows.map((f) => [f.id, f.name]));

export function previewLibrary(query: string): LibraryData {
  const sorted = sortFolders(FOLDERS);
  if (!query) return { query, results: null, folders: sorted.map((f) => folderCard(f, MINISTRIES)) };
  const q = query.toLowerCase();
  const matches = [...BRAND_FILES, file(406, "Leadership meeting minutes, December 2026.pdf", 312_000, "application/pdf", 901, "2026-12-12T02:00:00Z", 305)];
  return {
    query,
    folders: sorted.filter((f) => f.name.toLowerCase().includes(q)).map((f) => folderCard(f, MINISTRIES)),
    results: matches.filter((r) => r.name.toLowerCase().includes(q)).map((r) => fileEntry(r, PEOPLE, names(FOLDERS))),
  };
}

export type PreviewViewer = "admin" | "leadership";

export function previewFolder(viewer: PreviewViewer, empty: boolean): FolderData {
  const brand = FOLDERS.find((f) => f.id === PREVIEW_FOLDER_ID) as FolderRow;
  const admin = viewer === "admin";
  return {
    folder: folderCard(brand, MINISTRIES),
    files: empty ? [] : BRAND_FILES.map((r) => fileEntry(r, PEOPLE)),
    canUpload: true,
    canDelete: admin,
    deleteNote: admin ? null : ASK_ADMIN_NOTE,
    lockAt: null,
  };
}
