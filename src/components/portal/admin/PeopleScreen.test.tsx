// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersonEntry } from "@/lib/portal/admin/load";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/admin/actions", () => ({
  setChurchRole: vi.fn(),
  setMfaRequiredFrom: vi.fn(),
  suspendPerson: vi.fn(),
  reinstatePerson: vi.fn(),
  resetTwoFactor: vi.fn(),
}));

vi.mock("@/lib/portal/view-as/actions", () => ({ startViewAs: vi.fn() }));

const { PeopleScreen } = await import("./PeopleScreen");

const GRACE: PersonEntry = {
  id: "p-grace",
  fullName: "Grace Adeyemi-Williamson",
  roleTitle: "Children’s Ministry Coordinator",
  status: "approved",
  churchRole: "staff",
  mfaRequiredFrom: null,
  ministries: ["Youth", "Hospitality and Welcome Team"],
  avatarUrl: null,
};
const NIA: PersonEntry = { ...GRACE, id: "p-nia", fullName: "Nia Thompson", status: "suspended", ministries: [] };
const ME: PersonEntry = { ...GRACE, id: "me", fullName: "Keisha Campbell-Richards", churchRole: "admin", mfaRequiredFrom: "2026-12-28" };

afterEach(cleanup);

const people = () => render(<PeopleScreen people={[GRACE, NIA, ME]} selfId="me" />);

describe("PeopleScreen layouts", () => {
  it("renders a list of cards (below xl) and a real table (from xl), each with one entry per person", () => {
    people();
    const list = screen.getByRole("list", { name: "People" });
    expect(list.className).toMatch(/\bxl:hidden\b/);
    expect(list.getAttribute("role")).toBe("list");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    const table = screen.getByRole("table");
    expect(table.closest("div")?.className).toMatch(/\bhidden\b.*\bxl:block\b/);
    expect(within(table).getAllByRole("rowheader")).toHaveLength(3);
    expect(within(table).getAllByRole("columnheader").map((c) => c.textContent)).toEqual([
      "Name",
      "Status",
      "Church role",
      "Ministries",
      "Two-step sign-in",
      "Account",
    ]);
  });

  it("makes the name the link to the person page, with no separate Picture link", () => {
    people();
    for (const scope of [screen.getByRole("list", { name: "People" }), screen.getByRole("table")]) {
      const link = within(scope).getByRole("link", { name: "Grace Adeyemi‑Williamson" });
      expect(link.getAttribute("href")).toBe("/portal/admin/people/p-grace");
      expect(link.className).toMatch(/\bmin-h-11\b/);
      expect(within(scope).queryByRole("link", { name: /^Picture/ })).toBeNull();
    }
  });

  it("keeps Suspend or Reinstate in the row, and leaves Reset two-step sign-in and Offboard to the person page", () => {
    people();
    const table = screen.getByRole("table");
    expect(within(table).getByRole("button", { name: "Suspend" })).toBeTruthy();
    expect(within(table).getByRole("button", { name: "Reinstate" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset two-step sign-in" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Offboard/ })).toBeNull();
  });

  it("asks before suspending, with the same words as before", () => {
    people();
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Suspend" }));
    expect(screen.getByText("Suspend Grace Adeyemi-Williamson? They’ll be signed out and blocked from signing in.")).toBeTruthy();
  });

  it("shows each card's status beside the name and the rest as label and value pairs", () => {
    people();
    const card = within(screen.getByRole("list", { name: "People" })).getAllByRole("listitem")[1];
    const heading = within(card).getByRole("heading", { level: 2 });
    expect(heading.textContent).toContain("Nia Thompson");
    expect(heading.parentElement?.textContent).toContain("Suspended");
    const terms = within(card).getAllByRole("term").map((t) => t.textContent);
    expect(terms).toEqual(["Church role", "Ministries", "Two-step sign-in", "Account"]);
  });

  it("balances the ministries and keeps each ministry's last two words together", () => {
    people();
    const table = screen.getByRole("table");
    const [cell] = within(table).getAllByText("Youth, Hospitality and Welcome\u00A0Team", { normalizer: (t) => t });
    expect(cell.className).toMatch(/\btext-balance\b/);
  });

  it("tells an admin who manages their own account in words that don't strand a single word in the narrow column", () => {
    people();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Managed by another admin.")).toBeTruthy();
    expect(screen.queryByText("Another admin manages your account.")).toBeNull();
  });

  it("sets the name link at a 22px line so a two-line name stays inside the 44px tap height", () => {
    people();
    const link = within(screen.getByRole("table")).getByRole("link", { name: "Grace Adeyemi‑Williamson" });
    expect(link.className).toMatch(/\bleading-snug\b/);
  });

  it("puts You in the role line for the signed-in admin, never as a stray (you) after the name", () => {
    people();
    expect(screen.queryByText("(you)")).toBeNull();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Children’s Ministry Coordinator\u00A0· You", { normalizer: (t) => t })).toBeTruthy();
    const link = within(table).getByRole("link", { name: "Keisha Campbell‑Richards" });
    expect(link.parentElement?.textContent).not.toContain("you");
    const list = screen.getByRole("list", { name: "People" });
    expect(within(list).getByText("Children’s Ministry Coordinator\u00A0· You", { normalizer: (t) => t })).toBeTruthy();
  });

  it("never lets a long name squeeze the avatar: its wrapper doesn't shrink in either layout", () => {
    const { container } = people();
    const wrappers = [...container.querySelectorAll("span.pt-1\\.5")];
    expect(wrappers).toHaveLength(6);
    for (const w of wrappers) expect(w.className).toMatch(/\bshrink-0\b/);
  });

  it("gives every control a unique id across the two layouts", () => {
    const { container } = people();
    const ids = [...container.querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("church role picker", () => {
  it("offers Super admin first, then Admin, so a super admin can grant either", () => {
    people();
    const [picker] = screen.getAllByRole("combobox", { name: `Church role for ${GRACE.fullName}` });
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Super admin",
      "Admin",
      "Leadership",
      "Staff",
    ]);
  });

  it("shows a super admin's role as Super admin", () => {
    render(<PeopleScreen people={[{ ...ME, churchRole: "super_admin" }]} selfId="me" />);
    const [picker] = screen.getAllByRole("combobox", { name: `Church role for ${ME.fullName}` }) as HTMLSelectElement[];
    expect(picker.selectedOptions[0].textContent).toBe("Super admin");
  });
});

describe("View as in People", () => {
  const DECLINED: PersonEntry = { ...GRACE, id: "p-dee", fullName: "Dee Marsh", status: "declined" };
  const viewAsButtons = (name: string) => screen.queryAllByRole("button", { name: `View as ${name}` });

  it("shows View as on approved rows for a super admin", () => {
    render(<PeopleScreen people={[GRACE, NIA, ME]} selfId="me" canViewAs />);
    // Once in the card list and once in the table.
    expect(viewAsButtons(GRACE.fullName)).toHaveLength(2);
  });

  it("not on own row", () => {
    render(<PeopleScreen people={[GRACE, ME]} selfId="me" canViewAs />);
    expect(viewAsButtons(ME.fullName)).toHaveLength(0);
    // The same list's approved row for someone else does offer it.
    expect(viewAsButtons(GRACE.fullName)).toHaveLength(2);
  });

  it("not on suspended or declined rows", () => {
    render(<PeopleScreen people={[NIA, DECLINED, GRACE]} selfId="me" canViewAs />);
    expect(viewAsButtons(NIA.fullName)).toHaveLength(0);
    expect(viewAsButtons(DECLINED.fullName)).toHaveLength(0);
    expect(viewAsButtons(GRACE.fullName)).toHaveLength(2);
  });

  it("not for an admin who isn't a super admin", () => {
    render(<PeopleScreen people={[GRACE, NIA, ME]} selfId="me" />);
    expect(screen.queryAllByRole("button", { name: /^View as/ })).toHaveLength(0);
    cleanup();
    // The same people, for a Super Admin, do offer it.
    render(<PeopleScreen people={[GRACE, NIA, ME]} selfId="me" canViewAs />);
    expect(viewAsButtons(GRACE.fullName)).toHaveLength(2);
  });
});
