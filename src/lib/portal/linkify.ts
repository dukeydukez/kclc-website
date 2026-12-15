// Finds web addresses in plain text, so forum posts can show them as links.
// Only http(s):// and bare www. addresses (which become https://). A link stops
// at whitespace, quotes, angle brackets, backticks and backslashes, so it can't
// break out of an attribute; trailing sentence punctuation and an unbalanced
// closing bracket stay as text. Pure: callers escape and render.

export type LinkSegment = { kind: "text"; value: string } | { kind: "link"; href: string; label: string };

// Bounded: one scan per candidate, at most 2039 characters (a 2048 cap with room
// to spare). Bidi controls (U+061C, U+202A-E, U+2066-9) and invisible characters
// (U+00AD, U+180E, U+200B-F, U+2060-4, U+206A-F, U+FEFF) end a link, so they can't disguise where it goes.
const URL =
  /(?<![A-Za-z0-9.-])(?:https?:\/\/|www\.)[a-z0-9][^\s"'<>`\\\u0000-\u001f\u007f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]{0,2030}/gi;
const TRAILING = ".,!?;:*";

/**
 * Drops trailing punctuation, and closing brackets the link didn't open. Counts
 * brackets once, then adjusts as it trims, so a long run of ")" stays linear.
 */
export function trimEnd(candidate: string): string {
  const opens = { ")": 0, "]": 0 };
  const extra = { ")": 0, "]": 0 };
  for (const c of candidate) {
    if (c === "(") opens[")"] += 1;
    else if (c === "[") opens["]"] += 1;
    else if (c === ")" || c === "]") extra[c] += 1;
  }
  // Closing brackets beyond the opening ones; each trimmed one uses one up.
  extra[")"] -= opens[")"];
  extra["]"] -= opens["]"];
  let end = candidate.length;
  while (end > 0) {
    const c = candidate[end - 1];
    if (TRAILING.includes(c)) end -= 1;
    else if ((c === ")" || c === "]") && extra[c] > 0) {
      extra[c] -= 1;
      end -= 1;
    } else break;
  }
  return candidate.slice(0, end);
}

/** The link target: a bare www. address becomes https://. */
export function toHref(label: string): string {
  return /^www\./i.test(label) ? `https://${label}` : label;
}

export function linkSegments(text: string): LinkSegment[] {
  const out: LinkSegment[] = [];
  let last = 0;
  const push = (value: string) => {
    if (value) out.push({ kind: "text", value });
  };
  for (const match of text.matchAll(URL)) {
    const at = match.index ?? 0;
    const label = trimEnd(match[0]);
    if (!/^(?:https?:\/\/|www\.)[a-z0-9]/i.test(label)) continue;
    push(text.slice(last, at));
    out.push({ kind: "link", href: toHref(label), label });
    last = at + label.length;
  }
  push(text.slice(last));
  return out;
}
