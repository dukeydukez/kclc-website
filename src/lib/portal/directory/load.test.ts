import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data: unknown; error: { code?: string } | null };
let tableResults: Record<string, Result> = {};
let rpcResults: Record<string, Result> = {};
const rpcCalls: string[] = [];
const selects: Record<string, string> = {};
const requireAdmin = vi.fn();

function table(name: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "order", "limit"]) {
    chain[op] = (...args: unknown[]) => {
      if (op === "select") selects[name] = String(args[0]);
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(tableResults[name] ?? { data: [], error: null });
  return chain;
}

const db = {
  from: (name: string) => table(name),
  schema: () => ({
    rpc: async (fn: string) => {
      rpcCalls.push(fn);
      return rpcResults[fn] ?? { data: [], error: null };
    },
  }),
};

vi.mock("@/lib/portal/calendar/session", () => ({ calendarCaller: async () => ({ supabase: db, uid: "me" }) }));
vi.mock("@/lib/portal/admin/guard", () => ({ requireAdmin, requireSuperAdmin: requireAdmin }));
vi.mock("@/lib/portal/avatars/sign", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  signAvatarUrls: async () => new Map(),
}));

const { assembleDirectory, loadDirectory } = await import("./load");

const profile = (
  id: string,
  name: string,
  flags: Partial<{ e: boolean; p: boolean }> = {},
  over: Partial<{
    status: "approved" | "suspended" | "pending";
    avatar_path: string | null;
    preferred_name: string | null;
    birthday_month: number | null;
    birthday_day: number | null;
  }> = {},
) => ({
  id,
  full_name: name,
  role_title: null,
  directory_show_email: flags.e ?? false,
  directory_show_phone: flags.p ?? false,
  status: "approved" as const,
  avatar_path: null,
  preferred_name: null,
  birthday_month: null,
  birthday_day: null,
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

describe("loadDirectory birthdays", () => {
  const monique = profile("m", "Monique Brown", {}, { preferred_name: "Sis. Monique", birthday_month: 3, birthday_day: 4 });
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

  beforeEach(() => {
    tableResults = { profiles: { data: [monique], error: null } };
    rpcResults = {};
    rpcCalls.length = 0;
    requireAdmin.mockReset();
    errorSpy.mockClear();
  });

  it("reads the month, day and preferred name, never the year column", async () => {
    await loadDirectory();
    expect(selects.profiles).toContain("preferred_name, birthday_month, birthday_day");
    expect(selects.profiles).not.toContain("birth_year");
  });

  it("gives staff the month and day and the preferred name, with no year", async () => {
    const out = await loadDirectory();
    expect(out.kind === "ok" && out.data.cards[0]).toMatchObject({ birthday: "March 4", preferredName: "Sis. Monique", birthYear: null });
  });

  it("makes exactly one birth_years call and never asks requireAdmin", async () => {
    await loadDirectory();
    expect(rpcCalls.filter((f) => f === "birth_years")).toHaveLength(1);
    expect(rpcCalls).not.toContain("can_administer");
    expect(requireAdmin).not.toHaveBeenCalled();
  });

  it("adds the year when birth_years returns a row (super admins)", async () => {
    rpcResults = { birth_years: { data: [{ profile_id: "m", birth_year: 1980 }], error: null } };
    const out = await loadDirectory();
    expect(out.kind === "ok" && out.data.cards[0]).toMatchObject({ birthday: "March 4", birthYear: 1980 });
  });

  it("leaves the years out and logs, without failing the directory, when birth_years errors", async () => {
    rpcResults = { birth_years: { data: null, error: { code: "42501" } } };
    const out = await loadDirectory();
    expect(out.kind).toBe("ok");
    expect(out.kind === "ok" && out.data.cards[0]).toMatchObject({ birthday: "March 4", birthYear: null });
    expect(errorSpy).toHaveBeenCalledWith("[portal] birth years read failed", "42501");
  });
});
