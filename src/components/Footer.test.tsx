// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./SubscribeForm", () => ({ default: () => null }));

const { default: Footer } = await import("./Footer");

afterEach(cleanup);

describe("Footer", () => {
  it("links Staff Portal to /portal", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Staff Portal" }).getAttribute("href")).toBe("/portal");
  });

  it("links Events to /events", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Events" }).getAttribute("href")).toBe("/events");
  });
});
