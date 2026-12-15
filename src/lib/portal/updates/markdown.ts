// A small, safe Markdown subset for update bodies: paragraphs, line breaks,
// **bold**, *italic* or _italic_, bulleted and numbered lists, and
// [links](https://...) or [links](mailto:...). Everything else is text. With
// `autolink` (the forum), bare http(s):// and www. addresses become links too.
//
// Safety model: no raw HTML survives. Every piece of text is HTML-escaped
// before any markup is added, entities are never decoded, and a link is only
// emitted when its raw URL starts with https:// or mailto: and contains no
// quotes, angle brackets, backslashes, whitespace or control characters.
// Autolinks (forum only) follow linkify.ts: http(s):// or www. only, with the
// same stop characters, and are escaped like everything else.
// The output is the only HTML the updates screens pass to
// dangerouslySetInnerHTML.

import { linkSegments, toHref, trimEnd } from "../linkify";
import { bindScripture } from "../scripture";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

// Bounded and non-nesting: a label can't contain "[" or "]" and a URL can't
// contain "(", ")" or whitespace, so each "[" scans at most 500 + 2048
// characters and stops at the next bracket. The old `[^\]\n]+` let "[" back
// in and went quadratic on a run of "[".
const LINK = /\[([^\[\]\n]{1,500})\]\(([^()\s]{0,2048})\)/g;
const UNSAFE_URL_CHAR = /[\s"'<>\\`\u0000-\u001f\u007f]/;
const HTTPS = /^https:\/\/[a-z0-9]/i;
const MAILTO = /^mailto:[^@]+@[^@]+$/i;

type SafeLink = { href: string; external: boolean };

/** The link's URL when it is allowed, else null (the label renders as text). */
export function safeLink(url: string): SafeLink | null {
  if (url === "" || UNSAFE_URL_CHAR.test(url)) return null;
  if (HTTPS.test(url)) return { href: url, external: true };
  if (MAILTO.test(url)) return { href: url, external: false };
  return null;
}

/** Bold and italic on already-escaped text. Asterisks and underscores are never escaped. */
function emphasis(escaped: string): string {
  return escaped
    .replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\s][^*\n]*?)\*/g, "<em>$1</em>")
    .replace(/(^|[^A-Za-z0-9_])_([^_\n]+?)_(?![A-Za-z0-9_])/g, "$1<em>$2</em>");
}

/** Escaped, emphasised text with scripture references bound so they never break. */
const plain = (raw: string) => emphasis(escapeHtml(bindScripture(raw)));

export type MarkdownOptions = { autolink?: boolean };

/**
 * The forum's options: forum posts link bare web addresses as well as Markdown
 * links. Thread pages and the Word This Week preview both render with these.
 */
export const FORUM_MARKDOWN: MarkdownOptions = { autolink: true };

type Wrap = "strong" | "em";
type LinkPiece = { kind: "link"; href: string; label: string; wrap?: Wrap; tail?: string };
type Piece = { kind: "text"; value: string } | LinkPiece;

// Longest first, so "**" is read as bold before "*" as italic.
const WRAPS = [
  { mark: "**", tag: "strong" },
  { mark: "*", tag: "em" },
  { mark: "_", tag: "em" },
] as const;

const PUNCT = /^[.,!?;:]*/;

/**
 * Emphasis around a bare link: "**https://x.com**" is a bold link, "*…*" and
 * "_…_" italic. The opening mark ends the text before the link (at its start or
 * after a non-word character); the closing mark follows the link, after any
 * sentence punctuation, which moves inside the emphasis. An underscore the
 * linkifier kept on the end of the URL counts as the closing mark.
 */
function wrapLink(before: string, link: LinkPiece, after: string): { before: string; link: LinkPiece; after: string } | null {
  for (const { mark, tag } of WRAPS) {
    if (!before.endsWith(mark)) continue;
    const lead = before.slice(0, -mark.length);
    if (/[A-Za-z0-9_*]$/.test(lead)) continue;
    if (mark === "_" && link.label.endsWith("_")) {
      const untrimmed = link.label.slice(0, -1);
      const label = trimEnd(untrimmed);
      const tail = untrimmed.slice(label.length);
      return { before: lead, link: { kind: "link", href: toHref(label), label, wrap: tag, tail }, after };
    }
    const punct = PUNCT.exec(after)?.[0] ?? "";
    const rest = after.slice(punct.length);
    if (!rest.startsWith(mark) || (mark === "*" && rest.startsWith("**"))) continue;
    return { before: lead, link: { ...link, wrap: tag, tail: punct }, after: rest.slice(mark.length) };
  }
  return null;
}

/** Text with bare addresses as links. Links skip emphasis and scripture binding, so "a_b_c" stays a URL. */
function autolinked(raw: string): string {
  // A working copy: wrapping a link rewrites the text pieces on either side of it.
  const pieces: Piece[] = linkSegments(raw).map((s) => ({ ...s }));
  pieces.forEach((piece, i) => {
    if (piece.kind !== "link") return;
    const prev = pieces[i - 1];
    const next = pieces[i + 1];
    const wrapped = wrapLink(prev?.kind === "text" ? prev.value : "", piece, next?.kind === "text" ? next.value : "");
    if (!wrapped) return;
    if (prev?.kind === "text") pieces[i - 1] = { kind: "text", value: wrapped.before };
    pieces[i] = wrapped.link;
    if (next?.kind === "text") pieces[i + 1] = { kind: "text", value: wrapped.after };
  });
  return pieces
    .map((p) => {
      if (p.kind === "text") return plain(p.value);
      const a = `<a href="${escapeHtml(p.href)}" rel="noopener noreferrer nofollow ugc" target="_blank">${escapeHtml(p.label)}</a>`;
      const inner = p.tail ? `${a}${plain(p.tail)}` : a;
      return p.wrap ? `<${p.wrap}>${inner}</${p.wrap}>` : inner;
    })
    .join("");
}

function inline(raw: string, opts: MarkdownOptions): string {
  const text = opts.autolink ? autolinked : plain;
  let out = "";
  let last = 0;
  for (const match of raw.matchAll(LINK)) {
    const [whole, label, url] = match;
    const at = match.index ?? 0;
    out += text(raw.slice(last, at));
    const link = safeLink(url);
    if (link) {
      const target = link.external ? ' target="_blank"' : "";
      out += `<a href="${escapeHtml(link.href)}" rel="noopener noreferrer"${target}>${plain(label)}</a>`;
    } else {
      // A refused link keeps its words and drops the URL entirely.
      out += plain(label);
    }
    last = at + whole.length;
  }
  return out + text(raw.slice(last));
}

type ListKind = "ul" | "ol";
type Block = { kind: "p"; lines: string[] } | { kind: ListKind; items: string[] };

const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,9}[.)]\s+(.*)$/;

function listItem(line: string): { kind: ListKind; text: string } | null {
  const bullet = BULLET.exec(line);
  if (bullet) return { kind: "ul", text: bullet[1] };
  const numbered = NUMBERED.exec(line);
  return numbered ? { kind: "ol", text: numbered[1] } : null;
}

function blocksOf(md: string): Block[] {
  const blocks: Block[] = [];
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    const current = blocks.at(-1);
    if (line.trim() === "") {
      if (current && !(current.kind === "p" && current.lines.length === 0)) blocks.push({ kind: "p", lines: [] });
      continue;
    }
    const item = listItem(line);
    if (item) {
      if (current && current.kind === item.kind) current.items.push(item.text);
      else blocks.push({ kind: item.kind, items: [item.text] });
    } else if (current && current.kind === "p") {
      current.lines.push(line.trim());
    } else {
      blocks.push({ kind: "p", lines: [line.trim()] });
    }
  }
  return blocks;
}

function renderBlock(block: Block, opts: MarkdownOptions): string {
  if (block.kind === "p") return block.lines.length ? `<p>${block.lines.map((l) => inline(l, opts)).join("<br>")}</p>` : "";
  return `<${block.kind}>${block.items.map((i) => `<li>${inline(i.trim(), opts)}</li>`).join("")}</${block.kind}>`;
}

/** Safe HTML for an update or forum body. */
export function renderPostMarkdown(md: string, opts: MarkdownOptions = {}): string {
  return blocksOf(md).map((b) => renderBlock(b, opts)).join("");
}
