import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Static checks on the global stylesheet: reduced motion (WCAG 2.3.3), the
// gold used for graphics on light surfaces (WCAG 1.4.11) and the body stack.
const CSS = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");

function token(name: string): string {
  const match = CSS.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`missing --${name}`);
  return match[1].trim();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The body of the first `@media (prefers-reduced-motion: reduce)` block. */
function reducedMotionBlock(): string {
  const start = CSS.indexOf("@media (prefers-reduced-motion: reduce)");
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = CSS.indexOf("{", start); i < CSS.length; i++) {
    if (CSS[i] === "{") depth++;
    if (CSS[i] === "}" && --depth === 0) return CSS.slice(start, i);
  }
  throw new Error("unclosed reduced-motion block");
}

describe("reduced motion", () => {
  const block = reducedMotionBlock();

  it("turns smooth scrolling off", () => {
    expect(block).toMatch(/html\s*{\s*scroll-behavior:\s*auto/);
    expect(block).toMatch(/scroll-behavior:\s*auto\s*!important/);
  });

  it("cuts transitions and animations to effectively nothing", () => {
    expect(block).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/animation-iteration-count:\s*1\s*!important/);
  });

  it("removes the dialog backdrop blur", () => {
    expect(block).toMatch(/::backdrop\s*{[^}]*backdrop-filter:\s*none\s*!important/);
  });
});

describe("gold on light surfaces", () => {
  const deep = token("color-gold-deep");

  it("reaches 3:1 against white, offwhite and the reserved-day tint", () => {
    for (const surface of ["#FFFFFF", token("color-offwhite"), "#F0E9EC"]) {
      expect(contrast(deep, surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the bright gold, which only passes on navy", () => {
    expect(contrast(token("color-gold"), "#FFFFFF")).toBeLessThan(3);
    expect(contrast(token("color-gold"), token("color-navy"))).toBeGreaterThanOrEqual(3);
  });
});

describe("body font", () => {
  it("falls back to Carlito, Calibri's metric twin, before any system face", () => {
    expect(token("font-body")).toBe('"Calibri", var(--font-carlito), "Segoe UI", system-ui, sans-serif');
  });
});
