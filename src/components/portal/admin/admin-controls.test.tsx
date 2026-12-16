// @vitest-environment jsdom
// Admin forms use the portal's 44px control scale and its navy primary.
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewOffboard } from "@/app/portal/preview/admin/offboard/fixtures";
import { buttonClass } from "../ui";
import { AdminFrame } from "./AdminFrame";
import { BUTTON, DANGER, INPUT, PRIMARY, SECONDARY } from "./format";
import { KeyDateRow } from "./KeyDateEditor";
import { MinistriesScreen } from "./MinistriesScreen";
import { OffboardScreen } from "./OffboardScreen";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/admin/offboard", () => ({ offboardPerson: vi.fn(), retryOffboardBan: vi.fn() }));
vi.mock("@/lib/portal/admin/content-actions", () => ({
  createMinistry: vi.fn(),
  updateMinistry: vi.fn(),
  addMinistryMember: vi.fn(),
  removeMinistryMember: vi.fn(),
  setMinistryArchived: vi.fn(),
  createKeyDate: vi.fn(),
  updateKeyDate: vi.fn(),
  deleteKeyDate: vi.fn(),
}));

afterEach(cleanup);

const MINISTRY = { id: "hospitality", slug: "hospitality", name: "Hospitality", description: null, sortOrder: 1, archived: false, writesPlan: true, sensitive: false, members: [] };

describe("admin controls", () => {
  it("inputs, selects and every button style are at least 44px tall", () => {
    for (const cls of [INPUT, BUTTON, PRIMARY, SECONDARY, DANGER]) expect(cls).toMatch(/\bmin-h-11\b/);
  });

  it("the admin primary is the portal's navy primary, not gold", () => {
    expect(PRIMARY).toMatch(/\bbg-navy\b/);
    expect(PRIMARY).not.toMatch(/\bbg-gold\b/);
    expect(buttonClass("primary")).toMatch(/\bbg-navy\b/);
  });

  it("the key date No events checkbox is a 44px label row with a 20px box", () => {
    render(
      <table>
        <tbody>
          <KeyDateRow />
        </tbody>
      </table>,
    );
    const box = screen.getByRole("checkbox", { name: "No events" });
    const row = box.closest("label") as HTMLElement;
    expect(row).not.toBeNull();
    expect(row.className).toMatch(/\bmin-h-11\b/);
    expect(box.className).toMatch(/\bh-5\b/);
    expect(box.className).toMatch(/\bw-5\b/);
  });

  it("Edit details is a 44px row", () => {
    render(<MinistriesScreen data={{ ministries: [MINISTRY], people: [] }} />);
    const summary = document.querySelector("summary") as HTMLElement;
    expect(summary.textContent).toContain("Edit details");
    expect(summary.className).toMatch(/\bflex\b/);
    expect(summary.className).toMatch(/\bmin-h-11\b/);
    expect(summary.className).toMatch(/\bitems-center\b/);
  });

  it("the admin sub-navigation is two rows of four below sm, with even padding on every link", () => {
    render(
      <AdminFrame title="People" current="/portal/admin/people" load={{ kind: "ok" }}>
        <p>Body</p>
      </AdminFrame>,
    );
    const nav = screen.getByRole("navigation", { name: "Admin" });
    const links = within(nav).getAllByRole("link");
    // Seven links in four columns: 4 + 3, never one alone on a third row.
    expect(Math.ceil(links.length / 4)).toBe(2);
    const grid = links[0].parentElement as HTMLElement;
    expect(grid.className).toMatch(/\bgrid\b/);
    expect(grid.className).toMatch(/\bgrid-cols-4\b/);
    expect(grid.className).toMatch(/\bsm:flex\b/);
    expect(grid.className.split(" ")).toContain("-mx-2");
    for (const l of links) {
      expect(l.className).toMatch(/\bpx-2\b/);
      expect(l.className).toMatch(/\bmin-h-11\b/);
      expect(l.className).toMatch(/\bmin-w-11\b/);
    }
  });

  it("a content admin sees only the content tabs: no Approvals, People, Digest or Audit log", () => {
    render(
      <AdminFrame title="Folders" current="/portal/admin/folders" load={{ kind: "ok", superAdmin: false }}>
        <p>Body</p>
      </AdminFrame>,
    );
    const links = within(screen.getByRole("navigation", { name: "Admin" })).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Ministries", "Folders", "Key dates"]);
  });

  it("a super admin sees every tab", () => {
    render(
      <AdminFrame title="People" current="/portal/admin/people" load={{ kind: "ok", superAdmin: true }}>
        <p>Body</p>
      </AdminFrame>,
    );
    const links = within(screen.getByRole("navigation", { name: "Admin" })).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Approvals", "People", "Ministries", "Folders", "Key dates", "Digest", "Audit log", "Sensitive folder record"]);
  });

  it("a content admin on a super admin page gets a clean refusal, not the page", () => {
    render(
      <AdminFrame title="Audit log" current="/portal/admin/audit" load={{ kind: "forbidden", superAdmin: false, superOnly: true }}>
        <p>Secret body</p>
      </AdminFrame>,
    );
    expect(screen.getByRole("alert").textContent).toBe(
      "Only a super admin can use this page. Ask a super admin if something here needs changing.",
    );
    expect(screen.queryByText("Secret body")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Admin" })).queryByRole("link", { name: "Audit log" })).toBeNull();
  });

  it("every admin sub-navigation link shows the portal's navy focus ring", () => {
    render(
      <AdminFrame title="People" current="/portal/admin/people" load={{ kind: "ok" }}>
        <p>Body</p>
      </AdminFrame>,
    );
    const links = within(screen.getByRole("navigation", { name: "Admin" })).getAllByRole("link");
    expect(links).toHaveLength(8);
    for (const l of links) {
      expect(l.className).toMatch(/\bfocus-visible:outline-2\b/);
      expect(l.className).toMatch(/\bfocus-visible:outline-offset-2\b/);
      expect(l.className).toMatch(/\bfocus-visible:outline-navy\b/);
    }
  });

  it("the offboard successor hint holds a 56ch measure", () => {
    render(<OffboardScreen data={previewOffboard("confirm")} />);
    const hint = screen.getByText(/^Events only move to someone who leads/);
    expect(hint.className).toMatch(/max-w-\[56ch\]/);
    expect(hint.className).toMatch(/\btext-pretty\b/);
  });
});
