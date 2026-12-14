import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// PortalShell's useFocusClearsTabBar calls window.scrollBy with no behavior
// option, so the page's CSS scroll-behavior decides whether the nudge animates.
// These rules are what keep that nudge instant for people who ask for less motion.
const css = readFileSync(join(__dirname, "globals.css"), "utf8");

describe("globals.css reduced motion", () => {
  it("turns smooth scrolling off on html under prefers-reduced-motion", () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/);
    expect(block, "no prefers-reduced-motion block in globals.css").not.toBeNull();
    expect(block![1]).toMatch(/html\s*\{[^}]*scroll-behavior:\s*auto/);
  });

  it("still sets smooth scrolling for everyone else, which the rule above overrides", () => {
    expect(css).toMatch(/html\s*\{\s*scroll-behavior:\s*smooth;/);
  });
});
