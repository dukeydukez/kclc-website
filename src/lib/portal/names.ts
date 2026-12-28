/**
 * A person's name for display: every hyphen becomes a non-breaking hyphen
 * (U+2011), so "Adeyemi-Williamson" never wraps at its own hyphen. Spaces stay,
 * so a long name can still wrap between words. Use it for visible text only;
 * accessible names and alt text keep the stored name.
 */
export const unbreakableName = (name: string) => name.replace(/-/g, "‑");

/** Titles skipped at the start of a name when another word follows: "Pastor Marcus Reid" -> "Marcus". */
const HONORIFIC =
  /^(pastor|rev|reverend|elder|deacon|deaconess|minister|bishop|apostle|evangelist|dr|mr|mrs|ms|miss|sister|brother|sis|bro)\.?$/i;

/** Every line break (CR, LF, U+2028, U+2029, NEL) becomes one space; the ends are trimmed. */
export const oneLine = (value: string) => value.replace(/[\r\n\p{Zl}\p{Zp}\u0085]+/gu, " ").trim();

/**
 * The first word of the name, past one leading honorific. Invisible format
 * characters (zero-width spaces, joiners, soft hyphens) are dropped first.
 * Null for a blank name, or a first word ending in a comma ("Smith, Keisha").
 */
export function firstName(value: string): string | null {
  const words = oneLine(value.replace(/\p{Cf}/gu, "")).split(/\s+/).filter(Boolean);
  const first = words.length > 1 && HONORIFIC.test(words[0]) ? words[1] : words[0];
  return !first || first.endsWith(",") ? null : first;
}

/** How a person with a blank stored name is referred to mid-sentence. */
export const UNNAMED_PERSON = "this person";

/**
 * "Celine Robinson" -> "Celine R.": the first name (past an honorific), then the
 * last word's initial and a full stop. A one-word name stays as it is; a name
 * firstName() can't split ("Smith, Keisha") stays whole. A blank name is
 * UNNAMED_PERSON, never an empty or odd string.
 */
export function shortName(fullName: string): string {
  const clean = oneLine(fullName.replace(/\p{Cf}/gu, ""));
  if (!clean) return UNNAMED_PERSON;
  const first = firstName(clean);
  if (!first) return clean;
  const words = clean.split(/\s+/);
  const last = words[words.length - 1];
  if (words.indexOf(first) === words.length - 1) return first;
  const initial = Array.from(last)[0] ?? "";
  return `${first} ${initial}.`;
}
