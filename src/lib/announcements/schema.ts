import { z } from "zod";
import { MAX_RUN_SUNDAYS, isValidSunday, weeksBetween } from "./schedule";

/** Announcements run 60 seconds max, 45 seconds target, read at about 150 words a minute. */
export const WORDS_PER_MINUTE = 150;
export const SCRIPT_MAX_WORDS = 150;
export const SCRIPT_TARGET_WORDS = 110;
export const MAX_MEDIA_SECONDS = 60;
/** Server-side tolerance for browser-reported durations. */
const MAX_MEDIA_SECONDS_SERVER = 61;

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const UPLOAD_PREFIX = "announcements/";

export const DESIGN_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/pdf",
  "video/mp4",
  "video/quicktime",
] as const;
export const AUDIO_TYPES = [
  "audio/mpeg",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
] as const;
export const ALLOWED_UPLOAD_TYPES: readonly string[] = [...DESIGN_TYPES, ...AUDIO_TYPES];

export const PLACEMENTS = {
  screens: "Sunday screens (slide loop)",
  spoken: "Spoken in service",
  social: "Social media",
  web: "Website or newsletter",
} as const;
export type Placement = keyof typeof PLACEMENTS;

const BLOB_HOST_SUFFIX = ".public.blob.vercel-storage.com";

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function secondsForWords(words: number): number {
  return Math.round((words / WORDS_PER_MINUTE) * 60);
}

export function isAllowedBlobUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(BLOB_HOST_SUFFIX);
  } catch {
    return false;
  }
}

/**
 * Public host of our own Blob store, derived from the read-write token
 * (format vercel_blob_rw_<storeId>_<secret>). Server-side only.
 */
export function blobStoreHost(token: string | undefined): string | null {
  const match = token?.match(/^vercel_blob_rw_([A-Za-z0-9]+)_/);
  return match ? `${match[1].toLowerCase()}${BLOB_HOST_SUFFIX}` : null;
}

function urlMatchesPathname(url: string, pathname: string): boolean {
  try {
    return new URL(url).pathname === `/${pathname}`;
  } catch {
    return false;
  }
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

export const uploadedFileSchema = z.object({
  url: z.string().refine(isAllowedBlobUrl, "File link is not from our upload storage."),
  pathname: z.string().startsWith(UPLOAD_PREFIX),
  name: z.string().min(1).max(200),
  size: z.number().int().nonnegative().max(MAX_UPLOAD_BYTES),
  contentType: z.string().max(100),
  durationSec: z
    .number()
    .nonnegative()
    .max(MAX_MEDIA_SECONDS_SERVER, `Audio and video must be ${MAX_MEDIA_SECONDS} seconds or less.`)
    .optional(),
}).refine((f) => urlMatchesPathname(f.url, f.pathname), "File link doesn't match the uploaded file.");
export type UploadedFile = z.infer<typeof uploadedFileSchema>;

const sunday = z.string().refine(isValidSunday, "Choose a Sunday.");

export const announcementSchema = z
  .object({
    name: z.string().trim().min(1, "Your name is required.").max(120),
    email: z.string().trim().email("Enter a valid email.").max(200),
    phone: optionalText(40),
    ministry: z.string().trim().min(1, "Your ministry or department is required.").max(120),
    title: z.string().trim().min(1, "Give the announcement a title.").max(120),
    description: z.string().trim().min(1, "Tell us what's happening.").max(2000),
    eventDate: optionalText(10),
    eventTime: optionalText(40),
    location: optionalText(200),
    nextStep: z.string().trim().min(1, "Tell us the one thing people should do.").max(300),
    link: z
      .string()
      .trim()
      .max(500)
      .refine(isHttpsUrl, "Enter a full link starting with https://")
      .optional()
      .or(z.literal("")),
    startSunday: sunday,
    endSunday: sunday,
    placements: z
      .array(z.enum(["screens", "spoken", "social", "web"]))
      .min(1, "Choose at least one place for it to appear."),
    designChoice: z.enum(["have", "need", "none"]),
    designFiles: z.array(uploadedFileSchema).max(3).default([]),
    designBrief: optionalText(1500),
    referenceFiles: z.array(uploadedFileSchema).max(3).default([]),
    audioChoice: z.enum(["script", "recorded", "none"]),
    script: optionalText(2000),
    audioFile: uploadedFileSchema.optional(),
    notes: optionalText(1500),
    website: z.string().optional(), // honeypot
    elapsedMs: z.number().optional(), // time spent on the form, measured in the browser
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });

    if (v.endSunday < v.startSunday) {
      issue("endSunday", "The last Sunday can't be before the first.");
    } else if (weeksBetween(v.startSunday, v.endSunday) > MAX_RUN_SUNDAYS - 1) {
      issue("endSunday", `Announcements can run for up to ${MAX_RUN_SUNDAYS} Sundays.`);
    }

    if (v.designChoice === "have" && v.designFiles.length === 0) {
      issue("designFiles", "Upload your design, or choose another option.");
    }
    if (v.designChoice === "need" && !v.designBrief && v.referenceFiles.length === 0) {
      issue("designBrief", "Describe the design you have in mind.");
    }

    if (v.audioChoice === "script") {
      const words = wordCount(v.script ?? "");
      if (words === 0) issue("script", "Write your script, or choose another option.");
      if (words > SCRIPT_MAX_WORDS) {
        issue("script", `Keep the script to ${SCRIPT_MAX_WORDS} words (about ${MAX_MEDIA_SECONDS} seconds).`);
      }
    }
    if (v.audioChoice === "recorded" && !v.audioFile) {
      issue("audioFile", "Upload your recording, or choose another option.");
    }
  });

export type AnnouncementInput = z.infer<typeof announcementSchema>;
