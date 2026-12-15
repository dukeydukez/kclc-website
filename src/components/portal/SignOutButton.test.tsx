// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn();
vi.mock("@/lib/portal/auth/actions", () => ({ signOut }));

const { SignOutButton } = await import("./SignOutButton");

const M = "22222222-2222-4222-8222-222222222222";

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe("SignOutButton", () => {
  it("clears every plan copy kept on this device when someone signs out, and nothing else", () => {
    localStorage.setItem(`kclc-plan-draft:u1:${M}`, "{}");
    localStorage.setItem(`kclc-plan-draft:${M}`, "{}");
    localStorage.setItem("kclc-other", "keep");
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(localStorage.getItem(`kclc-plan-draft:u1:${M}`)).toBeNull();
    expect(localStorage.getItem(`kclc-plan-draft:${M}`)).toBeNull();
    expect(localStorage.getItem("kclc-other")).toBe("keep");
  });

  it("clears nothing in a preview", () => {
    localStorage.setItem(`kclc-plan-draft:u1:${M}`, "{}");
    render(<SignOutButton preview />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(localStorage.getItem(`kclc-plan-draft:u1:${M}`)).toBe("{}");
  });
});
