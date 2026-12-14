// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DirectoryData } from "@/lib/portal/directory/load";
import { directoryCards } from "@/lib/portal/directory/view";

vi.mock("@/lib/portal/directory/actions", () => ({ contactPerson: vi.fn() }));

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

afterEach(cleanup);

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
