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
    expect(within(links[0]).getByText("Person")).toBeTruthy();
    expect(links[0].getAttribute("aria-label")).toBe("Person B");
    expect(links[0].className).toMatch(/\bmin-h-11\b/);
    expect(links[0].className).toMatch(/\bmin-w-11\b/);
  });

  it("shows six faces and +2 when eight are online", () => {
    renderRow(new Set(people.slice(0, 8).map((p) => p.id)));
    expect(screen.getAllByRole("link")).toHaveLength(7);
    expect(screen.getByText("+2")).toBeTruthy();
  });

  it("makes +N a 44px link to the online Directory, named with the real total", () => {
    renderRow(new Set(people.slice(0, 8).map((p) => p.id)));
    const more = screen.getByRole("link", { name: "See all 8 people online" });
    expect(more.getAttribute("href")).toBe("/portal/directory?online=1");
    expect(more.className).toMatch(/\bmin-h-11\b/);
    expect(more.className).toMatch(/\bmin-w-11\b/);
  });

  it("shows each person's first name under their face, while the link keeps the full name", () => {
    const named = [{ id: "n1", name: "Grace Adeyemi-Williamson", avatarSrc: null }];
    render(
      <OnlineContext.Provider value={new Set(["n1"])}>
        <OnlineNow people={named} />
      </OnlineContext.Provider>,
    );
    const link = screen.getByRole("link", { name: "Grace Adeyemi-Williamson" });
    const first = within(link).getByText("Grace");
    expect(first.className).toMatch(/\btruncate\b/);
    expect(first.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows no +N at six or fewer", () => {
    renderRow(new Set(people.slice(0, 6).map((p) => p.id)));
    expect(screen.getAllByRole("link")).toHaveLength(6);
    expect(screen.queryByText(/^\+/)).toBeNull();
    expect(screen.queryByRole("link", { name: /people online/ })).toBeNull();
  });

  it("lets the name run wider than the face from 768 up, and keeps it at 44px on a phone", () => {
    renderRow(new Set(["p1"]));
    const face = screen.getAllByRole("link")[0];
    expect(face.className).toMatch(/(^|\s)w-11(\s|$)/);
    expect(face.className).toMatch(/\bmd:w-auto\b/);
    expect(face.className).toMatch(/\bmd:max-w-24\b/);
  });

  it("underlines +N at rest so it reads as a link", () => {
    renderRow(new Set(people.slice(0, 8).map((p) => p.id)));
    const label = screen.getByText("+2");
    expect(label.className).toMatch(/\bunderline\b/);
    expect(label.className).toMatch(/\bunderline-offset-/);
  });

  it("omits the name label, with no empty box, when the name is only spaces", () => {
    const blank = [{ id: "x", name: "   ", avatarSrc: null }];
    render(
      <OnlineContext.Provider value={new Set(["x"])}>
        <OnlineNow people={blank} />
      </OnlineContext.Provider>,
    );
    expect(document.querySelector("a span.truncate")).toBeNull();
  });
});
