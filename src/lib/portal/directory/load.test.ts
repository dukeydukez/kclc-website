import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { assembleDirectory } = await import("./load");

const profile = (
  id: string,
  name: string,
  flags: Partial<{ e: boolean; p: boolean }> = {},
  over: Partial<{ status: "approved" | "suspended" | "pending"; avatar_path: string | null }> = {},
) => ({
  id,
  full_name: name,
  role_title: null,
  directory_show_email: flags.e ?? false,
  directory_show_phone: flags.p ?? false,
  status: "approved" as const,
  avatar_path: null,
  ...over,
});

describe("assembleDirectory", () => {
  const data = assembleDirectory(
    "me",
    [profile("b", "Bo Chen"), profile("a", "Ada Nwosu", { e: true })],
    [
      { id: "y", name: "Youth", archived: false },
      { id: "old", name: "Old choir", archived: true },
      { id: "w", name: "Worship", archived: false },
    ],
    [
      { ministry_id: "y", profile_id: "a", role: "team" },
      { ministry_id: "old", profile_id: "a", role: "lead" },
      { ministry_id: "y", profile_id: "b", role: "lead" },
    ],
    [
      { profile_id: "a", email: "ada@kclc.test", phone: "416" },
      { profile_id: "b", email: null, phone: null },
    ],
  );

  it("takes contact values from directory_contacts and still applies the flags", () => {
    expect(data.cards[0]).toMatchObject({ id: "a", email: "ada@kclc.test" });
    expect("phone" in data.cards[0]).toBe(false);
  });

  it("drops archived ministries from cards and the filter, and lists only ministries with people", () => {
    expect(data.cards[0].ministries.map((m) => m.name)).toEqual(["Youth"]);
    expect(data.ministries).toEqual([{ id: "y", name: "Youth" }]);
  });

  it("offers only ministries that an approved card belongs to", () => {
    const out = assembleDirectory(
      "me",
      [profile("a", "Ada Nwosu")],
      [
        { id: "y", name: "Youth", archived: false },
        { id: "w", name: "Worship", archived: false },
      ],
      [
        { ministry_id: "y", profile_id: "a", role: "team" },
        // A pending or suspended person: their membership is visible, their card isn't.
        { ministry_id: "w", profile_id: "pending", role: "lead" },
      ],
      [],
    );
    expect(out.ministries).toEqual([{ id: "y", name: "Youth" }]);
  });

  it("carries the viewer id so the page can tell their own card apart", () => {
    expect(data.viewerId).toBe("me");
  });

  it("gives each card its signed picture link, or null without one", () => {
    const out = assembleDirectory(
      "me",
      [profile("a", "Ada Nwosu", {}, { avatar_path: "a/1.webp" }), profile("b", "Bo Chen")],
      [],
      [],
      [],
      new Map([["a/1.webp", "https://x.test/a"]]),
    );
    expect(out.cards.map((c) => [c.id, c.avatarUrl])).toEqual([
      ["a", "https://x.test/a"],
      ["b", null],
    ]);
  });

  it("never serves a suspended person's picture, even with a path and a signed link", () => {
    const out = assembleDirectory(
      "me",
      [profile("s", "Sam Osei", {}, { status: "suspended", avatar_path: "s/1.webp" })],
      [],
      [],
      [],
      new Map([["s/1.webp", "https://x.test/s"]]),
    );
    expect(out.cards[0].avatarUrl).toBeNull();
  });
});
