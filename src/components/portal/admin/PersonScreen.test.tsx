// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PersonEntry } from "@/lib/portal/admin/load";
import type { AccountStatus } from "@/lib/portal/database.aliases";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/avatars/actions", () => ({}));
vi.mock("@/lib/portal/admin/actions", () => ({}));

const { PersonScreen } = await import("./PersonScreen");
const { PersonRow } = await import("./PersonRow");
const { AdminFrame } = await import("./AdminFrame");

const JORDAN = "33333333-3333-4333-8333-333333333333";
const person = (status: AccountStatus, extra: Partial<{ avatarUrl: string | null; hasPicture: boolean }> = {}) => ({
  id: JORDAN,
  fullName: "Jordan Clarke",
  status,
  avatarUrl: null,
  hasPicture: false,
  ...extra,
});

afterEach(cleanup);

describe("PersonScreen", () => {
  it("shows the status and the admin picture editor for that person, with a way back", () => {
    render(<PersonScreen data={{ person: person("suspended"), isSelf: false }} />);
    expect(screen.getByText("Suspended")).toBeTruthy();
    const panel = screen.getByRole("region", { name: "Profile picture" });
    expect(within(panel).getByRole("button", { name: "Add a picture for Jordan Clarke" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to People" }).getAttribute("href")).toBe("/portal/admin/people");
  });

  it("offers Remove when a picture is stored but its link didn't sign", () => {
    render(<PersonScreen data={{ person: person("approved", { hasPicture: true }), isSelf: false }} />);
    expect(screen.getByRole("button", { name: "Remove picture for Jordan Clarke" })).toBeTruthy();
  });

  it("works on your own page too, and says so", () => {
    render(<PersonScreen data={{ person: person("approved"), isSelf: true }} />);
    expect(screen.getByText(/This is you/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add a picture for Jordan Clarke" })).toBeTruthy();
  });

  it("says when the person can't be found", () => {
    render(<PersonScreen data={{ person: null, isSelf: false }} />);
    expect(screen.getByText("We couldn’t find that person.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to People" })).toBeTruthy();
  });
});

describe("PersonRow picture link", () => {
  const entry = (status: AccountStatus): PersonEntry => ({
    id: JORDAN,
    fullName: "Jordan Clarke",
    roleTitle: null,
    status,
    churchRole: "staff",
    mfaRequiredFrom: null,
    ministries: [],
    avatarUrl: null,
  });

  it.each([
    ["approved", false],
    ["suspended", false],
    ["declined", false],
    ["approved", true],
  ] as const)("links to the person page for a %s person (self: %s)", (status, isSelf) => {
    render(
      <table>
        <tbody>
          <PersonRow person={entry(status)} isSelf={isSelf} />
        </tbody>
      </table>,
    );
    const link = screen.getByRole("link", { name: "Picture for Jordan Clarke" });
    expect(link.getAttribute("href")).toBe(`/portal/admin/people/${JORDAN}`);
    expect(link.className).toMatch(/\bmin-h-11\b/);
  });
});

describe("PersonRow avatar", () => {
  const entry: PersonEntry = {
    id: JORDAN,
    fullName: "Jordan Clarke",
    roleTitle: "Media Lead",
    status: "approved",
    churchRole: "staff",
    mfaRequiredFrom: null,
    ministries: [],
    avatarUrl: "https://x.test/j.webp",
  };
  const row = (p: PersonEntry) =>
    render(
      <table>
        <tbody>
          <PersonRow person={p} isSelf={false} />
        </tbody>
      </table>,
    );

  it("shows the picture next to the name", () => {
    row(entry);
    const header = screen.getByRole("rowheader");
    expect(within(header).getByRole("img", { name: "Jordan Clarke" }).getAttribute("width")).toBe("32");
  });

  it("shows initials without a picture", () => {
    row({ ...entry, avatarUrl: null });
    expect(screen.getByRole("rowheader").textContent).toContain("JC");
  });
});

describe("AdminFrame header avatar", () => {
  it("puts the leading avatar beside the page title", () => {
    render(
      <AdminFrame title="Jordan Clarke" current="/portal/admin/people" load={{ kind: "ok" }} leading={<span data-testid="lead" />}>
        <p>Body</p>
      </AdminFrame>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "Jordan Clarke" });
    expect(heading.parentElement?.contains(screen.getByTestId("lead"))).toBe(true);
  });
});
