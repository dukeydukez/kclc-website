// Finds web addresses in plain text, so forum posts can show them as links.
// Only http(s):// and bare www. addresses (which become https://). A link stops
// at whitespace, quotes, angle brackets, backticks and backslashes, so it can't
// break out of an attribute; trailing sentence punctuation and an unbalanced
// closing bracket stay as text. Pure: callers escape and render.

export type LinkSegment = { kind: "text"; value: string } | { kind: "link"; href: string; label: string };

const MAX_LINK = 2048;
// Bounded: one scan per candidate, capped at MAX_LINK characters.
const URL = /(?<![A-Za-z0-9_.-])(?:https?:\/\/|www\.)[a-z0-9][^\s"'<>`\\\u0000-\u001f\u007f]{0,2030}/gi;
const TRAILING = /[.,!?;:*]$/;

const count = (s: string, c: string) => s.split(c).length - 1;

/** Drops trailing punctuation, and a closing bracket the link didn't open. */
function trimEnd(candidate: string): string {
  let url = candidate;
  for (;;) {
    if (TRAILING.test(url)) url = url.slice(0, -1);
    else if (url.endsWith(")") && count(url, ")") > count(url, "(")) url = url.slice(0, -1);
    else if (url.endsWith("]") && count(url, "]") > count(url, "[")) url = url.slice(0, -1);
    else return url;
  }
}

export function linkSegments(text: string): LinkSegment[] {
  const out: LinkSegment[] = [];
  let last = 0;
  const push = (value: string) => {
    if (value) out.push({ kind: "text", value });
  };
  for (const match of text.matchAll(URL)) {
    const at = match.index ?? 0;
    const label = trimEnd(match[0]).slice(0, MAX_LINK);
    if (!/^(?:https?:\/\/|www\.)[a-z0-9]/i.test(label)) continue;
    push(text.slice(last, at));
    const href = /^www\./i.test(label) ? `https://${label}` : label;
    out.push({ kind: "link", href, label });
    last = at + label.length;
  }
  push(text.slice(last));
  return out;
}
