// Validation for ministry updates. The database allows a little more (title up
// to 200, body up to 20,000); the portal keeps posts shorter.
import { z } from "zod";

export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const BODY_MAX = 10_000;
/** The form's value for "no ministry". */
export const CHURCH_WIDE_VALUE = "church-wide";

export const PRIORITIES = ["growth", "provision", "impact"] as const;

const title = z
  .string()
  .trim()
  .min(TITLE_MIN, `Use at least ${TITLE_MIN} characters.`)
  .max(TITLE_MAX, `Use ${TITLE_MAX} characters or fewer.`);
const body = z
  .string()
  .trim()
  .min(1, "Write the update.")
  .max(BODY_MAX, "Keep the update under 10,000 characters.");
const priority = z.enum(PRIORITIES, { message: "Choose a Manifest priority or none." }).optional();

export const postSchema = z.object({
  title,
  body,
  ministryId: z.uuid("Choose where to post this.").nullable(),
  priority,
});

/** Edits change the words and the tag; the channel stays where it was posted. */
export const editSchema = z.object({ postId: z.uuid(), title, body, priority });

export type PostValues = z.output<typeof postSchema>;
/** What the form sends. Untrusted: the actions validate it with the schemas above. */
export type PostFields = { title: string; body: string; ministryId: string | null; priority?: string };
export type EditFields = Omit<PostFields, "ministryId"> & { postId: string };

const text = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
};

/** Reads the post form. "church-wide" becomes null; a blank priority becomes none. */
export function postFormValues(fd: FormData): PostFields {
  const ministry = text(fd, "ministryId");
  const tag = text(fd, "priority");
  return {
    title: text(fd, "title"),
    body: text(fd, "body"),
    ministryId: ministry === CHURCH_WIDE_VALUE ? null : ministry,
    priority: tag === "" ? undefined : tag,
  };
}
