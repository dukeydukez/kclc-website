// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const connection = vi.fn(async () => {});
vi.mock("next/server", () => ({ connection }));

const { default: PortalNotFound } = await import("./not-found");

afterEach(cleanup);

describe("/portal not-found", () => {
  it("renders per request (so the proxy's nonce applies) and links back to the portal home with a plain <a>", async () => {
    render(await PortalNotFound());
    expect(connection).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/couldn.t find that page/i);
    const home = screen.getByRole("link", { name: /portal home/i });
    expect(home.getAttribute("href")).toBe("/portal");
  });
});
