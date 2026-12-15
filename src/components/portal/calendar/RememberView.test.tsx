// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RememberView } from "./RememberView";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RememberView", () => {
  it("writes the chosen view to the calendar cookie and renders nothing", () => {
    const set = vi.spyOn(document, "cookie", "set");
    const { container } = render(<RememberView view="agenda" />);
    expect(set).toHaveBeenCalledWith(expect.stringMatching(/^kclc_calendar_view=agenda; Path=\/portal\/calendar;/));
    expect(container.innerHTML).toBe("");
  });
});
