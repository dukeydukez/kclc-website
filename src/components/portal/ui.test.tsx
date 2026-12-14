// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Field, pageClass } from "./ui";

afterEach(cleanup);

describe("Field", () => {
  it("ties its hint to the control with aria-describedby", () => {
    render(
      <Field label="Phone" htmlFor="phone" hint="Like 416-555-0100.">
        <input id="phone" />
      </Field>,
    );
    const input = screen.getByLabelText("Phone");
    const hint = document.getElementById(input.getAttribute("aria-describedby") ?? "");
    expect(hint?.textContent).toBe("Like 416-555-0100.");
  });

  it("keeps a describedby the control already has", () => {
    render(
      <Field label="Phone" htmlFor="phone" hint="Like 416-555-0100.">
        <input id="phone" aria-describedby="phone-error" />
      </Field>,
    );
    expect(screen.getByLabelText("Phone").getAttribute("aria-describedby")).toBe("phone-error phone-hint");
  });

  it("adds nothing without a hint", () => {
    render(
      <Field label="Phone" htmlFor="phone">
        <input id="phone" />
      </Field>,
    );
    expect(screen.getByLabelText("Phone").getAttribute("aria-describedby")).toBeNull();
  });
});

describe("pageClass", () => {
  it("keeps one column and narrows reading screens through their children", () => {
    expect(pageClass()).toBe("mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12");
    expect(pageClass("4xl")).toBe(`${pageClass()} *:max-w-4xl`);
    expect(pageClass("3xl")).toBe(`${pageClass()} *:max-w-3xl`);
  });
});
