import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Every table read answers with no rows (or, for profiles when set, an error); the chain ignores its filters.
let profilesFail = false;
function chain(table: string): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  for (const op of ["select", "eq", "neq", "lt", "or", "order", "limit", "not"]) c[op] = () => c;
  c.then = (resolve: (r: unknown) => void) =>
    resolve(table === "profiles" && profilesFail ? { data: null, error: { code: "42703" } } : { data: [], error: null });
  return c;
}

const supabase = { from: (table: string) => chain(table) };

vi.mock("./session", () => ({
  calendarCaller: async () => ({ supabase, uid: "me", leadership: false, admin: false, superAdmin: false }),
  logCalendarFailure: () => {},
}));

const readBirthdayPeople = vi.fn();
vi.mock("../birthdays/people", () => ({ readBirthdayPeople: (...args: unknown[]) => readBirthdayPeople(...args) }));
const realPeople = await vi.importActual<typeof import("../birthdays/people")>("../birthdays/people");

const { loadMonth, loadMonthExport } = await import("./load");
const NOW = new Date("2027-03-01T15:00:00Z");

beforeEach(() => {
  readBirthdayPeople.mockReset();
  profilesFail = false;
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
    expect(out.data.birthdays).toEqual([{ key: "birthday-p1-2027", date: "2027-03-15", title: "Sis. Monique" }]);
    expect(out.data.items).toEqual([]);
  });

  it("guard: a failing birthday read still loads the month, with no birthdays and a log", async () => {
    // The real reader: it catches its own failures and never rejects.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    readBirthdayPeople.mockImplementation(realPeople.readBirthdayPeople);
    profilesFail = true;
    const out = await loadMonth("2027-03", NOW);
    expect(out).toMatchObject({ kind: "ok", data: { month: "2027-03", birthdays: [] } });
    expect(log).toHaveBeenCalledWith("[portal] birthday read failed", "42703");
  });
});

describe("loadMonthExport", () => {
  it("reads the month as the caller and keeps only the month's birthdays", async () => {
    readBirthdayPeople.mockResolvedValue([
      { id: "p1", fullName: "Monique Barrett", preferredName: null, month: 3, day: 15 },
      // In the grid (April 1 to 3), but not the month.
      { id: "p2", fullName: "April Person", preferredName: null, month: 4, day: 2 },
    ]);
    const out = await loadMonthExport("2027-03", {}, NOW);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(readBirthdayPeople).toHaveBeenCalledWith(supabase);
    expect(out.data).toMatchObject({ month: "2027-03", label: "March 2027", events: [], filterLabels: [] });
    expect(out.data.birthdays.map((b) => b.title)).toEqual(["Monique Barrett"]);
  });
});
