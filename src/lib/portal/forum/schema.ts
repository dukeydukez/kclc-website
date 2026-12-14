// Validation for forum threads and replies. The database allows a little more
// (title up to 200, thread body up to 20,000); the portal keeps posts shorter.
import { z } from "zod";
import { FORUM_CATEGORY_KEYS } from "./categories";

export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const BODY_MAX = 10_000;

const body = (empty: string) =>
  z.string().trim().min(1, empty).max(BODY_MAX, "Keep it under 10,000 characters.");

export const threadSchema = z.object({
  category: z.enum(FORUM_CATEGORY_KEYS, { message: "Choose a category." }),
  title: z
    .string()
    .trim()
    .min(TITLE_MIN, `Use at least ${TITLE_MIN} characters.`)
    .max(TITLE_MAX, `Use ${TITLE_MAX} characters or fewer.`),
  body: body("Write something to start the thread."),
});

export const replySchema = z.object({ body: body("Write your reply.") });

/** What the forms send. Untrusted: the actions validate it with the schemas above. */
export type ThreadFields = { category: string; title: string; body: string };
export type ReplyFields = { body: string };
