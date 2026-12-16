import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Res = { data: unknown; error: { code?: string; message?: string } | null };

const UID = "11111111-1111-4111-8111-111111111111";
const SESSION = "55555555-5555-4555-8555-555555555555";
const FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const FACTOR = "66666666-6666-4666-8666-666666666666";
const SECRET_TEXT = "Invalid TOTP code entered for Altar Call";

let order: string[] = [];
let rpcResults: Record<string, Res> = {};
const rpc = vi.fn();
const adminRpc = vi.fn();
const createAdmin = vi.fn();
const getUser = vi.fn();
const listFactors = vi.fn();
const challengeAndVerify = vi.fn();
const getClaims = vi.fn();
const revalidatePath = vi.fn();

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser, getClaims, mfa: { listFactors, challengeAndVerify } },
    schema: () => ({ rpc: (fn: string, args?: unknown) => rpc(fn, args) }),
  }),
}));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient: () => createAdmin() }));
vi.mock("next/cache", () => ({ revalidatePath }));

const { lockSensitiveFolders, unlockSensitiveFolder } = await import("./unlock");

const verified = { id: FACTOR, factor_type: "totp", status: "verified" };

beforeEach(() => {
  order = [];
  rpcResults = {
    my_access: { data: [{ status: "approved", church_role: "staff", mfa_required_from: null }], error: null },
    can_see_folder: { data: true, error: null },
    folder_is_sensitive: { data: true, error: null },
    begin_sensitive_unlock_attempt: { data: true, error: null },
    record_sensitive_unlock_failure: { data: null, error: null },
    current_unlock_until: { data: "2026-12-16T20:42:00+00:00", error: null },
    lock_my_sensitive_folders: { data: null, error: null },
  };
  rpc.mockReset();
  rpc.mockImplementation(async (fn: string) => {
    order.push(fn);
    return rpcResults[fn] ?? { data: null, error: { message: "unknown rpc" } };
  });
  adminRpc.mockReset();
  adminRpc.mockImplementation(async (fn: string) => {
    order.push(`admin:${fn}`);
    return { data: "77777777-7777-4777-8777-777777777777", error: null };
  });
  createAdmin.mockReset();
  createAdmin.mockImplementation(() => ({ schema: () => ({ rpc: adminRpc }) }));
  getUser.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: UID } }, error: null });
  listFactors.mockReset();
  listFactors.mockResolvedValue({ data: { all: [verified], totp: [verified] }, error: null });
  challengeAndVerify.mockReset();
  challengeAndVerify.mockImplementation(async () => {
    order.push("challengeAndVerify");
    return { data: {}, error: null };
  });
  getClaims.mockReset();
  getClaims.mockResolvedValue({ data: { claims: { sub: UID, session_id: SESSION } }, error: null });
  revalidatePath.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const unlock = (code = "123456", folderId = FOLDER) => unlockSensitiveFolder({ folderId, code });

describe("unlockSensitiveFolder", () => {
  it("1. a bad folder id or code is invalid, before anything is read", async () => {
    expect(await unlock("12345")).toMatchObject({ ok: false, reason: "invalid" });
    expect(await unlock("123456", "nope")).toMatchObject({ ok: false, reason: "invalid" });
    expect(rpc).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });

  it("accepts a code typed with a space", async () => {
    expect(await unlock("123 456")).toMatchObject({ ok: true });
    expect(challengeAndVerify).toHaveBeenCalledWith({ factorId: FACTOR, code: "123456" });
  });

  it("2. signed out gets the signed-out copy", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await unlock()).toEqual({ ok: false, reason: "error", message: "Your session has ended. Sign in again to continue." });
    expect(order).toEqual([]);
  });

  it("3. a folder the caller can't see, or one that isn't sensitive, is not found", async () => {
    rpcResults.can_see_folder = { data: false, error: null };
    expect(await unlock()).toMatchObject({ ok: false, reason: "not_found" });
    rpcResults.can_see_folder = { data: true, error: null };
    rpcResults.folder_is_sensitive = { data: false, error: null };
    expect(await unlock()).toMatchObject({ ok: false, reason: "not_found" });
    expect(order).not.toContain("begin_sensitive_unlock_attempt");
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });

  it("4. a throttled attempt is paused, with the attempt-window copy", async () => {
    rpcResults.begin_sensitive_unlock_attempt = { data: false, error: null };
    expect(await unlock()).toEqual({ ok: false, reason: "paused", message: "Too many tries. Wait 15 minutes, then try again." });
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });

  it("4. a 42501 from the attempt (a leadership or content admin who can see the card) is not found", async () => {
    rpcResults.begin_sensitive_unlock_attempt = { data: null, error: { code: "42501", message: "this person can't open this folder" } };
    expect(await unlock()).toEqual({ ok: false, reason: "not_found", message: "We couldn’t find that folder." });
    expect(listFactors).not.toHaveBeenCalled();
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });

  it("guard: 4. any other attempt error is the generic error", async () => {
    rpcResults.begin_sensitive_unlock_attempt = { data: null, error: { code: "500", message: SECRET_TEXT } };
    const out = await unlock();
    expect(out).toMatchObject({ ok: false, reason: "error" });
    expect(JSON.stringify(out)).not.toContain(SECRET_TEXT);
  });

  it("guard: the attempt is counted before the factors are listed", async () => {
    listFactors.mockImplementation(async () => {
      order.push("listFactors");
      return { data: { all: [verified], totp: [verified] }, error: null };
    });
    await unlock();
    expect(order.indexOf("begin_sensitive_unlock_attempt")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("begin_sensitive_unlock_attempt")).toBeLessThan(order.indexOf("listFactors"));
  });

  it("guard: a listFactors error is the generic error, with no code check", async () => {
    listFactors.mockResolvedValue({ data: null, error: { code: "500", message: SECRET_TEXT } });
    const out = await unlock();
    expect(out).toMatchObject({ ok: false, reason: "error", message: "Something went wrong. Please try again." });
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });

  it("5. no verified TOTP factor is no_factor; an unverified one alone counts as none", async () => {
    const unverified = { id: FACTOR, factor_type: "totp", status: "unverified" };
    listFactors.mockResolvedValue({ data: { all: [unverified], totp: [] }, error: null });
    expect(await unlock()).toEqual({ ok: false, reason: "no_factor", message: "You need two-step sign-in to open this folder." });
    expect(challengeAndVerify).not.toHaveBeenCalled();
  });

  it("6-7. a wrong code records one failure, never touches the admin client, and hides Supabase's text", async () => {
    challengeAndVerify.mockResolvedValue({ data: null, error: { code: "mfa_verification_failed", message: SECRET_TEXT } });
    const out = await unlock();
    expect(out).toEqual({ ok: false, reason: "wrong_code", message: "That code didn’t work. Check your app and try again." });
    expect(rpc.mock.calls.filter((c) => c[0] === "record_sensitive_unlock_failure")).toEqual([
      ["record_sensitive_unlock_failure", { p_folder: FOLDER }],
    ]);
    expect(createAdmin).not.toHaveBeenCalled();
    expect(JSON.stringify(out)).not.toContain(SECRET_TEXT);
  });

  it("8. success verifies first, then grants through the admin client with the session from getClaims", async () => {
    const out = await unlock();
    expect(out).toEqual({ ok: true, until: "2026-12-16T20:42:00+00:00" });
    expect(order.indexOf("challengeAndVerify")).toBeLessThan(order.indexOf("admin:grant_sensitive_unlock"));
    expect(adminRpc).toHaveBeenCalledWith("grant_sensitive_unlock", { p_profile: UID, p_session: SESSION, p_folder: FOLDER });
    expect(createAdmin).toHaveBeenCalledTimes(1);
    expect(adminRpc).toHaveBeenCalledTimes(1);
  });

  it("8. a getClaims sub that isn't the caller is an error, with no grant", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "someone-else", session_id: SESSION } }, error: null });
    expect(await unlock()).toMatchObject({ ok: false, reason: "error" });
    expect(adminRpc).not.toHaveBeenCalled();
  });

  it("guard: 8. claims without a session_id are an error, with no grant", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: UID } }, error: null });
    expect(await unlock()).toMatchObject({ ok: false, reason: "error" });
    expect(adminRpc).not.toHaveBeenCalled();
  });

  it("8. a failed grant is an error and leaks no database text", async () => {
    adminRpc.mockResolvedValue({ data: null, error: { code: "42501", message: SECRET_TEXT } });
    const out = await unlock();
    expect(out).toMatchObject({ ok: false, reason: "error" });
    expect(JSON.stringify(out)).not.toContain(SECRET_TEXT);
  });

  it("falls back to the window length when the end time can't be read", async () => {
    rpcResults.current_unlock_until = { data: null, error: { code: "500" } };
    const before = Date.now();
    const out = await unlock();
    if (!out.ok) throw new Error("expected ok");
    const until = Date.parse(out.until);
    expect(until - before).toBeGreaterThanOrEqual(15 * 60_000 - 1000);
    expect(until - before).toBeLessThanOrEqual(15 * 60_000 + 5000);
  });

  it("guard: no failure path logs Supabase's text or the folder name", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    challengeAndVerify.mockResolvedValue({ data: null, error: { code: "x", message: SECRET_TEXT } });
    rpcResults.record_sensitive_unlock_failure = { data: null, error: { code: "500", message: SECRET_TEXT } };
    await unlock();
    challengeAndVerify.mockResolvedValue({ data: {}, error: null });
    adminRpc.mockResolvedValue({ data: null, error: { code: "42501", message: SECRET_TEXT } });
    await unlock();
    expect(JSON.stringify(spy.mock.calls)).not.toContain("Altar Call");
  });
});

describe("lockSensitiveFolders", () => {
  it("calls lock_my_sensitive_folders and refreshes the library", async () => {
    expect(await lockSensitiveFolders()).toEqual({ ok: true });
    expect(order).toContain("lock_my_sensitive_folders");
    expect(revalidatePath).toHaveBeenCalledWith("/portal/files", "layout");
  });

  it("fails with plain copy", async () => {
    rpcResults.lock_my_sensitive_folders = { data: null, error: { code: "500", message: SECRET_TEXT } };
    const out = await lockSensitiveFolders();
    expect(out).toMatchObject({ ok: false });
    expect(JSON.stringify(out)).not.toContain(SECRET_TEXT);
  });
});

describe("guard: the admin client", () => {
  it("is imported only by unlock.ts within src/lib/portal/files/", () => {
    const dir = join(process.cwd(), "src/lib/portal/files");
    const importers = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .filter((f) => /supabase\/admin/.test(readFileSync(join(dir, f), "utf8")));
    expect(importers).toEqual(["unlock.ts"]);
  });
});
