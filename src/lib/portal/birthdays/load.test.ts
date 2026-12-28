import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));

type Read = { data: unknown; error: unknown };

let user: { id: string } | null = { id: "u1" };
let profile: Read = { data: { full_name: "Grace Adeyemi" }, error: null };
let details: Read = { data: [], error: null };
const profileSelect = vi.fn();
const rpc = vi.fn(async (_fn: string) => details);

const client = {
  auth: { getUser: async () => ({ data: { user } }) },
  from: () => {
    const q = {
      select: (cols: string) => {
        profileSelect(cols);
        return q;
      },
      eq: () => q,
      maybeSingle: async () => profile,
    };
    return q;
  },
  schema: () => ({ rpc: (fn: string) => rpc(fn) }),
};

vi.mock("../supabase/server", () => ({ createPortalServerClient: async () => client }));

const { loadMyDetails, toMyDetails } = await import("./load");

const ROW = {
  preferred_name: "Grace",
  birthday_month: 3,
  birthday_day: 4,
  birth_year: 1980,
  details_answered_at: "2026-12-16T15:00:00Z",
};

beforeEach(() => {
  user = { id: "u1" };
  profile = { data: { full_name: "Grace Adeyemi" }, error: null };
  details = { data: [ROW], error: null };
  rpc.mockClear();
  profileSelect.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("toMyDetails", () => {
  it("maps details_answered_at to answered", () => {
    expect(toMyDetails(ROW)).toEqual({ preferredName: "Grace", month: 3, day: 4, year: 1980, answered: true });
    expect(toMyDetails({ ...ROW, details_answered_at: null }).answered).toBe(false);
  });
});

describe("loadMyDetails", () => {
  it("reads the caller's own details through portal.my_details(), and the name without the year column", async () => {
    const loaded = await loadMyDetails();
    expect(loaded).toEqual({
      kind: "ok",
      fullName: "Grace Adeyemi",
      details: { preferredName: "Grace", month: 3, day: 4, year: 1980, answered: true },
    });
    expect(rpc).toHaveBeenCalledWith("my_details");
    expect(profileSelect).toHaveBeenCalledWith("full_name");
  });

  it("reports an unanswered person as not answered", async () => {
    details = {
      data: [{ preferred_name: null, birthday_month: null, birthday_day: null, birth_year: null, details_answered_at: null }],
      error: null,
    };
    const loaded = await loadMyDetails();
    expect(loaded.kind === "ok" && loaded.details).toEqual({ preferredName: null, month: null, day: null, year: null, answered: false });
  });

  it("is signed_out with no user", async () => {
    user = null;
    expect(await loadMyDetails()).toEqual({ kind: "signed_out" });
  });

  it("is an error when the read fails or returns no row", async () => {
    details = { data: null, error: { code: "42501" } };
    expect((await loadMyDetails()).kind).toBe("error");
    details = { data: [], error: null };
    expect((await loadMyDetails()).kind).toBe("error");
    details = { data: [ROW], error: null };
    profile = { data: null, error: null };
    expect((await loadMyDetails()).kind).toBe("error");
  });
});
