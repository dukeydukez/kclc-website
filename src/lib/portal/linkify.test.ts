import { describe, expect, it } from "vitest";
import { linkSegments } from "./linkify";

const links = (text: string) => linkSegments(text).filter((s) => s.kind === "link");
const hrefs = (text: string) => links(text).map((s) => (s.kind === "link" ? s.href : ""));

describe("linkSegments", () => {
  it("returns plain text untouched as one segment", () => {
    expect(linkSegments("Parking after service")).toEqual([{ kind: "text", value: "Parking after service" }]);
    expect(linkSegments("")).toEqual([]);
  });

  it("finds https and http links and keeps the words around them", () => {
    expect(linkSegments("Sign up at https://kclc.org/serve today")).toEqual([
      { kind: "text", value: "Sign up at " },
      { kind: "link", href: "https://kclc.org/serve", label: "https://kclc.org/serve" },
      { kind: "text", value: " today" },
    ]);
    expect(hrefs("old site http://example.com/a")).toEqual(["http://example.com/a"]);
  });

  it("turns a bare www. address into an https link, keeping the label as typed", () => {
    expect(links("see www.kclcministries.org/events")).toEqual([
      { kind: "link", href: "https://www.kclcministries.org/events", label: "www.kclcministries.org/events" },
    ]);
  });

  it("is case-insensitive about the scheme and www", () => {
    expect(hrefs("HTTPS://Example.com and WWW.Example.com")).toEqual(["HTTPS://Example.com", "https://WWW.Example.com"]);
  });

  it("strips trailing sentence punctuation from the link and keeps it as text", () => {
    for (const p of [".", ",", "!", "?", ";", ":", "...", "!?"]) {
      const segs = linkSegments(`Go to https://example.com/x${p}`);
      expect(segs.at(-2)).toEqual({ kind: "link", href: "https://example.com/x", label: "https://example.com/x" });
      expect(segs.at(-1)).toEqual({ kind: "text", value: p });
    }
  });

  it("strips a closing bracket that wraps the link, but keeps balanced ones inside it", () => {
    expect(linkSegments("(see https://example.com/page)")).toEqual([
      { kind: "text", value: "(see " },
      { kind: "link", href: "https://example.com/page", label: "https://example.com/page" },
      { kind: "text", value: ")" },
    ]);
    expect(hrefs("https://en.wikipedia.org/wiki/Advent_(season)")).toEqual(["https://en.wikipedia.org/wiki/Advent_(season)"]);
    expect(hrefs("(https://en.wikipedia.org/wiki/Advent_(season)).")).toEqual(["https://en.wikipedia.org/wiki/Advent_(season)"]);
  });

  it("keeps query strings and fragments", () => {
    expect(hrefs("https://drive.google.com/drive/folders/abc?usp=drive_link#top")).toEqual([
      "https://drive.google.com/drive/folders/abc?usp=drive_link#top",
    ]);
  });

  it("finds several links, and links on separate lines", () => {
    expect(hrefs("a https://one.com b www.two.org\nhttps://three.net")).toEqual([
      "https://one.com",
      "https://www.two.org",
      "https://three.net",
    ]);
  });

  it("never links other schemes", () => {
    for (const text of ["javascript:alert(1)", "data:text/html,hi", "mailto:a@b.com", "ftp://example.com", "file:///etc/passwd"]) {
      expect(links(text), text).toEqual([]);
    }
  });

  it("does not link a scheme with no host", () => {
    expect(links("https:// nothing")).toEqual([]);
    expect(links("https://")).toEqual([]);
    expect(links("www. nope")).toEqual([]);
  });

  it("stops at quotes and angle brackets, so nothing can break out of an attribute", () => {
    expect(hrefs('https://example.com/"onmouseover=x')).toEqual(["https://example.com/"]);
    expect(hrefs("https://example.com/<b>")).toEqual(["https://example.com/"]);
    expect(hrefs("https://example.com/'x")).toEqual(["https://example.com/"]);
  });

  it("does not link a www. inside a word", () => {
    expect(links("awww.example.com")).toEqual([]);
  });

  it("caps very long links", () => {
    const long = `https://example.com/${"a".repeat(5000)}`;
    const [first] = hrefs(long);
    expect(first.length).toBeLessThanOrEqual(2048);
  });

  it("round-trips: joining every segment's text gives back the input", () => {
    const input = "Hi (https://a.com/x_(y)), www.b.org! and http://c.ca?q=1.";
    const joined = linkSegments(input).map((s) => (s.kind === "text" ? s.value : s.label)).join("");
    expect(joined).toBe(input);
  });
});

describe("linkSegments hardening", () => {
  it("stops a link at bidi and zero-width characters", () => {
    for (const c of ["\u202a", "\u202e", "\u200b", "\u200f", "\u2066", "\u2069", "\ufeff", "\u2060", "\u061c", "\u00ad", "\u180e", "\u2064", "\u206a", "\u206f"]) {
      expect(hrefs(`https://example.com/a${c}gpj.exe`), c.codePointAt(0)?.toString(16)).toEqual(["https://example.com/a"]);
    }
  });

  it("an RLO override can't hide inside the link label", () => {
    const [link] = links("https://bank.example/\u202emoc.live");
    expect(link && link.kind === "link" ? link.label : "").not.toContain("\u202e");
  });

  it("trims a long run of closing brackets in linear time", () => {
    const url = `https://example.com/${")".repeat(1000)}${"]".repeat(1000)}`;
    linkSegments(url);
    const start = performance.now();
    for (let i = 0; i < 50; i++) expect(hrefs(url)).toEqual(["https://example.com/"]);
    // Quadratic trimming took tens of ms per call here; linear is well under 1 ms.
    expect(performance.now() - start).toBeLessThan(100);
  });
});
