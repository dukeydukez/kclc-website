import { z } from "zod";
import { PHONE_MESSAGE, normalizePhone } from "../phone";

const FLAGS = ["directoryShowEmail", "directoryShowPhone", "emailAnnouncements", "emailDigest"] as const;
export const MAX_FEED_MINISTRIES = 50;

/** Trimmed text; blank becomes null so a saved value can be cleared. */
const nullableText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v ? v : null));

/** The fields a person may change on their own profile. Anything else is dropped. */
export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(80, "Use 80 characters or fewer."),
  phone: z
    .string()
    .trim()
    .max(40, PHONE_MESSAGE)
    .optional()
    .transform((v, ctx) => {
      if (!v) return null;
      const phone = normalizePhone(v);
      if (phone) return phone;
      ctx.addIssue({ code: "custom", message: PHONE_MESSAGE });
      return z.NEVER;
    }),
  roleTitle: nullableText(80, "Use 80 characters or fewer."),
  directoryShowEmail: z.boolean(),
  directoryShowPhone: z.boolean(),
  emailAnnouncements: z.boolean(),
  emailDigest: z.boolean(),
});

export type ProfileInput = z.infer<typeof profileSchema>;

/**
 * Form values for profileSchema. An unticked checkbox isn't submitted (false);
 * a ticked one sends "on" (true). Any other value is passed through untouched
 * so the schema rejects it.
 */
export function profileInputFromForm(formData: FormData): Record<string, unknown> {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : undefined;
  };
  const flag = (name: string) => {
    const value = formData.get(name);
    if (value === null) return false;
    return value === "on" || value === "true" ? true : value;
  };
  return {
    fullName: text("fullName"),
    phone: text("phone"),
    roleTitle: text("roleTitle"),
    ...Object.fromEntries(FLAGS.map((name) => [name, flag(name)])),
  };
}

/** Ministry filter for the calendar feed: up to 50 distinct UUIDs. Empty means every ministry. */
export const feedMinistriesSchema = z
  .array(z.uuid("Choose ministries from the list."))
  .max(MAX_FEED_MINISTRIES, `Choose ${MAX_FEED_MINISTRIES} ministries or fewer.`)
  .transform((ids) => [...new Set(ids)]);
