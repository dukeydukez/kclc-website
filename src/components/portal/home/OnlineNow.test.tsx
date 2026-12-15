// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OnlineContext } from "../online/OnlineContext";
import { OnlineNow } from "./OnlineNow";

afterEach(cleanup);

const people = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, name: `Person ${String.fromCharCode(65 + i)}`, avatarSrc: null }));

function renderRow(online: ReadonlySet<string> | null) {
  return render(
    <OnlineContext.Provider value={online}>
      <OnlineNow people={people} />
    </OnlineContext.Provider>,
  );
}

describe("OnlineNow", () => {
  it("renders nothing for a viewer who can't see who is online", () => {
    const { container } = renderRow(null);
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when nobody else is online", () => {
    const { container } = renderRow(new Set());
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when the online ids match nobody in the list", () => {
    const { container } = renderRow(new Set(["ghost"]));
    expect(container.firstChild).toBeNull();
  });

  it("shows the heading and links each face to the Directory card", () => {
    renderRow(new Set(["p1", "p3"]));
    expect(screen.getByRole("heading", { name: "Online now" })).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/portal/directory#person-p1", "/portal/directory#person-p3"]);
    expect(within(links[0]).getByText("PB")).toBeTruthy();
    expect(links[0].getAttribute("aria-label")).toBe("Person B");
    expect(links[0].className).toMatch(/\bmin-h-11\b/);
    expect(links[0].className).toMatch(/\bmin-w-11\b/);
  });

  it("shows six faces and +2 when eight are online", () => {
    renderRow(new Set(people.slice(0, 8).map((p) => p.id)));
    expect(screen.getAllByRole("link")).toHaveLength(6);
    expect(screen.getByText("+2")).toBeTruthy();
  });

  it("shows no +N at six or fewer", () => {
    renderRow(new Set(people.slice(0, 6).map((p) => p.id)));
    expect(screen.getAllByRole("link")).toHaveLength(6);
    expect(screen.queryByText(/^\+/)).toBeNull();
  });
});
