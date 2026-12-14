import { describe, expect, it } from "vitest";
import { renderPostMarkdown } from "./markdown";

describe("renderPostMarkdown", () => {
  it("renderPostMarkdown escapes <script>", () => {
    const html = renderPostMarkdown("Hi <script>alert(1)</script>");
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("drops javascript: links", () => {
    const html = renderPostMarkdown("[click me](javascript:alert(1))");
    expect(html).not.toContain("<a");
    expect(html).not.toMatch(/href=/);
    expect(html).toContain("click me");
  });

  it("renders **bold** and lists", () => {
    const html = renderPostMarkdown("**Bring**:\n\n- a Bible\n- a *friend*\n\n1. Arrive\n2. Pray");
    expect(html).toContain("<strong>Bring</strong>");
    expect(html).toContain("<ul><li>a Bible</li><li>a <em>friend</em></li></ul>");
    expect(html).toContain("<ol><li>Arrive</li><li>Pray</li></ol>");
  });

  it("wraps paragraphs and keeps single line breaks", () => {
    expect(renderPostMarkdown("One\ntwo\n\nThree")).toBe("<p>One<br>two</p><p>Three</p>");
  });

  it("renders https links with rel and a new tab, mailto without one", () => {
    expect(renderPostMarkdown("[Site](https://kclcministries.org/events)")).toBe(
      '<p><a href="https://kclcministries.org/events" rel="noopener noreferrer" target="_blank">Site</a></p>',
    );
    expect(renderPostMarkdown("[Email us](mailto:office@kclcministries.org)")).toBe(
      '<p><a href="mailto:office@kclcministries.org" rel="noopener noreferrer">Email us</a></p>',
    );
  });

  it("returns an empty string for blank input", () => {
    expect(renderPostMarkdown("  \n \n")).toBe("");
  });

  describe("hostile input", () => {
    it("escapes a nested <img onerror>", () => {
      const html = renderPostMarkdown('**<img src=x onerror="alert(1)">** and [<img src=x onerror=alert(1)>](https://a.ca)');
      expect(html).not.toMatch(/<img/i);
      expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    });

    it("drops mixed-case javascript: links", () => {
      const html = renderPostMarkdown("[x](JaVaScRiPt:alert(1))");
      expect(html).not.toMatch(/href/i);
    });

    it("drops scheme-relative, http and data links", () => {
      for (const url of ["//evil.example", "http://evil.example", "data:text/html,hi", "vbscript:x", " https://a.ca"]) {
        expect(renderPostMarkdown(`[x](${url})`)).not.toMatch(/href/i);
      }
    });

    it("doesn't decode entities into markup or schemes", () => {
      expect(renderPostMarkdown("&lt;script&gt;")).toBe("<p>&amp;lt;script&amp;gt;</p>");
      expect(renderPostMarkdown("[x](javascript&#58;alert(1))")).not.toMatch(/href/i);
      expect(renderPostMarkdown("[x](&#106;avascript:alert(1))")).not.toMatch(/href/i);
    });

    it("never lets a quote break out of the href", () => {
      const html = renderPostMarkdown('[x](https://a.ca/"onmouseover="alert(1))');
      expect(html).not.toMatch(/<a /);
      expect(html).not.toMatch(/onmouseover/i);
      expect(html).not.toMatch(/href/i);
      // Quotes that do reach the page as text stay escaped.
      expect(renderPostMarkdown('"a" [b](https://a.ca/x") c')).toBe("<p>&quot;a&quot; b c</p>");
    });

    it("escapes quotes and ampersands everywhere", () => {
      expect(renderPostMarkdown(`Tom & "Jerry" 'x'`)).toBe("<p>Tom &amp; &quot;Jerry&quot; &#39;x&#39;</p>");
    });

    it("keeps an ampersand in a link escaped once", () => {
      expect(renderPostMarkdown("[a](https://a.ca/?x=1&y=2)")).toContain('href="https://a.ca/?x=1&amp;y=2"');
    });
  });
});
