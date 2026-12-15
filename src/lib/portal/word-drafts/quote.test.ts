import { describe, expect, it } from "vitest";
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
