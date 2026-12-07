"use client";

import { upload } from "@vercel/blob/client";
import { useEffect, useId, useRef, useState } from "react";
import { torontoDate } from "@/lib/announcements/schedule";
import {
  MAX_MEDIA_SECONDS,
  MAX_UPLOAD_BYTES,
  UPLOAD_PREFIX,
  type UploadedFile,
} from "@/lib/announcements/schema";
import { FieldError } from "./ui";
import { UploadCheck, useUploadPass } from "./UploadPass";

export interface UploadState {
  files: UploadedFile[];
  busy: boolean;
  failed: boolean;
}

type Status = "checking" | "uploading" | "done" | "error";

interface Item {
  id: string;
  file: File;
  status: Status;
  progress: number;
  error?: string;
  retryable?: boolean;
  result?: UploadedFile;
}

const EXTENSION_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  pdf: "application/pdf",
  mp4: "video/mp4",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  m4a: "audio/x-m4a",
  wav: "audio/wav",
  aac: "audio/aac",
};

const TYPE_ALIASES: Record<string, string> = {
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
  "audio/m4a": "audio/x-m4a",
  "image/jpg": "image/jpeg",
};

/** Normalizes the browser's MIME type, falling back to the file extension. */
function resolveType(file: File, allowed: readonly string[]): string {
  const reported = TYPE_ALIASES[file.type] ?? file.type;
  if (reported && allowed.includes(reported)) return reported;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? reported;
}

/** Keeps display names within the 200-character limit the API enforces. */
function displayName(name: string): string {
  if (name.length <= 200) return name;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot) : "";
  return `${name.slice(0, 200 - ext.length - 1)}…${ext}`;
}

function safeName(name: string): string {
  return name.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").slice(-80) || "file";
}

function isTimed(type: string): boolean {
  return type.startsWith("audio/") || type.startsWith("video/");
}

/** Reads a media file's length in the browser. Resolves null if it can't be read. */
function readDuration(file: File, type: string): Promise<number | null> {
  return new Promise((resolve) => {
    const el = document.createElement(type.startsWith("video/") ? "video" : "audio");
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : null);
    el.onerror = () => done(null);
    el.src = url;
  });
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function FileUploadField({
  id,
  label,
  accept,
  allowedTypes,
  maxFiles,
  help,
  error,
  onChange,
}: {
  id: string;
  label: string;
  accept: string;
  allowedTypes: readonly string[];
  maxFiles: number;
  help: string;
  error?: string;
  onChange: (state: UploadState) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [pickError, setPickError] = useState<string>();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const { getPass, invalidate, owner, interactive } = useUploadPass();
  const waitingForTick = interactive && owner === id;

  useEffect(() => {
    onChangeRef.current({
      files: items.flatMap((i) => (i.result ? [i.result] : [])),
      busy: items.some((i) => i.status === "checking" || i.status === "uploading"),
      failed: items.some((i) => i.status === "error"),
    });
  }, [items]);

  const patch = (id: string, changes: Partial<Item>) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...changes } : i)));

  async function start(item: Item) {
    const type = resolveType(item.file, allowedTypes);
    patch(item.id, { status: "checking", progress: 0, error: undefined, retryable: false });

    let durationSec: number | undefined;
    if (isTimed(type)) {
      const seconds = await readDuration(item.file, type);
      if (seconds !== null && seconds > MAX_MEDIA_SECONDS + 0.5) {
        patch(item.id, {
          status: "error",
          retryable: false,
          error: `This is ${Math.round(seconds)} seconds long. Announcements are ${MAX_MEDIA_SECONDS} seconds max (45 is ideal). Please trim it and try again.`,
        });
        return;
      }
      durationSec = seconds ?? undefined;
    }

    // A pass is tied to the connection that earned it. If the phone's IP changed
    // (Wi-Fi to cellular, iCloud Private Relay), the first try is refused: earn a
    // fresh pass and try once more before showing an error.
    for (let attempt = 1; attempt <= 2; attempt++) {
      let pass: string | null;
      try {
        pass = await getPass(id);
      } catch (error) {
        patch(item.id, {
          status: "error",
          retryable: true,
          error: error instanceof Error && error.message ? error.message : "Complete the security check and try again.",
        });
        return;
      }

      patch(item.id, { status: "uploading", progress: 0 });
      try {
        const pathname = `${UPLOAD_PREFIX}${torontoDate(new Date())}/${safeName(item.file.name)}`;
        const blob = await upload(pathname, item.file, {
          access: "public",
          handleUploadUrl: "/api/announcements/upload",
          contentType: type,
          multipart: item.file.size > 20 * 1024 * 1024,
          clientPayload: pass ?? undefined,
          onUploadProgress: ({ percentage }) => patch(item.id, { progress: percentage }),
        });
        patch(item.id, {
          status: "done",
          progress: 100,
          result: {
            url: blob.url,
            pathname: blob.pathname,
            name: displayName(item.file.name),
            size: item.file.size,
            contentType: type,
            durationSec,
          },
        });
        return;
      } catch {
        invalidate(); // a refused pass shouldn't be reused
        if (pass !== null && attempt === 1) continue;
        patch(item.id, { status: "error", retryable: true, error: "Upload didn’t finish. Check your connection and try again." });
        return;
      }
    }
  }

  function handlePick(list: FileList | null) {
    setPickError(undefined);
    if (!list?.length) return;
    const room = maxFiles - items.length;
    const picked = Array.from(list).slice(0, Math.max(room, 0));
    if (list.length > room) setPickError(`You can add up to ${maxFiles} file${maxFiles > 1 ? "s" : ""} here.`);

    const accepted: Item[] = [];
    for (const file of picked) {
      const type = resolveType(file, allowedTypes);
      if (!allowedTypes.includes(type)) {
        setPickError(`${file.name} isn’t a supported file type.`);
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setPickError(`${file.name} is over 100 MB.`);
        continue;
      }
      accepted.push({ id: crypto.randomUUID(), file, status: "checking", progress: 0 });
    }
    setItems((prev) => [...prev, ...accepted]);
    accepted.forEach((item) => void start(item));
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div id={id} tabIndex={-1} className="scroll-mt-32 outline-none">
      <p className="block text-sm font-medium text-navy">{label}</p>
      {items.length < maxFiles && (
        <label
          htmlFor={inputId}
          className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-offwhite has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-navy px-4 py-6 text-center transition-colors hover:border-navy"
        >
          <span className="text-sm font-semibold text-navy">Tap to choose {maxFiles > 1 ? "files" : "a file"}</span>
          <span className="mt-1 text-xs text-subtext">{help}</span>
          <input
            id={inputId}
            ref={inputRef}
            type="file"
            accept={accept}
            multiple={maxFiles > 1}
            className="sr-only"
            onChange={(e) => handlePick(e.target.files)}
          />
        </label>
      )}

      {items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-silver/50 bg-white p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-navy">{item.file.name}</p>
                  <p className="text-xs text-subtext" aria-live="polite">
                    {formatSize(item.file.size)}
                    {item.status === "checking" && (waitingForTick ? " · Tick the box below to finish uploading" : " · Checking…")}
                    {item.status === "uploading" && ` · Uploading ${Math.round(item.progress)}%`}
                    {item.status === "done" && " · Uploaded"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {item.status === "error" && item.retryable && (
                    <button type="button" onClick={() => void start(item)} className="rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white">
                      Retry
                    </button>
                  )}
                  {item.status !== "uploading" && item.status !== "checking" && (
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
                      className="rounded-md border border-silver/70 px-3 py-1.5 text-xs font-semibold text-navy hover:border-burgundy hover:text-burgundy"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {item.status === "uploading" && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-silver/40">
                  <div className="h-full origin-left bg-gold transition-transform" style={{ transform: `scaleX(${item.progress / 100})` }} />
                </div>
              )}
              {item.error && (
                <p role="alert" className="mt-2 text-pretty text-sm text-burgundy">
                  {item.error}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <UploadCheck fieldId={id} />
      <FieldError id={`${id}-error`} message={pickError ?? error} />
    </div>
  );
}
