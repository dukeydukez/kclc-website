import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Every table read answers with no rows; the chain ignores its filters.
function chain(): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  for (const op of ["select", "eq", "neq", "lt", "or", "order", "limit", "not"]) c[op] = () => c;
  c.then = (resolve: (r: unknown) => void) => resolve({ data: [], error: null });
  return c;
}

const supabase = { from: () => chain() };

vi.mock("./session", () => ({
  calendarCaller: async () => ({ supabase, uid: "me", leadership: false, admin: false, superAdmin: false }),
  logCalendarFailure: () => {},
}));

const readBirthdayPeople = vi.fn();
vi.mock("../birthdays/people", () => ({ readBirthdayPeople: (...args: unknown[]) => readBirthdayPeople(...args) }));

const { loadMonth } = await import("./load");
const NOW = new Date("2027-03-01T15:00:00Z");

beforeEach(() => {
  readBirthdayPeople.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadMonth birthdays", () => {
  it("reads birthday people with the caller's client and shows them", async () => {
    readBirthdayPeople.mockResolvedValue([{ id: "p1", fullName: "Monique Barrett", preferredName: "Sis. Monique", month: 3, day: 15 }]);
    const out = await loadMonth("2027-03", NOW);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(readBirthdayPeople).toHaveBeenCalledWith(supabase);
    expect(out.data.birthdays).toEqual([{ key: "birthday-p1-2027", date: "2027-03-15", title: "Happy Birthday, Sis. Monique" }]);
    expect(out.data.items).toEqual([]);
  });

  it("a failing birthday read still loads the month, with no birthdays and a log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    readBirthdayPeople.mockRejectedValue(new Error("boom"));
    const out = await loadMonth("2027-03", NOW);
    expect(out).toMatchObject({ kind: "ok", data: { month: "2027-03", birthdays: [] } });
    expect(log).toHaveBeenCalled();
  });
});
