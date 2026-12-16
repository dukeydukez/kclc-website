import { z } from "zod";
import { EMAIL_MAX, NAME_MAX, TEXT_MAX } from "./limits";
import { SERVICE_LABELS } from "./services";

const REQUIRED = "Name and email are required.";

const servicesSchema = z
  .array(z.enum(SERVICE_LABELS, { error: "Please choose services from the list." }))
  .max(SERVICE_LABELS.length, "Please choose services from the list.");

export const contactSchema = z.object({
  name: z
    .string(REQUIRED)
    .trim()
    .min(1, REQUIRED)
    .max(NAME_MAX, `Please keep your name under ${NAME_MAX} characters.`)
    // The name goes into the staff email's subject line, so no line breaks or control characters.
    .refine((value) => !/[\p{Cc}\u2028\u2029]/u.test(value), "Please enter your name on one line."),
  email: z
    .string(REQUIRED)
    .trim()
    .min(1, REQUIRED)
    .max(EMAIL_MAX, "Please enter a valid email address.")
    .pipe(z.email("Please enter a valid email address.")),
  formType: z.enum(["message", "service-request"]).default("message"),
  message: z.string().max(TEXT_MAX, `Please keep your message under ${TEXT_MAX} characters.`).optional(),
  details: z.string().max(TEXT_MAX, `Please keep the details under ${TEXT_MAX} characters.`).optional(),
  services: servicesSchema.optional(),
  // Newsletter opt-in (CASL): unticked unless the visitor ticks it. JSON sends a
  // boolean; multipart sends "true"/"false", or "on" from a native checkbox.
  newsletter: z
    .union([z.boolean(), z.enum(["true", "on", "false"]).transform((value) => value !== "false")])
    .default(false),
});

export type ContactInput = z.infer<typeof contactSchema>;

/** The services field of the multipart form: a JSON array of labels, sent as a string. */
export const servicesFieldSchema = z
  .string()
  .max(2000, "Please choose services from the list.")
  .transform((value, ctx) => {
    if (!value) return [];
    try {
      return JSON.parse(value) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Please choose services from the list." });
      return z.NEVER;
    }
  })
  .pipe(servicesSchema);
