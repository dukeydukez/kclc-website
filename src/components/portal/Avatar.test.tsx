// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";

afterEach(cleanup);

describe("Avatar", () => {
  it("renders the picture with the name as alt text and an explicit size", () => {
    render(<Avatar name="Keisha Campbell-Richards" src="https://x.test/a.webp" size="lg" />);
    const img = screen.getByRole("img", { name: "Keisha Campbell-Richards" });
    expect(img.tagName).toBe("IMG");
    expect(img.getAttribute("src")).toBe("https://x.test/a.webp");
    expect(img.getAttribute("width")).toBe("64");
    expect(img.getAttribute("height")).toBe("64");
  });

  it("swaps to initials when the picture fails to load, such as an expired link", () => {
    const { container } = render(<Avatar name="Keisha Campbell-Richards" src="https://x.test/a.webp" size="md" />);
    fireEvent.error(screen.getByRole("img"));
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("KC");
  });

  it("hides the initials from screen readers when the name shows beside them", () => {
    const { container } = render(<Avatar name="Jordan Clarke" src={null} size="sm" />);
    const circle = container.firstElementChild as HTMLElement;
    expect(circle.getAttribute("aria-hidden")).toBe("true");
    expect(circle.textContent).toBe("JC");
    expect(circle.className).toContain("h-8");
  });

  it("colours the initials with theme classes, not an inline style", () => {
    const { container } = render(<Avatar name="Jordan Clarke" src={null} size="sm" />);
    const circle = container.firstElementChild as HTMLElement;
    expect(circle.getAttribute("style")).toBeNull();
    expect(circle.className).toMatch(/\bbg-(navy|burgundy|gold|offwhite|navy-light)\b/);
  });

  it("edges every initials circle with the 1px line token, so an off-white or gold circle still shows on a white card", () => {
    for (const name of ["Jordan Clarke", "Chloé Dubois", "Keisha Campbell-Richards", "Bo Chen"]) {
      const { container } = render(<Avatar name={name} src={null} size="sm" />);
      const circle = container.firstElementChild as HTMLElement;
      expect(circle.className, name).toMatch(/\bborder border-line\b/);
      expect(circle.className, name).not.toContain("ring-navy/10");
      cleanup();
    }
  });

  it("shows a neutral, hidden circle with no initials for an unknown person", () => {
    const { container } = render(<Avatar name="A former member" src="https://x.test/a.webp" size="md" unknown />);
    const circle = container.firstElementChild as HTMLElement;
    expect(container.querySelector("img")).toBeNull();
    expect(circle.textContent).toBe("");
    expect(circle.getAttribute("aria-hidden")).toBe("true");
    expect(circle.className).toContain("bg-silver");
    expect(circle.className).not.toMatch(/\bbg-(navy|burgundy|gold)\b/);
  });

  it("makes the unknown circle a real box, so it keeps its size inside an inline wrapper", () => {
    const { container } = render(<Avatar name="A former member" src={null} size="sm" unknown />);
    const circle = container.firstElementChild as HTMLElement;
    expect(circle.className).toMatch(/\binline-block\b/);
    expect(circle.className).toMatch(/\bh-8\b.*\bw-8\b/);
    expect(circle.className).toMatch(/\bshrink-0\b/);
  });

  it("names the initials circle when the name isn't shown beside it", () => {
    render(<Avatar name="Jordan Clarke" src={null} size="lg" nameShown={false} />);
    expect(screen.getByRole("img", { name: "Jordan Clarke" }).textContent).toBe("JC");
  });

  it("tries a new picture after a failed one", () => {
    const { rerender, container } = render(<Avatar name="Bo Chen" src="https://x.test/old.webp" size="sm" />);
    fireEvent.error(screen.getByRole("img"));
    rerender(<Avatar name="Bo Chen" src="https://x.test/new.webp" size="sm" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://x.test/new.webp");
  });

  it("shows a dot and screen-reader text when online", () => {
    const { container } = render(<Avatar name="Jordan Clarke" src={null} size="md" online />);
    const dot = container.querySelector(".bg-online") as HTMLElement;
    expect(dot).not.toBeNull();
    expect(dot.className).toContain("ring-white");
    expect(screen.getByText("Online").className).toContain("sr-only");
  });

  it("shows no dot when offline or when online is omitted", () => {
    const off = render(<Avatar name="Jordan Clarke" src={null} size="md" online={false} />);
    expect(off.container.querySelector(".bg-online")).toBeNull();
    expect(screen.queryByText("Online")).toBeNull();
    off.unmount();
    const omitted = render(<Avatar name="Jordan Clarke" src={null} size="md" />);
    expect(omitted.container.querySelector(".bg-online")).toBeNull();
  });
});
