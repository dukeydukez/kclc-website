import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data?: unknown; error: { code?: string } | null; count?: number | null };
let calls: { table: string; op: string; args: unknown[] }[] = [];
let next: Result = { error: null };
let read: Result = { data: null, error: null };
const rpc = vi.fn();
const auditInsert = vi.fn();
const revalidatePath = vi.fn();
const getUser = vi.fn();

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of ["insert", "upsert", "update", "delete", "eq", "select"]) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      return chain;
    };
  }
  chain.maybeSingle = async () => {
    calls.push({ table, op: "maybeSingle", args: [] });
    return read;
  };
  chain.then = (resolve: (r: Result) => void) => resolve(next);
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser },
    from: (table: string) => builder(table),
    schema: () => ({ rpc: (fn: string, args?: unknown) => rpc(fn, args) }),
  }),
}));
// The service role must never write audit rows: the database stamps the actor.
vi.mock("@/lib/portal/supabase/admin", () => ({
  createPortalAdminClient: () => ({ from: (table: string) => ({ insert: (row: unknown) => auditInsert(table, row) }) }),
}));
const auditEvents = () => rpc.mock.calls.filter((c) => c[0] === "log_admin_event").map((c) => c[1]);
vi.mock("next/cache", () => ({ revalidatePath }));

const { addMinistryMember, createFolder, deleteFolder, createKeyDate, setFolderSensitive, setMinistryArchived, removeMinistryMember, updateMinistry } =
  await import("./content-actions");

const ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  calls = [];
  next = { error: null };
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "u" } }, error: null });
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  read = { data: null, error: null };
  auditInsert.mockReset().mockResolvedValue({ error: null });
  revalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("content admin actions", () => {
  it("refuse a non-admin before any table call", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await createKeyDate({ date: "2027-01-31", label: "All-staff meeting (proposed)" })).toMatchObject({ ok: false });
    expect(await deleteFolder(ID)).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("reject a leadership folder tied to a ministry before the gate", async () => {
    expect(await createFolder({ name: "Board", visibility: "leadership", ministryId: ID })).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("explain a folder that still holds files", async () => {
    next = { error: { code: "23503" } };
    expect(await deleteFolder(ID)).toEqual({ ok: false, error: "This folder still has files. Delete or move them first." });
  });

  it("archive a ministry instead of deleting it", async () => {
    next = { error: null, count: 1 };
    expect(await setMinistryArchived(ID, true)).toMatchObject({ ok: true });
    expect(calls.find((c) => c.op === "update")).toMatchObject({ table: "ministries", op: "update", args: [{ archived: true }, { count: "exact" }] });
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });

  it("report a removal that matched nothing", async () => {
    next = { error: null, count: 0 };
    expect(await removeMinistryMember(ID, ID)).toMatchObject({ ok: false });
  });
});

// m6: ministry names are public copy on /events, so renaming or archiving one
// needs aal2, leaves an audit row and refreshes the public page.
describe("ministry rename and archive (public copy)", () => {
  const RENAME = { id: ID, name: "Youth Ministry", slug: "youth", description: "", sortOrder: 0 };

  function aal(value: boolean) {
    rpc.mockImplementation(async (fn: string) => ({ data: fn === "session_aal2" ? value : true, error: null }));
  }

  it("refuse an admin without aal2 before any table call", async () => {
    aal(false);
    const refusal = { ok: false, error: "Turn on two-step sign-in for your account before using this action." };
    expect(await updateMinistry(RENAME)).toEqual(refusal);
    expect(await setMinistryArchived(ID, true)).toEqual(refusal);
    expect(calls).toEqual([]);
    expect(auditInsert).not.toHaveBeenCalled();
  });

  it("archiving writes one ministry.archive row through portal.log_admin_event and refreshes /events", async () => {
    aal(true);
    read = { data: { name: "Youth" }, error: null };
    next = { error: null, count: 1 };
    expect(await setMinistryArchived(ID, true)).toMatchObject({ ok: true });
    expect(auditInsert).not.toHaveBeenCalled();
    expect(auditEvents()).toEqual([
      { p_action: "ministry.archive", p_target_type: "ministry", p_target_id: ID, p_detail: { name: "Youth", archived: true } },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/events");
  });

  it("restoring is audited the same way, with archived false", async () => {
    aal(true);
    read = { data: { name: "Youth" }, error: null };
    next = { error: null, count: 1 };
    await setMinistryArchived(ID, false);
    expect(auditEvents()[0]).toMatchObject({ p_action: "ministry.archive", p_detail: { archived: false } });
  });

  it("a rename writes ministry.rename with the old and new name and refreshes /events", async () => {
    aal(true);
    read = { data: { name: "Youth" }, error: null };
    next = { error: null, count: 1 };
    expect(await updateMinistry(RENAME)).toMatchObject({ ok: true });
    expect(auditEvents()).toEqual([
      { p_action: "ministry.rename", p_target_type: "ministry", p_target_id: ID, p_detail: { old_name: "Youth", name: "Youth Ministry" } },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/events");
  });

  it("an edit that keeps the name writes no rename row", async () => {
    aal(true);
    read = { data: { name: "Youth Ministry" }, error: null };
    next = { error: null, count: 1 };
    expect(await updateMinistry(RENAME)).toMatchObject({ ok: true });
    expect(auditEvents()).toEqual([]);
  });

  it("a failed save writes no audit row and leaves /events alone", async () => {
    aal(true);
    read = { data: { name: "Youth" }, error: null };
    next = { error: { code: "23505" } };
    expect(await updateMinistry(RENAME)).toEqual({ ok: false, error: "A ministry with that short name already exists." });
    expect(auditEvents()).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalledWith("/events");
  });

  it("a failed audit write is logged by code and the save still reports success", async () => {
    aal(true);
    read = { data: { name: "Youth" }, error: null };
    next = { error: null, count: 1 };
    rpc.mockImplementation(async (fn: string) => (fn === "log_admin_event" ? { data: null, error: { code: "42501" } } : { data: true, error: null }));
    expect(await setMinistryArchived(ID, true)).toMatchObject({ ok: true });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("ministry.archive"), "42501");
  });
});

describe("sensitive folders", () => {
  const MEMBERS_LOCKED = "Only a super admin can change who’s on this ministry.";

  it("setFolderSensitive refuses a content admin before the database call", async () => {
    rpc.mockImplementation(async (fn: string) => ({ data: fn === "can_manage_people" ? false : true, error: null }));
    expect(await setFolderSensitive(ID, true)).toEqual({ ok: false, error: "Only a super admin can do that." });
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain("set_folder_sensitive");
  });

  it("setFolderSensitive validates its input with Zod before the gate", async () => {
    expect(await setFolderSensitive("not-a-uuid", true)).toMatchObject({ ok: false });
    expect(await setFolderSensitive(ID, "yes" as unknown as boolean)).toMatchObject({ ok: false });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("setFolderSensitive calls set_folder_sensitive for a super admin and refreshes admin and files", async () => {
    expect(await setFolderSensitive(ID, true)).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenCalledWith("set_folder_sensitive", { p_folder: ID, p_on: true });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/admin", "layout");
    expect(revalidatePath).toHaveBeenCalledWith("/portal/files", "layout");
  });

  it("maps 23514 to the attachments copy", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "set_folder_sensitive" ? { data: null, error: { code: "23514", message: "raw" } } : { data: true, error: null },
    );
    expect(await setFolderSensitive(ID, true)).toEqual({
      ok: false,
      error: "This folder holds attachments from Updates or a plan’s Word file. Move or remove them first.",
    });
  });

  const NEEDS_AAL2 = "Turn on two-step sign-in for your account before using this action.";

  it("M1: setFolderSensitive needs the super admin's own session at aal2, before the database call", async () => {
    rpc.mockImplementation(async (fn: string) => ({ data: fn !== "session_aal2", error: null }));
    expect(await setFolderSensitive(ID, false)).toEqual({ ok: false, error: NEEDS_AAL2 });
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain("set_folder_sensitive");
  });

  it("M1: changing a sensitive ministry's members needs aal2, before any table call", async () => {
    rpc.mockImplementation(async (fn: string) => ({ data: fn !== "session_aal2", error: null }));
    expect(await addMinistryMember({ ministryId: ID, profileId: ID, role: "team" })).toEqual({ ok: false, error: NEEDS_AAL2 });
    expect(await removeMinistryMember(ID, ID)).toEqual({ ok: false, error: NEEDS_AAL2 });
    expect(rpc).toHaveBeenCalledWith("ministry_has_sensitive_folder", { p_ministry: ID });
    expect(calls).toEqual([]);
  });

  it("M1: a ministry with no sensitive folder keeps working at aal1", async () => {
    rpc.mockImplementation(async (fn: string) => ({
      data: fn !== "session_aal2" && fn !== "ministry_has_sensitive_folder",
      error: null,
    }));
    next = { error: null, count: 1 };
    expect(await addMinistryMember({ ministryId: ID, profileId: ID, role: "team" })).toMatchObject({ ok: true });
    expect(await removeMinistryMember(ID, ID)).toMatchObject({ ok: true });
  });

  it("M1: a failed sensitive-ministry check fails closed", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "ministry_has_sensitive_folder" ? { data: null, error: { code: "500" } } : { data: true, error: null },
    );
    expect(await addMinistryMember({ ministryId: ID, profileId: ID, role: "team" })).toEqual({
      ok: false,
      error: "Something went wrong. Please try again.",
    });
    expect(calls).toEqual([]);
  });

  it("maps a 42501 from the membership guard to the members-locked copy", async () => {
    next = { error: { code: "42501" } };
    expect(await addMinistryMember({ ministryId: ID, profileId: ID, role: "team" })).toEqual({ ok: false, error: MEMBERS_LOCKED });
    expect(await removeMinistryMember(ID, ID)).toEqual({ ok: false, error: MEMBERS_LOCKED });
  });
});
