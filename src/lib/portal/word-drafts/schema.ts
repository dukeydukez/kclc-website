// What the Mac job posts to the draft door. Untrusted: the route validates it with this.
import { z } from "zod";
import { TITLE_MAX, TITLE_MIN } from "../forum/schema";

export const BODY_MAX = 9000;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);

const serviceDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }, "Not a real calendar date.");

const youtubeUrl = z
  .string()
  .trim()
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && YOUTUBE_HOSTS.has(url.hostname) && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Use an https YouTube link.")
  .transform((value) => new URL(value).href);

// A draft is for one Sunday service. UTC day 0 for that calendar date, so no time zone can shift it.
const sunday = serviceDate.refine((value) => new Date(value + "T00:00:00Z").getUTCDay() === 0, "Use a Sunday.");

// A flag is what the job doubted: plain text, or text plus the exact words from
// the draft it's about, so the review page can show where they are.
const flagText = z.string().trim().min(1).max(300);
const quoteText = z.string().trim().min(1).max(200);
const flag = z.union([flagText, z.object({ text: flagText, quote: quoteText.optional() })]);
// What normalizeFlags reads back: also an already-normalized flag, whose quote may be null.
const storedFlag = z.union([flagText, z.object({ text: flagText, quote: quoteText.nullish() })]);

export type FlagInput = z.infer<typeof flag>;
export type DraftFlag = { text: string; quote: string | null };

/** Any stored or sent flag list as { text, quote }; anything malformed is dropped. */
export function normalizeFlags(value: unknown): DraftFlag[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = storedFlag.safeParse(item);
    if (!parsed.success) return [];
    return typeof parsed.data === "string" ? [{ text: parsed.data, quote: null }] : [{ text: parsed.data.text, quote: parsed.data.quote ?? null }];
  });
}

export const wordDraftInput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("draft"),
    serviceDate: sunday,
    title: z.string().trim().min(TITLE_MIN).max(TITLE_MAX),
    body: z.string().trim().min(1).max(BODY_MAX),
    summary: z.string().trim().max(600),
    flags: z.array(flag).max(20),
    videoUrl: youtubeUrl,
    preacher: z.string().trim().min(1).max(120),
  }),
  z.object({
    kind: z.literal("failed"),
    serviceDate,
    reason: z.string().trim().min(1).max(500),
  }),
]);

export type WordDraftInput = z.infer<typeof wordDraftInput>;
