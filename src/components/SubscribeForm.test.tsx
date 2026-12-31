// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SubscribeForm from "./SubscribeForm";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

describe("SubscribeForm feedback", () => {
  function submit(response: Response | Error) {
    const fetchMock = response instanceof Error ? vi.fn().mockRejectedValue(response) : vi.fn().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);
    render(<SubscribeForm />);
    fireEvent.change(screen.getByRole("textbox", { name: "Email address" }), { target: { value: "odette@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Subscribe" }));
  }

  it("says so, as an alert, when the server refuses", async () => {
    submit(new Response(JSON.stringify({ error: "x" }), { status: 500 }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/couldn.t subscribe/i);
    expect(screen.getByRole("button", { name: "Subscribe" })).toBeTruthy();
  });

  it("says so, as an alert, when the network fails", async () => {
    submit(new Error("offline"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn.t subscribe/i);
  });

  it("moves focus to the confirmation once subscribed", async () => {
    submit(new Response(JSON.stringify({ success: true })));
    const done = await screen.findByText(/subscribed!/);
    await waitFor(() => expect(document.activeElement).toBe(done));
  });
});
