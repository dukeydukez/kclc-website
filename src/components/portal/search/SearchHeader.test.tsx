// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SearchHeader } from "./SearchHeader";

afterEach(cleanup);

describe("SearchHeader", () => {
  it("puts the eyebrow, then the visible h1, then the search box", () => {
    render(<SearchHeader heading="Results for “choir”" defaultValue="choir" />);
    const eyebrow = screen.getByText("Staff portal");
    const h1 = screen.getByRole("heading", { level: 1, name: "Results for “choir”" });
    const box = screen.getByRole("searchbox", { name: "Search the portal" }) as HTMLInputElement;
    expect(h1.className).not.toMatch(/sr-only/);
    expect(box.value).toBe("choir");
    expect(eyebrow.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(h1.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.className).toMatch(/placeholder:text-subtext/);
  });
});
