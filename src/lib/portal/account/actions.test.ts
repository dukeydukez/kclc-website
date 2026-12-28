import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

// A chainable stand-in for the Supabase query builder. Each terminal await
// resolves with the next queued result for "<table>.<first op>".
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
const rpc = vi.fn();
const getUser = vi.fn();

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "insert", "update", "eq", "maybeSingle", "single"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (!key) key = `${table}.${op}`;
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: null, error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => builder(table),
    schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { updateProfile, rotateCalendarFeedToken, setFeedMinistries, setShowOnline, setFeedBirthdays } = await import("./actions");

const UID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "A".repeat(43);
const NEUTRAL = "Something went wrong. Please try again.";
const opsOn = (table: string) => calls.filter((c) => c.table === table).map((c) => c.op);

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org/");
  calls = [];
  results = {};
  rpc.mockReset();
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: UID } }, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("rotateCalendarFeedToken", () => {
  it("creates a feed row without a token field when none exists, and reads the database token back", async () => {
    results["calendar_feeds.select"] = [{ data: null, error: null }];
    results["calendar_feeds.insert"] = [{ data: { token: TOKEN }, error: null }];

    const result = await rotateCalendarFeedToken();

    const insert = calls.find((c) => c.op === "insert");
    expect(insert?.args[0]).toEqual({ profile_id: UID, ministry_ids: null });
    expect(insert?.args[0]).not.toHaveProperty("token");
    expect(calls).toContainEqual({ table: "calendar_feeds", op: "select", args: ["token"] });
    expect(rpc).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, url: `https://kclcministries.org/api/portal/calendar/${TOKEN}.ics` });
  });

  it("rotates through the database function when the caller already has a feed", async () => {
    results["calendar_feeds.select"] = [{ data: { profile_id: UID }, error: null }];
    rpc.mockResolvedValue({ data: TOKEN, error: null });

    const result = await rotateCalendarFeedToken();

    expect(rpc).toHaveBeenCalledWith("portal", "rotate_calendar_feed", undefined);
    expect(opsOn("calendar_feeds")).not.toContain("insert");
    expect(opsOn("calendar_feeds")).not.toContain("update");
    expect(result).toEqual({ ok: true, url: `https://kclcministries.org/api/portal/calendar/${TOKEN}.ics` });
  });

  it("returns a neutral failure, never Supabase's text", async () => {
    results["calendar_feeds.select"] = [{ data: { profile_id: UID }, error: null }];
    rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "no calendar feed to rotate" } });

    const result = await rotateCalendarFeedToken();

    expect(result).toEqual({ ok: false, error: NEUTRAL });
    expect(JSON.stringify(result)).not.toContain("rotate");
  });

  it("refuses when nobody is signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await rotateCalendarFeedToken()).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("rejects a token that doesn't look like one", async () => {
    results["calendar_feeds.select"] = [{ data: { profile_id: UID }, error: null }];
    rpc.mockResolvedValue({ data: "../../etc", error: null });
    expect(await rotateCalendarFeedToken()).toEqual({ ok: false, error: NEUTRAL });
  });
});

describe("setFeedMinistries", () => {
  const MIN = "22222222-2222-4222-8222-222222222222";

  it("updates ministry_ids only, on the caller's own row", async () => {
    results["calendar_feeds.update"] = [{ data: [{ profile_id: UID }], error: null }];
    expect(await setFeedMinistries([MIN, MIN])).toEqual({ ok: true, message: "Calendar filter saved." });
    const update = calls.find((c) => c.op === "update");
    expect(update?.args[0]).toEqual({ ministry_ids: [MIN] });
    expect(calls).toContainEqual({ table: "calendar_feeds", op: "eq", args: ["profile_id", UID] });
  });

  it("stores an empty choice as null (every ministry)", async () => {
    results["calendar_feeds.update"] = [{ data: [{ profile_id: UID }], error: null }];
    await setFeedMinistries([]);
    expect(calls.find((c) => c.op === "update")?.args[0]).toEqual({ ministry_ids: null });
  });

  it("rejects ids that aren't UUIDs without touching the database", async () => {
    expect(await setFeedMinistries(["youth"])).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("asks for a calendar link first when there's no feed row", async () => {
    results["calendar_feeds.update"] = [{ data: [], error: null }];
    expect(await setFeedMinistries([MIN])).toEqual({ ok: false, error: "Create your calendar link first." });
  });
});

describe("updateProfile", () => {
  const fields = { fullName: "Odette Fraser", phone: "416-555-0100", roleTitle: "", directoryShowEmail: "on" };

  it("updates only the listed columns on the caller's own row, with no select", async () => {
    const result = await updateProfile(form({ ...fields, emailDigest: "on", church_role: "admin" }));
    expect(result).toEqual({ ok: true, message: "Your profile is saved." });
    const update = calls.find((c) => c.op === "update");
    expect(update?.args[0]).toEqual({
      full_name: "Odette Fraser",
      phone: "416-555-0100",
      role_title: null,
      directory_show_email: true,
      directory_show_phone: false,
      email_announcements: false,
      email_digest: true,
    });
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", UID] });
    expect(opsOn("profiles")).not.toContain("select");
  });

  it("returns field errors without calling Supabase", async () => {
    const result = await updateProfile(form({ ...fields, fullName: "" }));
    expect(result).toMatchObject({ ok: false, fieldErrors: { fullName: expect.any(String) } });
    expect(calls).toEqual([]);
  });

  it("hides database errors behind neutral copy", async () => {
    results["profiles.update"] = [{ error: { code: "42501", message: "only an admin can change status" } }];
    expect(await updateProfile(form(fields))).toEqual({ ok: false, error: NEUTRAL });
  });
});

describe("setShowOnline", () => {
  it("rejects a non-boolean without touching the database", async () => {
    const result = await setShowOnline("yes" as unknown as boolean);
    expect(result.ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("updates show_online for the signed-in user only", async () => {
    results["profiles.update"] = [{ data: [{ id: UID }], error: null }];
    expect(await setShowOnline(false)).toEqual({ ok: true });
    const update = calls.find((c) => c.table === "profiles" && c.op === "update");
    expect(update?.args[0]).toEqual({ show_online: false });
    expect(calls).toContainEqual({ table: "profiles", op: "eq", args: ["id", UID] });
  });

  it("fails when no row was updated", async () => {
    results["profiles.update"] = [{ data: [], error: null }];
    expect(await setShowOnline(true)).toEqual({ ok: false, error: NEUTRAL });
  });

  it("refuses when nobody is signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect((await setShowOnline(true)).ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("hides database errors behind neutral copy", async () => {
    results["profiles.update"] = [{ error: { code: "42501", message: "secret detail" } }];
    expect(await setShowOnline(true)).toEqual({ ok: false, error: NEUTRAL });
  });
});

describe("setFeedBirthdays", () => {
  it("rejects a non-boolean without touching the database", async () => {
    const result = await setFeedBirthdays("yes" as unknown as boolean);
    expect(result.ok).toBe(false);
    expect(calls).toEqual([]);
  });

  it("updates include_birthdays only, on the caller's own feed row", async () => {
    results["calendar_feeds.update"] = [{ data: [{ profile_id: UID }], error: null }];
    expect(await setFeedBirthdays(true)).toEqual({ ok: true });
    const update = calls.find((c) => c.table === "calendar_feeds" && c.op === "update");
    expect(update?.args[0]).toEqual({ include_birthdays: true });
    expect(calls).toContainEqual({ table: "calendar_feeds", op: "eq", args: ["profile_id", UID] });
  });

  it("asks for a calendar link first when there's no feed row", async () => {
    results["calendar_feeds.update"] = [{ data: [], error: null }];
    expect(await setFeedBirthdays(true)).toEqual({ ok: false, error: "Create your calendar link first." });
  });

  it("refuses when nobody is signed in", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await setFeedBirthdays(true)).toEqual({ ok: false, error: "Your session has ended. Sign in again to continue." });
    expect(calls).toEqual([]);
  });

  it("hides database errors behind neutral copy", async () => {
    results["calendar_feeds.update"] = [{ error: { code: "42501", message: "secret detail" } }];
    expect(await setFeedBirthdays(false)).toEqual({ ok: false, error: NEUTRAL });
  });
});
