import { z } from "zod";

export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 1000;

export const contactSchema = z.object({
  toProfileId: z.uuid("Choose someone to contact."),
  message: z
    .string()
    .trim()
    .min(MESSAGE_MIN, "Write at least 10 characters.")
    .max(MESSAGE_MAX, "Keep it to 1,000 characters or fewer."),
});

export type ContactFields = { toProfileId: string; message: string };

/** Neutral on purpose: never says whether it was the limit or the person. */
export const CONTACT_LIMIT_MESSAGE =
  "You’ve reached the limit of 5 messages an hour, or this person can’t be contacted. Try again later.";
