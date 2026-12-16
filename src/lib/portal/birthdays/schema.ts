import { z } from "zod";
import { isValidMonthDay } from "./dates";

export const PREFERRED_NAME_MAX = 60;
const YEAR_MIN = 1900;

/** Control, invisible-format and bidi characters. Mirrors portal.set_my_details. */
export const INVISIBLE =
  /[\u0000-\u001f\u007f-\u009f\u00AD\u061C\u180E\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/;

const preferredName = z
  .string()
  .trim()
  .max(PREFERRED_NAME_MAX, `Use ${PREFERRED_NAME_MAX} characters or fewer.`)
  .refine((v) => !INVISIBLE.test(v), "Use plain letters, numbers and punctuation only.")
  .transform((v) => (v === "" ? null : v));

/** The About you form. `currentYear` is the Toronto year; pass it so tests stay deterministic. */
export function detailsSchemaFor(currentYear: number) {
  const shared = z
    .object({
      share: z.literal(true),
      month: z.number().int(),
      day: z.number().int(),
      year: z.number().int().nullable().optional(),
    })
    .superRefine((b, ctx) => {
      if (!isValidMonthDay(b.month, b.day)) {
        ctx.addIssue({ code: "custom", path: ["day"], message: "That isn\u2019t a real date." });
        return;
      }
      if (b.year == null) return;
      if (b.year < YEAR_MIN || b.year > currentYear) {
        ctx.addIssue({
          code: "custom",
          path: ["year"],
          message: `Use a year from ${YEAR_MIN} to ${currentYear}.`,
        });
      } else if (!isValidMonthDay(b.month, b.day, b.year)) {
        ctx.addIssue({ code: "custom", path: ["year"], message: "February 29 needs a leap year." });
      }
    });

  return z.object({
    preferredName,
    birthday: z.discriminatedUnion("share", [z.object({ share: z.literal(false) }), shared]),
  });
}

export type DetailsInput = z.output<ReturnType<typeof detailsSchemaFor>>;

const text = (formData: FormData, key: string): string => {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
};

/** A whole-number field: blank is undefined, anything else goes to Number so Zod rejects "abc". */
const num = (value: string): number | undefined => (value.trim() === "" ? undefined : Number(value));

/** Raw form data in the shape the schema parses. Does no validation. */
export function detailsInputFromForm(formData: FormData): unknown {
  const name = text(formData, "preferredName");
  const share = text(formData, "share");
  if (share === "no") return { preferredName: name, birthday: { share: false } };
  if (share !== "yes") return { preferredName: name, birthday: {} };
  return {
    preferredName: name,
    birthday: {
      share: true,
      month: num(text(formData, "month")),
      day: num(text(formData, "day")),
      year: num(text(formData, "year")) ?? null,
    },
  };
}
