// Pure upload rules for the file library, shared by the upload form and the
// server actions. The bucket enforces the same size and type list
// (supabase/migrations/20261214000200_portal_content.sql); these checks give a
// clear message first and also tie the extension to the MIME type, which the
// bucket can't do.

/** The private storage bucket for the library. */
export const BUCKET = "portal-files";

/** 50 MB, matching storage.buckets.file_size_limit and files.size_bytes. */
export const MAX_BYTES = 52_428_800;

/** Extension to the MIME types a browser may report for it. */
const TYPES: Readonly<Record<string, readonly string[]>> = {
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  heic: ["image/heic"],
  mp3: ["audio/mpeg"],
  m4a: ["audio/mp4", "audio/x-m4a"],
  wav: ["audio/wav", "audio/x-wav"],
  mp4: ["video/mp4"],
  mov: ["video/quicktime"],
};

/** Every MIME type the library accepts. Mirrors the bucket's allowed_mime_types. */
export const ALLOWED_MIME: readonly string[] = [...new Set(Object.values(TYPES).flat())];

/** Never accepted, whatever MIME type the browser claims. */
const BLOCKED_EXTENSIONS: readonly string[] = ["html", "htm", "svg", "js", "exe"];

/** The `accept` attribute for the file input. */
export const ACCEPT = Object.keys(TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

export const ALLOWED_SUMMARY = "PDF, Word, Excel, PowerPoint, JPEG, PNG, WebP, HEIC, MP3, M4A, WAV, MP4 or MOV";

const STEM_MAX = 100;
const DISPLAY_MAX = 255;
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

export type UploadInput = { name: string; size: number; mime: string };
export type UploadCheck = { ok: true; safeName: string } | { ok: false; error: string };

/** The last path segment, whichever slash the browser or OS used. */
function baseName(name: string): string {
  const parts = name.split(/[\\/]/);
  return parts[parts.length - 1] ?? "";
}

function splitExtension(base: string): { stem: string; ext: string } {
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return { stem: base, ext: "" };
  return { stem: base.slice(0, dot), ext: base.slice(dot + 1).toLowerCase() };
}

function extensionOf(name: string): string {
  return splitExtension(baseName(name).trim()).ext;
}

/**
 * A storage-safe file name: no path, ASCII letters, digits and underscores,
 * with every other run of characters turned into one hyphen.
 * "../Board Mins (Dec).pdf" becomes "Board-Mins-Dec.pdf".
 */
export function safeNameOf(name: string): string {
  const { stem, ext } = splitExtension(baseName(name).trim());
  const ascii = stem.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const cleaned = ascii
    .replace(/[^A-Za-z0-9_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, STEM_MAX)
    .replace(/-+$/, "");
  const safeExt = ext.replace(/[^a-z0-9]/g, "");
  return `${cleaned || "file"}${safeExt ? `.${safeExt}` : ""}`;
}

/** The name people see in the library: the original base name, trimmed. */
export function displayName(name: string): string {
  return baseName(name).trim().slice(0, DISPLAY_MAX);
}

/** The canonical MIME type for a file name's extension, or null when it isn't allowed. */
export function mimeForName(name: string): string | null {
  return TYPES[extensionOf(name)]?.[0] ?? null;
}

export function validateUpload({ name, size, mime }: UploadInput): UploadCheck {
  const ext = extensionOf(name);
  if (!displayName(name)) return { ok: false, error: "Choose a file to upload." };
  if (BLOCKED_EXTENSIONS.includes(ext)) {
    return { ok: false, error: "Web pages, SVG images, scripts and programs can’t be uploaded." };
  }
  const allowed = TYPES[ext];
  if (!allowed) return { ok: false, error: `This type of file isn’t allowed. Upload a ${ALLOWED_SUMMARY} file.` };
  if (!allowed.includes(mime.trim().toLowerCase())) {
    return { ok: false, error: "This file’s type doesn’t match its name. Save it again and try once more." };
  }
  if (!Number.isSafeInteger(size) || size <= 0) return { ok: false, error: "This file is empty." };
  if (size > MAX_BYTES) return { ok: false, error: "This file is over 50 MB. Upload a smaller copy." };
  return { ok: true, safeName: safeNameOf(name) };
}

/** `<folderId>/<uuid>-<safeName>`. The first segment decides access in storage. */
export function storagePathFor(folderId: string, safeName: string): string {
  return `${folderId.toLowerCase()}/${crypto.randomUUID()}-${safeName}`;
}

/** Whether `path` is exactly what storagePathFor would make for this folder and name. */
export function isUploadPathFor(path: string, folderId: string, safeName: string): boolean {
  const folder = folderId.toLowerCase();
  if (!new RegExp(`^${UUID}$`).test(folder)) return false;
  const escaped = safeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${folder}/${UUID}-${escaped}$`).test(path);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return `${mb} MB`;
}
