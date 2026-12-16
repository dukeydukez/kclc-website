import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Call = { op: string; args: unknown[] };
let calls: Call[] = [];
let result: { data: unknown; error: { code?: string } | null } = { data: [], error: null };
let throws = false;

function client() {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "not", "limit"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ op, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: typeof result) => void, reject: (e: unknown) => void) =>
    throws ? reject(new Error("boom")) : resolve(result);
  return { from: (table: string) => (calls.push({ op: "from", args: [table] }), chain) };
}

const { BIRTHDAY_COLUMNS, readBirthdayPeople } = await import("./people");

const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  calls = [];
  result = { data: [], error: null };
  throws = false;
  errorSpy.mockClear();
});

describe("readBirthdayPeople", () => {
  it("never selects birth_year", () => {
    expect(BIRTHDAY_COLUMNS).toBe("id, full_name, preferred_name, birthday_month, birthday_day, status");
    expect(BIRTHDAY_COLUMNS).not.toContain("birth_year");
  });

  it("reads approved profiles with a month, capped at 1000", async () => {
    await readBirthdayPeople(client() as never);
    expect(calls).toEqual([
      { op: "from", args: ["profiles"] },
      { op: "select", args: [BIRTHDAY_COLUMNS] },
      { op: "eq", args: ["status", "approved"] },
      { op: "not", args: ["birthday_month", "is", null] },
      { op: "limit", args: [1000] },
    ]);
  });

  it("keeps approved real days only, even if a suspended row or a bad day slips through", async () => {
    result = {
      data: [
        { id: "a", full_name: "Ann Lee", preferred_name: "Annie", birthday_month: 3, birthday_day: 4, status: "approved" },
        { id: "s", full_name: "Sus Pended", preferred_name: null, birthday_month: 3, birthday_day: 4, status: "suspended" },
        { id: "bad", full_name: "Bad Day", preferred_name: null, birthday_month: 4, birthday_day: 31, status: "approved" },
      ],
      error: null,
    };
    expect(await readBirthdayPeople(client() as never)).toEqual([
      { id: "a", fullName: "Ann Lee", preferredName: "Annie", month: 3, day: 4 },
    ]);
  });

  it("is cosmetic: an error logs a code and returns nobody", async () => {
    result = { data: null, error: { code: "42501" } };
    expect(await readBirthdayPeople(client() as never)).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[portal] birthday read failed", "42501");
  });

  it("is cosmetic: a thrown read returns nobody", async () => {
    throws = true;
    expect(await readBirthdayPeople(client() as never)).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith("[portal] birthday read failed", "Error");
  });
});
