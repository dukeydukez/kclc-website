// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/portal/auth/actions", () => ({ signIn: vi.fn(), sendMagicLink: vi.fn() }));

const { SignInForm } = await import("./SignInForm");

afterEach(cleanup);

describe("SignInForm", () => {
  it("asks for the email once and sends the magic link from the same field", () => {
    const { container } = render(<SignInForm next="/portal" />);
    expect(container.querySelectorAll('input[type="email"]')).toHaveLength(1);
    expect(container.querySelectorAll("form")).toHaveLength(1);
    const magic = screen.getByRole("button", { name: "Email me a sign-in link instead" });
    expect(magic.getAttribute("type")).toBe("submit");
  });

  it("keeps Sign in as the primary action", () => {
    render(<SignInForm next="/portal" />);
    expect(screen.getByRole("button", { name: "Sign in" }).className).toContain("bg-navy");
  });
});
