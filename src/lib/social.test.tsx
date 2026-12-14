// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SocialIcon, socialLinks } from "./social";

afterEach(cleanup);

describe("socialLinks", () => {
  it("lists Instagram, Facebook and YouTube with the public hrefs", () => {
    expect(socialLinks.map(({ id, label, href }) => ({ id, label, href }))).toEqual([
      { id: "instagram", label: "Instagram", href: "https://instagram.com/kclcministries" },
      { id: "facebook", label: "Facebook", href: "https://facebook.com/kclcministries" },
      { id: "youtube", label: "YouTube", href: "https://youtube.com/@KingswayCommunityLifeCentre" },
    ]);
  });

  it("draws each icon hidden from assistive tech", () => {
    for (const { id } of socialLinks) {
      const { container } = render(<SocialIcon id={id} className="h-5 w-5" />);
      const svg = container.querySelector("svg");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      expect(svg?.getAttribute("class")).toBe("h-5 w-5");
      expect(svg?.querySelector("path")).toBeTruthy();
      cleanup();
    }
  });
});
