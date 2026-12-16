// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DirectoryData } from "@/lib/portal/directory/load";
import { directoryCards } from "@/lib/portal/directory/view";
import { OnlineContext } from "../online/OnlineContext";

vi.mock("@/lib/portal/directory/actions", () => ({ contactPerson: vi.fn() }));
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }) }));
const filterSpy = vi.fn();
vi.mock("@/lib/portal/directory/view", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/portal/directory/view")>();
  return { ...real, filterCards: (...a: Parameters<typeof real.filterCards>) => (filterSpy(), real.filterCards(...a)) };
});

const { DirectoryScreen } = await import("./DirectoryScreen");

const data = (): DirectoryData => ({
  cards: directoryCards(
    [
      { id: "a", fullName: "Grace Adeyemi-Williamson", roleTitle: "Children’s Ministry Coordinator", showEmail: false, showPhone: false, avatarUrl: "https://x.test/g.webp" },
      { id: "b", fullName: "Samuel Osei", roleTitle: null, showEmail: false, showPhone: false },
    ],
    [],
  ),
  ministries: [],
  viewerId: "me",
});

afterEach(() => {
  cleanup();
  replace.mockReset();
  filterSpy.mockReset();
  window.history.replaceState({}, "", "/");
});

describe("DirectoryScreen cards", () => {
  it("shows a large picture on a card, with the name as alt text and a hyphen that can't break", () => {
    render(<DirectoryScreen data={data()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    const card = screen.getByRole("heading", { name: "Grace Adeyemi\u2011Williamson" }).closest("li") as HTMLElement;
    const pic = within(card).getByRole("img", { name: "Grace Adeyemi-Williamson" });
    expect(pic.getAttribute("width")).toBe("64");
  });

  it("shows initials on a card without a picture", () => {
    render(<DirectoryScreen data={data()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    const card = screen.getByRole("heading", { name: "Samuel Osei" }).closest("li") as HTMLElement;
    expect(within(card).queryByRole("img")).toBeNull();
    expect(card.textContent).toContain("SO");
  });
});

describe("DirectoryScreen birthdays", () => {
  const withBirthday = (birthYear?: number): DirectoryData => ({
    cards: directoryCards(
      [{ id: "m", fullName: "Monique Brown", roleTitle: null, showEmail: false, showPhone: false, preferredName: "Sis. Monique", birthdayMonth: 3, birthdayDay: 4, birthYear }],
      [],
    ),
    ministries: [],
    viewerId: "me",
  });
  const cardFor = () => screen.getByRole("heading", { name: "Sis. Monique" }).closest("li") as HTMLElement;

  it("shows staff the birthday as month and day", () => {
    render(<DirectoryScreen data={withBirthday()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    const card = cardFor();
    expect(card.textContent).toContain("Birthday: March 4");
    expect(card.textContent).not.toMatch(/March 4, \d{4}/);
  });

  it("leads with the preferred name and keeps the full name underneath", () => {
    render(<DirectoryScreen data={withBirthday()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    const card = cardFor();
    expect(within(card).getByRole("heading").textContent).toBe("Sis. Monique");
    expect(within(card).getByText("Monique Brown")).toBeTruthy();
    expect(card.textContent).not.toContain("Goes by");
  });

  it("addresses the contact dialog to the preferred name", () => {
    // jsdom has no modal dialogs; opening just sets the attribute, as in ContactDialog.test.
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    render(<DirectoryScreen data={withBirthday()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    fireEvent.click(within(cardFor()).getByRole("button", { name: /^Contact me\s*:\s*Sis\.\s+Monique$/ }));
    expect(screen.getByRole("dialog").textContent?.replace(/\s+/g, " ")).toContain("Contact Sis. Monique");
  });

  it("adds the year when the loader read one (super admins)", () => {
    render(<DirectoryScreen data={withBirthday(1980)} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    expect(cardFor().textContent).toContain("Birthday: March 4, 1980");
  });

  it("guard: shows neither line for someone who shared nothing", () => {
    render(<DirectoryScreen data={data()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />);
    const card = screen.getByRole("heading", { name: "Samuel Osei" }).closest("li") as HTMLElement;
    expect(card.textContent).not.toContain("Birthday");
    expect(within(card).getAllByText("Samuel Osei")).toHaveLength(1);
  });
});

describe("DirectoryScreen online dots", () => {
  const renderWith = (online: ReadonlySet<string> | null) =>
    render(
      <OnlineContext.Provider value={online}>
        <DirectoryScreen data={data()} preview={{ themeDate: new Date("2027-01-04T15:00:00Z") }} />
      </OnlineContext.Provider>,
    );

  it("marks only the online person's card", () => {
    renderWith(new Set(["b"]));
    const a = screen.getByRole("heading", { name: "Grace Adeyemi\u2011Williamson" }).closest("li") as HTMLElement;
    const b = screen.getByRole("heading", { name: "Samuel Osei" }).closest("li") as HTMLElement;
    expect(within(b).getByText("Online")).toBeTruthy();
    expect(within(a).queryByText("Online")).toBeNull();
  });

  it("marks nobody when the viewer can't see who is online", () => {
    renderWith(null);
    expect(screen.queryByText("Online")).toBeNull();
  });

  it("gives each card an anchor for the Home row to link to", () => {
    renderWith(null);
    expect(document.getElementById("person-a")?.tagName).toBe("LI");
    expect(document.getElementById("person-b")?.tagName).toBe("LI");
  });
});

describe("DirectoryScreen Online now filter", () => {
  const T = { themeDate: new Date("2027-01-04T15:00:00Z") };
  const renderWith = (online: ReadonlySet<string> | null, initialOnlineOnly = false) =>
    render(
      <OnlineContext.Provider value={online}>
        <DirectoryScreen data={data()} preview={T} initialOnlineOnly={initialOnlineOnly} />
      </OnlineContext.Provider>,
    );

  it("has no toggle for a viewer who can't see who is online", () => {
    renderWith(null);
    expect(screen.queryByRole("checkbox", { name: "Online now" })).toBeNull();
  });

  it("ignores ?online=1 for a viewer who can't see who is online", () => {
    renderWith(null, true);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(screen.queryByText("Nobody else is online right now.")).toBeNull();
  });

  it("filters to online people when the toggle is switched on", () => {
    renderWith(new Set(["b"]));
    const toggle = screen.getByRole("checkbox", { name: "Online now" }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(screen.queryByRole("heading", { name: "Grace Adeyemi\u2011Williamson" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Samuel Osei" })).toBeTruthy();
    expect(screen.getByText("Showing 1 person.")).toBeTruthy();
  });

  it("starts filtered when ?online=1 is set for an admin", () => {
    renderWith(new Set(["b"]), true);
    expect((screen.getByRole("checkbox", { name: "Online now" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(1);
  });

  it("says so when nobody else is online, with no count line and no extra body", () => {
    renderWith(new Set(), true);
    expect(screen.getByText("Nobody else is online right now.")).toBeTruthy();
    expect(screen.queryByText(/Showing 0 people/)).toBeNull();
    expect(screen.queryByText(/Untick|Turn off Online now/)).toBeNull();
  });

  it("uses the no-results state, not the online one, when a search matches nobody online", () => {
    renderWith(new Set(["b"]), true);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Grace" } });
    expect(screen.queryByText("Nobody else is online right now.")).toBeNull();
    expect(screen.getByText("Nobody matches that search.")).toBeTruthy();
    expect(screen.getByText("Showing 0 people.")).toBeTruthy();
  });

  it("calls filterCards once per render pass", () => {
    renderWith(new Set(), true);
    expect(filterSpy).toHaveBeenCalledTimes(1);
  });

  it("writes ?online=1 on tick and removes it on untick, keeping other params", () => {
    window.history.replaceState({}, "", "/portal/directory?ref=home");
    renderWith(new Set(["b"]));
    const toggle = screen.getByRole("checkbox", { name: "Online now" });
    fireEvent.click(toggle);
    expect(replace).toHaveBeenLastCalledWith("/portal/directory?ref=home&online=1", { scroll: false });
    fireEvent.click(toggle);
    expect(replace).toHaveBeenLastCalledWith("/portal/directory?ref=home", { scroll: false });
  });

  it("drops the query string entirely when it was the only param", () => {
    window.history.replaceState({}, "", "/portal/directory?online=1");
    renderWith(new Set(["b"]), true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Online now" }));
    expect(replace).toHaveBeenLastCalledWith("/portal/directory", { scroll: false });
  });

  it("gives the toggle label the same type as the other filter labels", () => {
    renderWith(new Set(["b"]));
    const cls = (el: Element | null) => (el?.className ?? "").split(/\s+/);
    const ministry = cls(screen.getByText("Ministry"));
    const online = cls(screen.getByRole("checkbox", { name: "Online now" }).closest("label"));
    for (const c of ["text-sm", "font-semibold", "text-navy"]) {
      expect(ministry).toContain(c);
      expect(online).toContain(c);
    }
  });

  it("gives the toggle a 44px target", () => {
    renderWith(new Set(["b"]));
    expect(screen.getByRole("checkbox", { name: "Online now" }).closest("label")?.className).toMatch(/\bmin-h-11\b/);
  });
});
