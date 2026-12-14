// The initials circle shown when someone has no picture, or theirs won't load.
// Colours come from the KCLC palette, picked by name so each person always
// gets the same circle, and every pair passes AA (4.5:1) for its text.

/** Hex values (for the contrast test) and the matching theme-token classes (for rendering). */
export type InitialsColour = { bg: string; fg: string; className: string };

export const INITIALS_COLOURS: readonly InitialsColour[] = [
  { bg: "#131537", fg: "#FFFFFF", className: "bg-navy text-white" },
  { bg: "#6B2640", fg: "#FFFFFF", className: "bg-burgundy text-white" },
  { bg: "#E8B820", fg: "#131537", className: "bg-gold text-navy" },
  { bg: "#F5F5F0", fg: "#6B2640", className: "bg-offwhite text-burgundy" },
  { bg: "#1A1D4A", fg: "#E8B820", className: "bg-navy-light text-gold" },
];

/**
 * A 1px edge on every initials circle, in the form-control line token
 * (4.1:1 on white, 3.8:1 on off-white), so a light fill such as off-white
 * (1.09:1 on white) or gold (1.86:1) never melts into a white card.
 */
export const INITIALS_EDGE = { hex: "#7C7D8F", className: "border border-line" } as const;

/** The first letter or digit of a word, skipping leading punctuation. */
const lead = (word: string) => word.match(/[\p{L}\p{N}]/u)?.[0] ?? "";

/** Up to two letters: the first and last words' first letters, uppercased. "?" for a blank name. */
export function initialsFor(name: string): string {
  const words = name.normalize("NFC").trim().split(/\s+/).map(lead).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length > 1 ? words[0] + words[words.length - 1] : words[0];
  return letters.toLocaleUpperCase("en-CA");
}

/** The same pair for the same name, every time. */
export function colourFor(name: string): InitialsColour {
  const hash = Array.from(name.normalize("NFC").trim()).reduce((h, ch) => (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0, 7);
  return INITIALS_COLOURS[hash % INITIALS_COLOURS.length];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
