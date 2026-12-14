// Phone numbers as people type them: dashes, spaces, dots and brackets are
// fine. North American numbers are stored as 416-555-0100 (a leading 1 or +1
// is dropped); anything else as + and its digits.

export const PHONE_MESSAGE =
  "Enter a 10-digit phone number, like 416-555-0100. Spaces, dashes and brackets are fine.";

const ALLOWED = /^\+?[0-9()\-. ]+$/;

/** The stored form of a phone number, or null when it isn't one. */
export function normalizePhone(raw: string): string | null {
  const value = raw.trim();
  if (!ALLOWED.test(value)) return null;
  const international = value.startsWith("+");
  const digits = value.replace(/\D/g, "");
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length === 10 && (!international || digits.startsWith("1"))) {
    return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  }
  if (international && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return null;
}
