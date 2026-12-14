// @vitest-environment jsdom
// D1: every tap target on a 390 px screen is at least 44 px (min-h-11 / min-w-11).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonClass } from "./ui";
import { TextField, TextLink } from "./auth/fields";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});

afterEach(cleanup);

describe("tap targets", () => {
  it("quiet buttons are at least 44 px wide as well as tall", () => {
    expect(buttonClass("quiet")).toMatch(/\bmin-h-11\b/);
    expect(buttonClass("quiet")).toMatch(/\bmin-w-11\b/);
  });

  it("auth text links are at least 44 px tall", () => {
    render(<TextLink href="/portal/sign-up">Request access</TextLink>);
    expect(screen.getByRole("link", { name: "Request access" }).className).toMatch(/\bmin-h-11\b/);
  });

  it("auth inputs are at least 44 px tall", () => {
    render(<TextField id="email" name="email" label="Email" required />);
    expect(screen.getByLabelText("Email").className).toMatch(/\bmin-h-11\b/);
  });
});
