// Where a file goes when it doesn't open while viewing as someone. The
// view-as file route redirects here instead of answering with bare JSON, so
// the admin lands on a portal page with the banner (and Exit) still on it.
// The page shows fixed copy chosen by a short reason in the URL, never text
// from the URL itself.
import { z } from "zod";
import { SENSITIVE_CLOSED } from "../files/copy";

export const FILE_NOT_OPENED_PATH = "/portal/files/not-opened";

/** Page copy. "missing" matches fileLink's NOT_FOUND; route.test.ts checks they stay equal. */
const FILE_NOT_FOUND = "We couldn’t find that file.";
/** On the not-opened page there's no Download, so the line stops before fileLink's advice. */
const PAGE_NO_PREVIEW = "This file can’t be previewed.";
const FILE_BAD_LINK = "That link isn’t right. Go back and try again.";
const FILE_UNAVAILABLE = "We couldn’t open that file. Please try again.";

const reasonSchema = z.enum(["sensitive", "missing", "preview", "link", "unavailable"]);
export type NotOpenedReason = z.infer<typeof reasonSchema>;

export const NOT_OPENED_COPY: Readonly<Record<NotOpenedReason, string>> = {
  sensitive: SENSITIVE_CLOSED,
  missing: FILE_NOT_FOUND,
  preview: PAGE_NO_PREVIEW,
  link: FILE_BAD_LINK,
  unavailable: FILE_UNAVAILABLE,
};

export function notOpenedHref(reason: NotOpenedReason): string {
  return `${FILE_NOT_OPENED_PATH}?${new URLSearchParams({ why: reason }).toString()}`;
}

/** The ?why= value as a reason; a missing or unknown one reads as not found. */
export function parseNotOpenedReason(raw: string | string[] | undefined): NotOpenedReason {
  const parsed = reasonSchema.safeParse(Array.isArray(raw) ? raw[0] : raw);
  return parsed.success ? parsed.data : "missing";
}
