// Finding a flag's quote in the rendered Preview. A match ignores whitespace,
// the style of quote marks (straight or curly) and emphasis markers (* and _),
// and reads a markdown link as its label, so a quote the Mac job copied from its
// own markdown draft still finds the text after the forum renderer has curled,
// bolded, linked, bound or reflowed it. Shared by the server render (does the quote exist, so
// "Show me" never appears for nothing) and the browser (where to highlight).

const SINGLE = /[‘’‚‛′`]/g;
const DOUBLE = /[“”„‟″]/g;

// Skipped on both sides: whitespace, and the markers the renderer turns into bold or italic.
const SKIP = /[\s*_]/;
const MARKDOWN_LINK = /\[([^\]]*)\]\([^)]*\)/g;

const norm = (ch: string) => ch.replace(SINGLE, "'").replace(DOUBLE, '"');

/** [start, end) of the first match of `quote` in `text`, in `text`'s own indices, or null. */
export function findQuote(text: string, quote: string): [number, number] | null {
  const needle = norm(quote.replace(MARKDOWN_LINK, "$1").replace(/[\s*_]+/g, ""));
  if (!needle) return null;
  const at: number[] = [];
  let hay = "";
  for (let i = 0; i < text.length; i++) {
    if (SKIP.test(text[i])) continue;
    hay += norm(text[i]);
    at.push(i);
  }
  const found = hay.indexOf(needle);
  return found < 0 ? null : [at[found], at[found + needle.length - 1] + 1];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** The text a browser would show for renderer HTML: tags dropped, entities decoded. */
export function htmlText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] === "#") {
        const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    });
}

export const quoteInHtml = (html: string, quote: string) => findQuote(htmlText(html), quote) !== null;
