// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeStrip, phoneMonths } from "./ThemeStrip";

afterEach(cleanup);

const phoneHidden = (li: HTMLElement) => /(^|\s)hidden(\s|$)/.test(li.className) && /\bsm:block\b/.test(li.className);

describe("ThemeStrip on phones", () => {
  it("shows this month and the next until the disclosure opens", () => {
    render(<ThemeStrip currentMonth="January" />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(12);
    expect(items.filter((li) => !phoneHidden(li)).map((li) => li.textContent)).toEqual(["Jan (this month)Consecration", "FebLove & Missions"]);

    const button = screen.getByRole("button", { name: "See all 12 months" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.className).toMatch(/\bmin-h-11\b/);
    expect(button.className).toMatch(/\bsm:hidden\b/);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(items.filter(phoneHidden)).toHaveLength(0);
  });

  it("picks the next month across the year and falls back to January", () => {
    expect([...phoneMonths("March")]).toEqual(["March", "April"]);
    expect([...phoneMonths("December")]).toEqual(["December"]);
    expect([...phoneMonths(null)]).toEqual(["January", "February"]);
  });
});
