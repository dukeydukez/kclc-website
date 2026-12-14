// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SubscribeForm from "./SubscribeForm";

afterEach(cleanup);

describe("SubscribeForm", () => {
  it("names the email field for screen readers with a hidden label", () => {
    render(<SubscribeForm />);
    const field = screen.getByRole("textbox", { name: "Email address" });
    expect(field.getAttribute("type")).toBe("email");
    const label = document.querySelector(`label[for="${field.id}"]`);
    expect(label?.className).toMatch(/\bsr-only\b/);
  });

  it("shows a 2px gold focus outline on the field and the button on navy (the footer)", () => {
    render(<SubscribeForm />);
    for (const el of [screen.getByRole("textbox", { name: "Email address" }), screen.getByRole("button", { name: "Subscribe" })]) {
      expect(el.className).toMatch(/\bfocus-visible:outline-2\b/);
      expect(el.className).toMatch(/\bfocus-visible:outline-offset-2\b/);
      expect(el.className).toMatch(/\bfocus-visible:outline-gold\b/);
      expect(el.className).not.toMatch(/\btransition-all\b/);
      expect(el.className).not.toMatch(/\boutline-none\b/);
    }
  });

  it("uses a navy focus outline on the light band", () => {
    render(<SubscribeForm variant="dark" />);
    for (const el of [screen.getByRole("textbox", { name: "Email address" }), screen.getByRole("button", { name: "Subscribe" })]) {
      expect(el.className).toMatch(/\bfocus-visible:outline-navy\b/);
    }
  });
});
