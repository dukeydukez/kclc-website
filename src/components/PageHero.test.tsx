// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import PageHero from "./PageHero";

afterEach(cleanup);

describe("PageHero", () => {
  it("loads the hero photo first: high fetch priority, never lazy, full width", () => {
    render(<PageHero title="Events" image="/community.jpg" imageAlt="A speaker at a Kingsway gathering" />);
    const img = screen.getByRole("img", { name: "A speaker at a Kingsway gathering" });
    expect(img.getAttribute("fetchpriority")).toBe("high");
    expect(img.getAttribute("loading")).not.toBe("lazy");
    expect(img.getAttribute("sizes")).toBe("100vw");
  });
});
