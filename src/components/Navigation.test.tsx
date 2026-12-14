// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("./ServiceCountdown", () => ({ default: () => null }));

const { default: Navigation } = await import("./Navigation");

afterEach(cleanup);

describe("Navigation", () => {
  it("links Events to /events", () => {
    render(<Navigation />);
    expect(screen.getByRole("link", { name: "Events" }).getAttribute("href")).toBe("/events");
  });
});
