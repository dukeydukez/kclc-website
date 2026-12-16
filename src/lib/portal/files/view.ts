// Pure shaping of folder and file rows for the library screens. Shared by the
// live loaders and the dev preview fixtures.
import type { FolderVisibility } from "../database.aliases";
import { formatBytes } from "./rules";

export type FolderRow = {
  id: string;
  name: string;
  ministry_id: string | null;
  visibility: FolderVisibility;
  sort_order: number;
  /** Needs the two-step unlock to open. Missing means false. */
  sensitive?: boolean;
};
export type FileRow = {
  id: string;
  folder_id: string;
  name: string;
  size_bytes: number;
  mime: string;
  uploaded_by: string | null;
  created_at: string;
  /** Read by the loaders to sign thumbnails; never copied onto a FileEntry. */
  storage_path?: string;
};

/** "pdf" and "image" open in the browser; everything else is download only. */
export type Preview = "pdf" | "image" | null;

export type FolderCard = {
  id: string;
  name: string;
  /** "Church-wide" or the ministry's name. */
  owner: string;
  churchWide: boolean;
  access: string;
  /** Needs the two-step unlock to open. */
  sensitive: boolean;
};

export type FileEntry = {
  id: string;
  name: string;
  kind: string;
  size: string;
  uploadedBy: string;
  uploadedOn: string;
  /** Set on search results, which span folders. */
  folder?: { id: string; name: string };
  preview: Preview;
  /** A short-lived signed thumbnail link, images only. */
  thumbUrl?: string;
};

// HEIC/HEIF is left out: most browsers can't render it.
const PREVIEW_IMAGES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function previewOf(mime: string): Preview {
  const m = mime.toLowerCase();
  if (m === "application/pdf") return "pdf";
  return PREVIEW_IMAGES.has(m) ? "image" : null;
}

const ACCESS: Record<FolderVisibility, string> = {
  all: "All staff",
  leadership: "Leadership only",
  ministry: "This ministry only",
};

const FORMER = "A former member";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", month: "long", day: "numeric", year: "numeric" });

/** "December 3, 2026" in Toronto. */
export function formatDay(iso: string): string {
  return DAY.format(new Date(iso));
}

export function kindOf(mime: string): string {
  if (mime === "application/pdf") return "PDF";
  if (/word/.test(mime) || mime === "application/msword") return "Word";
  if (/spreadsheet|excel/.test(mime)) return "Excel";
  if (/presentation|powerpoint/.test(mime)) return "PowerPoint";
  if (mime.startsWith("image/")) return "Image";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.startsWith("video/")) return "Video";
  return "File";
}

export function folderCard(row: FolderRow, ministries: ReadonlyMap<string, string>): FolderCard {
  const churchWide = row.ministry_id === null;
  return {
    id: row.id,
    name: row.name,
    owner: churchWide ? "Church-wide" : (ministries.get(row.ministry_id ?? "") ?? "Ministry"),
    churchWide,
    access: ACCESS[row.visibility],
    sensitive: row.sensitive === true,
  };
}

/** Church-wide folders first, then by sort order and name. */
export function sortFolders(rows: readonly FolderRow[]): FolderRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(a.ministry_id !== null) - Number(b.ministry_id !== null) ||
      a.sort_order - b.sort_order ||
      a.name.localeCompare(b.name),
  );
}

export function fileEntry(
  row: FileRow,
  people: ReadonlyMap<string, string>,
  folders?: ReadonlyMap<string, string>,
): FileEntry {
  const folderName = folders?.get(row.folder_id);
  return {
    id: row.id,
    name: row.name,
    kind: kindOf(row.mime),
    size: formatBytes(row.size_bytes),
    uploadedBy: (row.uploaded_by && people.get(row.uploaded_by)) || FORMER,
    uploadedOn: formatDay(row.created_at),
    preview: previewOf(row.mime),
    ...(folderName ? { folder: { id: row.folder_id, name: folderName } } : {}),
  };
}

/** Escapes LIKE wildcards so a search for "50%" finds that text, not everything. */
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** The search box value: trimmed, capped, or "" for none. */
export function parseQuery(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}
