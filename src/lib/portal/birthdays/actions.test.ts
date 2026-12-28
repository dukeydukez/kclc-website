import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

const rpc = vi.fn();
const getUser = vi.fn();
const revalidatePath = vi.fn();
const profileSelect = vi.fn();
const profileEq = vi.fn();
let profile: { data: unknown; error: unknown } = { data: { full_name: "Monique Smith" }, error: null };

class Redirect extends Error {
  constructor(readonly to: string) {
    super("NEXT_REDIRECT");
  }
}
const redirect = vi.fn((to: string) => {
  throw new Redirect(to);
});

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => {
      const q = {
        select: (cols: string) => {
          profileSelect(table, cols);
          return q;
        },
        eq: (col: string, val: unknown) => {
          profileEq(col, val);
          return q;
        },
        maybeSingle: async () => profile,
      };
      return q;
    },
    schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => revalidatePath(p) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));

const { saveMyDetails } = await import("./actions");

const UID = "11111111-1111-4111-8111-111111111111";
const GENERIC = "Something went wrong. Please try again.";
const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const FIX = "Check the highlighted fields.";

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T15:00:00Z"));
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: UID } }, error: null });
  revalidatePath.mockReset();
  profileSelect.mockReset();
  profileEq.mockReset();
  profile = { data: { full_name: "Monique Smith" }, error: null };
  redirect.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("saveMyDetails", () => {
  it("sends null month, day and year when the person would rather not share", async () => {
    const result = await saveMyDetails(form({ preferredName: "  Sis. Monique ", share: "no", month: "3", day: "4" }));
    expect(rpc).toHaveBeenCalledWith("portal", "set_my_details", {
      p_preferred_name: "Sis. Monique",
      p_month: null,
      p_day: null,
      p_year: null,
    });
    expect(result).toEqual({ ok: true, message: "Saved." });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/account");
  });

  it("sends numbers for a shared birthday, and null for a blank year and name", async () => {
    await saveMyDetails(form({ preferredName: "", share: "yes", month: "2", day: "29", year: "" }));
    expect(rpc).toHaveBeenCalledWith("portal", "set_my_details", {
      p_preferred_name: null,
      p_month: 2,
      p_day: 29,
      p_year: null,
    });
  });

  it("sends the year when one is given", async () => {
    await saveMyDetails(form({ preferredName: "Jo", share: "yes", month: "3", day: "4", year: "1980" }));
    expect(rpc).toHaveBeenCalledWith("portal", "set_my_details", {
      p_preferred_name: "Jo",
      p_month: 3,
      p_day: 4,
      p_year: 1980,
    });
  });

  it("maps 22023 to the field copy and never returns the database text", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "a preferred name can't hold control characters" } });
    const result = await saveMyDetails(form({ preferredName: "Jo", share: "no" }));
    expect(result).toEqual({ ok: false, error: FIX });
    expect(JSON.stringify(result)).not.toContain("control");
  });

  it("maps any other database error to the generic copy", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "only approved staff can set their details" } });
    const result = await saveMyDetails(form({ preferredName: "Jo", share: "no" }));
    expect(result).toEqual({ ok: false, error: GENERIC });
    expect(JSON.stringify(result)).not.toContain("approved");
  });

  it("returns the session-ended copy when nobody is signed in, without calling the database", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const result = await saveMyDetails(form({ preferredName: "Jo", share: "no", next: "/portal/plans" }));
    expect(result).toEqual({ ok: false, error: SIGNED_OUT });
    expect(rpc).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("redirects to a safe next after saving", async () => {
    await expect(saveMyDetails(form({ preferredName: "", share: "no", next: "/portal/plans?x=1" }))).rejects.toBeInstanceOf(Redirect);
    expect(redirect).toHaveBeenCalledWith("/portal/plans?x=1");
  });

  it("sends an off-site next to /portal", async () => {
    await expect(saveMyDetails(form({ preferredName: "", share: "no", next: "https://evil.com" }))).rejects.toBeInstanceOf(Redirect);
    expect(redirect).toHaveBeenCalledWith("/portal");
  });

  it("doesn't redirect when the save fails", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000" } });
    const result = await saveMyDetails(form({ preferredName: "", share: "no", next: "/portal" }));
    expect(result.ok).toBe(false);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("asks for a choice when neither answer is picked, in friendly words", async () => {
    const result = await saveMyDetails(form({ preferredName: "Jo" }));
    expect(result).toEqual({ ok: false, error: FIX, fieldErrors: { share: "Choose whether to share your birthday." } });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("asks for a month and a day in friendly words, never Zod's", async () => {
    const result = await saveMyDetails(form({ preferredName: "", share: "yes" }));
    expect(result).toEqual({
      ok: false,
      error: FIX,
      fieldErrors: { month: "Choose a month.", day: "Choose a day." },
    });
  });

  it("explains the year range when the year isn't a number", async () => {
    const result = await saveMyDetails(form({ preferredName: "", share: "yes", month: "3", day: "4", year: "abc" }));
    expect(result).toEqual({
      ok: false,
      error: FIX,
      fieldErrors: { year: "Enter a year from 1900 to 2026, or leave it blank." },
    });
  });

  it("keeps the schema's own messages for a name and an impossible date", async () => {
    const result = await saveMyDetails(form({ preferredName: "x".repeat(61), share: "yes", month: "2", day: "30" }));
    expect(result).toEqual({
      ok: false,
      error: FIX,
      fieldErrors: { preferredName: "Use 60 characters or fewer.", day: "That isn\u2019t a real date." },
    });
  });

  it("saves null when the pre-filled full name is left untouched, read from the caller's own row", async () => {
    await saveMyDetails(form({ preferredName: "Monique Smith", share: "no", fullName: "Someone Else" }));
    expect(profileSelect).toHaveBeenCalledWith("profiles", "full_name");
    expect(profileEq).toHaveBeenCalledWith("id", UID);
    expect(rpc).toHaveBeenCalledWith("portal", "set_my_details", expect.objectContaining({ p_preferred_name: null }));
  });

  it("saves null when the full name is posted with surrounding spaces", async () => {
    profile = { data: { full_name: " Monique Smith " }, error: null };
    await saveMyDetails(form({ preferredName: "  Monique Smith  ", share: "no" }));
    expect(rpc).toHaveBeenCalledWith("portal", "set_my_details", expect.objectContaining({ p_preferred_name: null }));
  });

  it("guard: saves a different name as given", async () => {
    await saveMyDetails(form({ preferredName: "Mo", share: "no" }));
    expect(rpc).toHaveBeenCalledWith("portal", "set_my_details", expect.objectContaining({ p_preferred_name: "Mo" }));
  });

  it("returns the generic copy when the full name can't be read", async () => {
    profile = { data: null, error: { code: "XX000", message: "secret" } };
    expect(await saveMyDetails(form({ preferredName: "Mo", share: "no" }))).toEqual({ ok: false, error: GENERIC });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("checks the session before validating, so a signed-out poster gets the session-ended copy", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const result = await saveMyDetails(form({ preferredName: "Jo" }));
    expect(result).toEqual({ ok: false, error: SIGNED_OUT });
    expect(rpc).not.toHaveBeenCalled();
  });
});
