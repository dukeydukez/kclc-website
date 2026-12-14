import { z } from "zod";
import { PHONE_MESSAGE, normalizePhone } from "../phone";

export type ActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; link?: { href: string; label: string } };


/** Trimmed text; blank becomes undefined so optional fields stay optional. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((v) => (v ? v : undefined));

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Enter a valid email address.")
  .pipe(z.email("Enter a valid email address."));

const newPassword = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128, "Use 128 characters or fewer.");

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name.").max(80, "Use 80 characters or fewer."),
  email,
  phone: z
    .string()
    .trim()
    .max(40, PHONE_MESSAGE)
    .optional()
    .transform((v, ctx) => {
      if (!v) return undefined;
      const phone = normalizePhone(v);
      if (phone) return phone;
      ctx.addIssue({ code: "custom", message: PHONE_MESSAGE });
      return z.NEVER;
    }),
  roleTitle: optionalText(80, "Use 80 characters or fewer."),
  ministries: optionalText(300, "Use 300 characters or fewer."),
  password: newPassword,
  turnstileToken: z.string().max(2048).optional().default(""),
});

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password.").max(128, "That email and password don’t match."),
  keepSignedIn: z.string().optional().transform((v) => v === "on" || v === "true"),
  next: z.string().max(2048).optional(),
});

export const emailOnlySchema = z.object({ email, next: z.string().max(2048).optional() });

export const newPasswordSchema = z
  .object({ password: newPassword, confirmPassword: z.string().max(128) })
  .refine((v) => v.password === v.confirmPassword, {
    message: "The passwords don’t match.",
    path: ["confirmPassword"],
  });

export type SignUpInput = z.infer<typeof signUpSchema>;

/** The first message for each top-level field. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  return error.issues.reduce<Record<string, string>>((acc, issue) => {
    const key = String(issue.path[0] ?? "form");
    return key in acc ? acc : { ...acc, [key]: issue.message };
  }, {});
}

/** "Youth, Media\nWorship" -> ["Youth", "Media", "Worship"]. */
export function parseMinistries(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);
}

/** String fields from a form, ignoring files. */
export function formValues(formData: FormData): Record<string, string> {
  return Object.fromEntries(
    [...formData.entries()].filter((e): e is [string, string] => typeof e[1] === "string"),
  );
}
