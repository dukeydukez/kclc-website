// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AddToHomeScreenGuide } from "./AddToHomeScreenGuide";

afterEach(() => cleanup());

describe("AddToHomeScreenGuide", () => {
  it("lists the three steps in order with a hidden Share icon and the version line", () => {
    const { container } = render(<AddToHomeScreenGuide />);
    const list = screen.getByRole("list");
    expect(list.tagName).toBe("OL");
    const steps = within(list).getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual([
      "Tap the Share button.",
      "Tap Add to Home Screen and leave Open as Web App on.",
      "Open KCLC Staff from your Home Screen and sign in.",
    ]);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("Alerts need iOS 16.4 or later.")).toBeTruthy();
  });
});
