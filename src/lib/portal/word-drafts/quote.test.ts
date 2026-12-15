import { describe, expect, it } from "vitest";
import { FORUM_MARKDOWN, renderPostMarkdown } from "@/lib/portal/updates/markdown";
import { findQuote, htmlText, quoteInHtml } from "./quote";

describe("findQuote", () => {
  it("finds a quote whatever its whitespace or quote marks", () => {
    const text = "He said, “Now that you’re up,\n light up.” Then he sat.";
    expect(findQuote(text, "Now that you're up, light up.")).toEqual([10, 40]);
    expect(text.slice(10, 40)).toBe("Now that you’re up,\n light up.");
  });
  it("returns the first occurrence", () => {
    expect(findQuote("light, light", "light")).toEqual([0, 5]);
  });
  it("returns null when the quote isn't there or is blank", () => {
    expect(findQuote("Arise, shine", "Arise and shine")).toBeNull();
    expect(findQuote("Arise", "   ")).toBeNull();
  });
});

describe("htmlText and quoteInHtml", () => {
  it("reads rendered text, entities decoded", () => {
    expect(htmlText("<p><strong>R</strong>espond: Pastor Dennis &amp; co &lt;3 &#8217; &#x2019;</p>")).toBe("Respond: Pastor Dennis & co <3 ’ ’");
  });
  it("matches across inline tags and between blocks", () => {
    const html = "<ul><li><strong>R</strong>espond: Pastor Dennis, last week</li></ul><p><em>Arise, shine;</em> for thy light</p>";
    expect(quoteInHtml(html, "Respond: Pastor Dennis, last week")).toBe(true);
    expect(quoteInHtml(html, "Arise, shine; for thy light")).toBe(true);
    expect(quoteInHtml(html, "Pastor Denis")).toBe(false);
  });
});

describe("quotes copied from the markdown body", () => {
  const body = [
    "**Pastor Example | Sunday, December 13, 2026**",
    "[Watch the service on YouTube](https://www.youtube.com/watch?v=abc). The message starts at 1:05:05.",
    "",
    '- *"Never confuse the light with the lamp that carries it."*',
    "",
    "**John 8:12 (KJV):** Then spake Jesus again unto them, saying, I am the light of the world.",
    "",
    "Read __the whole chapter__ with _someone_ this week.",
  ].join("\n");
  const html = renderPostMarkdown(body, FORUM_MARKDOWN);

  it("finds the full markdown spans in the rendered post, so Show me stays", () => {
    for (const quote of [
      '*"Never confuse the light with the lamp that carries it."*',
      "**John 8:12 (KJV):** Then spake Jesus again unto them",
      "**John 8:12 (KJV):**",
      "**Pastor Example | Sunday, December 13, 2026**",
      "[Watch the service on YouTube](https://www.youtube.com/watch?v=abc). The message starts",
      "Read __the whole chapter__ with _someone_ this week.",
    ]) {
      expect(quoteInHtml(html, quote), quote).toBe(true);
    }
    expect(quoteInHtml(html, "**John 8:13 (KJV):**")).toBe(false);
  });

  it("returns the span in the rendered text", () => {
    // The renderer binds short words with no-break spaces; read them as plain spaces here.
    const text = htmlText(html).replace(/\s/g, " ");
    const hit = findQuote(text, "**John 8:12 (KJV):**");
    expect(hit && text.slice(...hit)).toBe("John 8:12 (KJV):");
    const link = findQuote(text, "[Watch the service on YouTube](https://www.youtube.com/watch?v=abc)");
    expect(link && text.slice(...link)).toBe("Watch the service on YouTube");
  });

  it("a quote made only of markers matches nothing", () => {
    expect(findQuote("a * b", "**")).toBeNull();
  });
});
