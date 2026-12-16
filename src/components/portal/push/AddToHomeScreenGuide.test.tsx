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
      "Tap the Share button at the bottom of Safari.",
      "Tap Add to Home Screen, then Add. If you see Open as Web App, leave it on.",
      "Open KCLC Staff from your Home Screen and sign in.",
    ]);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByText("On iPhone, alerts need KCLC Staff added to your Home Screen.")).toBeTruthy();
    expect(screen.getByText("Then tap Turn on alerts in the app.")).toBeTruthy();
    expect(screen.getByText("Alerts need iOS 16.4 or later (check in Settings > General > About).")).toBeTruthy();
  });

  it("keeps the Share icon on one line with the word after it, and no space before a full stop", () => {
    const { container } = render(<AddToHomeScreenGuide />);
    const svg = container.querySelector("svg");
    const keep = svg?.parentElement;
    expect(keep?.className).toMatch(/\bwhitespace-nowrap\b/);
    expect(keep?.textContent).toBe("at");
    expect(container.textContent).not.toMatch(/\s\./);
  });

  it("puts “Then tap Turn on alerts” after the third step", () => {
    const { container } = render(<AddToHomeScreenGuide />);
    const list = container.querySelector("ol");
    expect(list?.nextElementSibling?.textContent).toBe("Then tap Turn on alerts in the app.");
  });
});
