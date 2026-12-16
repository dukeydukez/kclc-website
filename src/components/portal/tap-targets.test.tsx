// @vitest-environment jsdom
// D1: every tap target on a 390 px screen is at least 44 px (min-h-11 / min-w-11).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonClass } from "./ui";
import { Checkbox, TextField, TextLink } from "./auth/fields";
import { DirectoryScreen } from "./directory/DirectoryScreen";
import { previewDirectory } from "@/app/portal/preview/directory/fixtures";
import { AdminFrame } from "./admin/AdminFrame";
import { FollowKingsway } from "./FollowKingsway";
import { ChangesScreen } from "./changes/ChangesScreen";
import { CHANGES } from "@/lib/portal/changes/entries";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});

vi.mock("@/lib/portal/directory/actions", () => ({ contactPerson: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }) }));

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

  it("the checkbox row is a 44 px label that toggles the box", () => {
    render(<Checkbox name="keepSignedIn" label="Keep me signed in on this device" />);
    const box = screen.getByLabelText("Keep me signed in on this device") as HTMLInputElement;
    const row = box.closest("label") as HTMLElement;
    expect(row.className).toMatch(/\bmin-h-11\b/);
    row.click();
    expect(box.checked).toBe(true);
  });

  it("directory email and phone links are at least 44 px tall", () => {
    render(<DirectoryScreen data={previewDirectory()} />);
    const links = screen.getAllByRole("link").filter((a) => /^(mailto|tel):/.test(a.getAttribute("href") ?? ""));
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) expect(a.className).toMatch(/\bmin-h-11\b/);
  });

  it("admin sub-navigation links are at least 44 px tall and wide", () => {
    render(
      <AdminFrame title="People" current="/portal/admin/people" load={{ kind: "ok" }}>
        <p>Body</p>
      </AdminFrame>,
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(8);
    for (const a of links) {
      expect(a.className).toMatch(/\bmin-h-11\b/);
      expect(a.className).toMatch(/\bmin-w-11\b/);
    }
  });

  it("Follow Kingsway links are at least 44 px tall and wide", () => {
    render(<FollowKingsway tone="onNavy" />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    for (const a of links) {
      expect(a.className).toMatch(/\bmin-h-11\b/);
      expect(a.className).toMatch(/\bmin-w-11\b/);
    }
  });

  it("What’s new Try it links and the Ask button are at least 44 px tall and wide", () => {
    render(<ChangesScreen entries={CHANGES} />);
    const links = screen.getAllByRole("link", { name: /^Try it:/ });
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) {
      expect(a.className).toMatch(/\bmin-h-11\b/);
      expect(a.className).toMatch(/\bmin-w-11\b/);
    }
    expect(buttonClass("primary")).toMatch(/\bmin-h-11\b/);
  });

  it("Contact me buttons keep the visible label at the start of their name (WCAG 2.5.3)", () => {
    render(<DirectoryScreen data={previewDirectory()} />);
    // jsdom spaces the hidden span as a block ("Contact me : Name"); browsers read "Contact me: Name".
    const buttons = screen.getAllByRole("button", { name: /^Contact me\b/ });
    expect(buttons.length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /^Contact me ?: Samuel Osei$/ })).toBeTruthy();
    for (const b of buttons) expect(b.getAttribute("aria-label")).toBeNull();
  });
;
});
