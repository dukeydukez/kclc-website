import { describe, expect, it } from "vitest";
import { FORUM_MARKDOWN, renderPostMarkdown } from "./markdown";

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
      // Parens in the URL stop it parsing as a link: it stays inert, escaped text.
      const html = renderPostMarkdown('[x](https://a.ca/"onmouseover="alert(1))');
      expect(html).not.toMatch(/<a /);
      expect(html).not.toMatch(/href/i);
      expect(html).not.toContain('"onmouseover');
      expect(html).toContain("&quot;onmouseover=&quot;alert(1))");
      // Without parens it reaches the link path, and the quote gets the URL dropped.
      const parsed = renderPostMarkdown('[x](https://a.ca/"onmouseover="alert)');
      expect(parsed).toBe("<p>x</p>");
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

describe("renderPostMarkdown runs in linear time", () => {
  const N = 20_000;
  const INPUTS: Record<string, string> = {
    "[": "[".repeat(N),
    "*": "*".repeat(N),
    _: "_".repeat(N),
    "(": "(".repeat(N),
    "[a](": "[a](".repeat(N / 4),
    "[a](b": `[a](${"b".repeat(N - 4)}`,
    "[a": `[${"a".repeat(N - 1)}`,
    "](": "](".repeat(N / 2),
    "**a": "**a".repeat(Math.floor(N / 3)),
    " _a": " _a".repeat(Math.floor(N / 3)),
    "*a ": "*a ".repeat(Math.floor(N / 3)),
    "**+a": `**${"a".repeat(N - 2)}`,
    "spaces": " ".repeat(N),
    "- spaces": `-${" ".repeat(N - 1)}`,
    "1. digits": "1".repeat(N),
    mixed: "[*_(]".repeat(N / 5),
  };

  for (const [name, input] of Object.entries(INPUTS)) {
    it(`renders 20k of ${JSON.stringify(name)} in under 50ms`, () => {
      expect(input.length).toBeGreaterThanOrEqual(N - 3);
      renderPostMarkdown(input.slice(0, 100)); // warm up
      const start = performance.now();
      renderPostMarkdown(input);
      const ms = performance.now() - start;
      expect(ms).toBeLessThan(50);
    });
  }
});

describe("renderPostMarkdown scripture references", () => {
  it("binds a citation so it never breaks across lines", () => {
    expect(renderPostMarkdown("“Behold, I will do a new thing.” Isaiah 43:19 (KJV)")).toBe(
      "<p>“Behold, I will do a new thing.” Isaiah 43:19 (KJV)</p>",
    );
  });

  it("binds a citation inside bold text and a link label", () => {
    expect(renderPostMarkdown("**John 3:16** and [Psalm 23:1](https://example.org)")).toBe(
      '<p><strong>John 3:16</strong> and <a href="https://example.org" rel="noopener noreferrer" target="_blank">Psalm 23:1</a></p>',
    );
  });
});

describe("renderPostMarkdown autolink (forum)", () => {
  const AUTO = { autolink: true };
  const A = 'rel="noopener noreferrer nofollow ugc" target="_blank"';

  it("leaves bare addresses as text unless asked", () => {
    expect(renderPostMarkdown("see https://example.com")).not.toContain("<a");
  });

  it("links bare https, http and www. addresses, stripping trailing punctuation", () => {
    const html = renderPostMarkdown("See https://example.com/a, http://old.ca and www.kclc.org!", AUTO);
    expect(html).toContain(`<a href="https://example.com/a" ${A}>https://example.com/a</a>,`);
    expect(html).toContain(`<a href="http://old.ca" ${A}>http://old.ca</a>`);
    expect(html).toContain(`<a href="https://www.kclc.org" ${A}>www.kclc.org</a>!`);
  });

  it("keeps underscores and asterisks in a link out of emphasis", () => {
    const html = renderPostMarkdown("https://example.com/a_b_c and *this*", AUTO);
    expect(html).toContain('href="https://example.com/a_b_c"');
    expect(html).toContain(">https://example.com/a_b_c</a>");
    expect(html).toContain("<em>this</em>");
  });

  it("escapes the link and its label", () => {
    const html = renderPostMarkdown("https://example.com/?a=1&b=2", AUTO);
    expect(html).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(html).toContain(">https://example.com/?a=1&amp;b=2</a>");
  });

  it("never links javascript: or data:", () => {
    const html = renderPostMarkdown("javascript:alert(1) data:text/html,x", AUTO);
    expect(html).not.toContain("<a");
  });

  it("leaves Markdown links alone and doesn't double-link their labels", () => {
    const html = renderPostMarkdown("[https://a.com](https://a.com) then https://b.com", AUTO);
    expect(html.match(/<a /g)).toHaveLength(2);
    expect(html).toContain('<a href="https://a.com" rel="noopener noreferrer" target="_blank">https://a.com</a>');
  });

  it("keeps line breaks, paragraphs and lists", () => {
    const html = renderPostMarkdown("one https://a.com\ntwo\n\n- www.b.org", AUTO);
    expect(html).toContain("</a><br>two</p>");
    expect(html).toContain('<ul><li><a href="https://www.b.org"');
  });
});

describe("renderPostMarkdown autolink emphasis", () => {
  const AUTO = { autolink: true };
  const A = (href: string, label = href) => `<a href="${href}" rel="noopener noreferrer nofollow ugc" target="_blank">${label}</a>`;

  it("**link** is a bold link", () => {
    expect(renderPostMarkdown("See **https://x.com** now", AUTO)).toBe(`<p>See <strong>${A("https://x.com")}</strong> now</p>`);
  });

  it("*link* and _link_ are italic links", () => {
    expect(renderPostMarkdown("*https://x.com*", AUTO)).toBe(`<p><em>${A("https://x.com")}</em></p>`);
    expect(renderPostMarkdown("_www.x.com_", AUTO)).toBe(`<p><em>${A("https://www.x.com", "www.x.com")}</em></p>`);
    expect(renderPostMarkdown("(_https://x.com/a_b_)", AUTO)).toBe(`<p>(<em>${A("https://x.com/a_b")}</em>)</p>`);
  });

  it("keeps sentence punctuation outside the emphasis", () => {
    expect(renderPostMarkdown("Go to **https://x.com/a.** today", AUTO)).toBe(`<p>Go to <strong>${A("https://x.com/a")}.</strong> today</p>`);
  });

  it("leaves unmatched delimiters as text", () => {
    expect(renderPostMarkdown("**https://x.com", AUTO)).toBe(`<p>**${A("https://x.com")}</p>`);
    expect(renderPostMarkdown("https://x.com/a_b_", AUTO)).toContain('href="https://x.com/a_b_"');
  });

  it("still emphasises the text around a link", () => {
    expect(renderPostMarkdown("**Bold** https://x.com *it*", AUTO)).toBe(`<p><strong>Bold</strong> ${A("https://x.com")} <em>it</em></p>`);
  });
});

describe("FORUM_MARKDOWN", () => {
  it("turns on autolinks for the forum", () => {
    expect(FORUM_MARKDOWN).toEqual({ autolink: true });
    expect(renderPostMarkdown("See www.kclcministries.org", FORUM_MARKDOWN)).toContain('href="https://www.kclcministries.org"');
  });
});
