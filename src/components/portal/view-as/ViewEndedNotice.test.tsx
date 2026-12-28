// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ENDED_KEY } from "./ended";
import { ViewEndedNotice } from "./ViewEndedNotice";

const FALLBACK = "View as ended after 30 minutes.";
const NAMED = "Viewing as Celine R. ended after 30 minutes.";

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe("ViewEndedNotice", () => {
  it("names the person when the banner remembered them, and again on a second mount", () => {
    sessionStorage.setItem(ENDED_KEY, JSON.stringify({ name: "Celine R.", at: Date.now() }));
    const first = render(<ViewEndedNotice />);
    expect(screen.getAllByText(NAMED)).toHaveLength(1);
    first.unmount();
    render(<ViewEndedNotice />);
    expect(screen.getAllByText(NAMED)).toHaveLength(1);
  });

  it("forgets the name on Dismiss", () => {
    sessionStorage.setItem(ENDED_KEY, JSON.stringify({ name: "Celine R.", at: Date.now() }));
    render(<ViewEndedNotice />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(sessionStorage.getItem(ENDED_KEY)).toBeNull();
  });

  it("falls back to the plain line when no name was kept", () => {
    const { container } = render(<ViewEndedNotice />);
    expect(screen.getAllByText(FALLBACK)).toHaveLength(1);
    expect(container.textContent?.split(FALLBACK).length).toBe(2);
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("ignores a name kept more than two minutes ago", () => {
    sessionStorage.setItem(ENDED_KEY, JSON.stringify({ name: "Celine R.", at: Date.now() - 3 * 60_000 }));
    render(<ViewEndedNotice />);
    expect(screen.getByText(FALLBACK)).toBeTruthy();
  });

  it("ignores a malformed entry", () => {
    sessionStorage.setItem(ENDED_KEY, "{not json");
    render(<ViewEndedNotice />);
    expect(screen.getByText(FALLBACK)).toBeTruthy();
  });

  it("has a burgundy left edge that ties it to the banner", () => {
    render(<ViewEndedNotice />);
    expect(screen.getByRole("status").className).toMatch(/\bborder-l-burgundy\b/);
  });

  it("goes away when dismissed, with a 44 px button", () => {
    render(<ViewEndedNotice />);
    const button = screen.getByRole("button", { name: "Dismiss" });
    expect(button.className).toMatch(/\bmin-h-11\b/);
    fireEvent.click(button);
    expect(screen.queryByText(FALLBACK)).toBeNull();
  });
});
