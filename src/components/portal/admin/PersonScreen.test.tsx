// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
const resetTwoFactor = vi.fn(async (_id: string) => ({ ok: true as const, message: "Reset." }));
vi.mock("@/lib/portal/admin/actions", () => ({ resetTwoFactor: (id: string) => resetTwoFactor(id) }));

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

  it("asks for the person's OK on someone else's page, but not on your own", () => {
    render(<PersonScreen data={{ person: person("approved"), isSelf: false }} />);
    expect(screen.getByText(/only with Jordan’s OK/)).toBeTruthy();
    cleanup();
    render(<PersonScreen data={{ person: person("approved"), isSelf: true }} />);
    expect(screen.queryByText(/only with .* OK/)).toBeNull();
  });

  it("shows the My account policy line on your own page, where the consent line is gone, and not on someone else's", () => {
    render(<PersonScreen data={{ person: person("approved"), isSelf: true }} />);
    expect(screen.getByText(/A profile picture is a clear photo of you\. No children, no group shots, no logos\./)).toBeTruthy();
    cleanup();
    render(<PersonScreen data={{ person: person("approved"), isSelf: false }} />);
    expect(screen.queryByText(/A profile picture is a clear photo of you/)).toBeNull();
  });

  it("says when the person can't be found", () => {
    render(<PersonScreen data={{ person: null, isSelf: false }} />);
    expect(screen.getByText("We couldn’t find that person.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to People" })).toBeTruthy();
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

describe("PersonScreen account actions (moved from the People row)", () => {
  it("offers Offboard as a link to the offboarding page, for an approved person who isn't you", () => {
    render(<PersonScreen data={{ person: person("approved"), isSelf: false }} />);
    const panel = screen.getByRole("region", { name: "Account" });
    const link = within(panel).getByRole("link", { name: "Offboard Jordan Clarke" });
    expect(link.getAttribute("href")).toBe(`/portal/admin/people/${JORDAN}/offboard`);
    expect(link.className).toMatch(/\bmin-h-11\b/);
  });

  it("resets two-step sign-in only after the same confirm step, through the same aal2-gated action", async () => {
    resetTwoFactor.mockClear();
    render(<PersonScreen data={{ person: person("approved"), isSelf: false }} />);
    const panel = screen.getByRole("region", { name: "Account" });
    fireEvent.click(within(panel).getByRole("button", { name: "Reset two-step sign-in" }));
    expect(resetTwoFactor).not.toHaveBeenCalled();
    expect(within(panel).getByText("Remove Jordan Clarke’s sign-in app? Only do this after confirming who they are.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Confirm" }));
    });
    expect(resetTwoFactor).toHaveBeenCalledWith(JORDAN);
    expect(within(panel).getByText("Reset.")).toBeTruthy();
  });

  it("Cancel leaves the reset undone", () => {
    resetTwoFactor.mockClear();
    render(<PersonScreen data={{ person: person("approved"), isSelf: false }} />);
    fireEvent.click(screen.getByRole("button", { name: "Reset two-step sign-in" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(resetTwoFactor).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Reset two-step sign-in" })).toBeTruthy();
  });

  it("keeps Reset for a suspended person, as the row did, but not Offboard", () => {
    render(<PersonScreen data={{ person: person("suspended"), isSelf: false }} />);
    expect(screen.getByRole("button", { name: "Reset two-step sign-in" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Offboard/ })).toBeNull();
  });

  it("offers neither on your own page", () => {
    render(<PersonScreen data={{ person: person("approved"), isSelf: true }} />);
    expect(screen.queryByRole("region", { name: "Account" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset two-step sign-in" })).toBeNull();
    expect(screen.queryByRole("link", { name: /Offboard/ })).toBeNull();
  });

  it("shows no Account section for a pending applicant: there's nothing to reset or offboard yet", () => {
    render(<PersonScreen data={{ person: person("pending"), isSelf: false }} />);
    expect(screen.queryByRole("region", { name: "Account" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset two-step sign-in" })).toBeNull();
  });

  it("never runs the reset in preview", async () => {
    resetTwoFactor.mockClear();
    render(<PersonScreen data={{ person: person("approved"), isSelf: false }} preview />);
    fireEvent.click(screen.getByRole("button", { name: "Reset two-step sign-in" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    expect(resetTwoFactor).not.toHaveBeenCalled();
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
