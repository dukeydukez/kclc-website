import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

type Res = { data?: unknown; error: { code?: string; message?: string } | null };

// A fake user-session client. RPC results are queued per function name;
// storage calls are recorded per bucket. Nothing touches the network.
let rpcResults: Record<string, Res[]> = {};
const rpc = vi.fn(async (_schema: string, fn: string, _args?: unknown): Promise<Res> => rpcResults[fn]?.shift() ?? { data: null, error: null });
const getUser = vi.fn();
const createSignedUploadUrl = vi.fn(async (_path: string) => ({ data: { token: "tok" }, error: null as { message: string } | null }));
const removeResult = vi.fn((): { data: unknown[] | null; error: { message: string } | null } => ({ data: [{}], error: null }));
const remove = vi.fn(async (_paths: string[]) => removeResult());
const buckets: string[] = [];
const client = {
  auth: { getUser },
  schema: (name: string) => ({ rpc: (fn: string, args?: unknown) => rpc(name, fn, args) }),
  storage: {
    from: (bucket: string) => {
      buckets.push(bucket);
      return { createSignedUploadUrl, remove };
    },
  },
};
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: async () => client }));
const createPortalAdminClient = vi.fn();
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const actions = await import("./actions");
const { AVATAR_COPY } = await import("./copy");
const { beginOwnAvatarUpload, saveOwnAvatar, removeOwnAvatar, beginAdminAvatarUpload, saveAdminAvatar, removeAdminAvatar } = actions;

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const pic = (owner: string, n: number, ext = "webp") => `${owner}/0000000${n}-aaaa-4aaa-8aaa-aaaaaaaaaaaa.${ext}`;
const called = (fn: string) => rpc.mock.calls.filter((c) => c[1] === fn);
const approved = () => ({ data: [{ status: "approved", church_role: "staff" }], error: null });

beforeEach(() => {
  vi.clearAllMocks();
  rpcResults = {};
  buckets.length = 0;
  getUser.mockResolvedValue({ data: { user: { id: ME } } });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("beginOwnAvatarUpload", () => {
  it("counts against the hourly cap first, then signs a new path in the caller's own folder", async () => {
    rpcResults = { my_access: [approved()], record_upload: [{ data: true, error: null }] };
    const out = await beginOwnAvatarUpload("webp");
    expect(out).toMatchObject({ ok: true, token: "tok" });
    const path = (out as { path: string }).path;
    expect(path).toMatch(new RegExp(`^${ME}/[0-9a-f-]{36}\\.webp$`));
    expect(rpc.mock.calls.map((c) => c[1])).toEqual(["my_access", "record_upload"]);
    expect(createSignedUploadUrl).toHaveBeenCalledWith(path);
    expect(buckets).toEqual(["portal-avatars"]);
  });

  it("refuses an extension other than webp or jpg, and signs nothing", async () => {
    const out = await beginOwnAvatarUpload("png" as never);
    expect(out.ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("refuses someone who isn't approved", async () => {
    rpcResults = { my_access: [{ data: [{ status: "pending", church_role: "staff" }], error: null }] };
    const out = await beginOwnAvatarUpload("jpg");
    expect(out.ok).toBe(false);
    expect(called("record_upload")).toHaveLength(0);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("stops at the hourly cap", async () => {
    rpcResults = { my_access: [approved()], record_upload: [{ data: false, error: null }] };
    const out = await beginOwnAvatarUpload("webp");
    expect(out).toEqual({ ok: false, error: expect.stringContaining("uploaded a lot") });
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });
});

describe("saveOwnAvatar", () => {
  it("sets the path, then removes the picture it replaced as the caller", async () => {
    rpcResults = { my_access: [approved()], set_own_avatar: [{ data: pic(ME, 1), error: null }] };
    expect(await saveOwnAvatar(pic(ME, 2))).toEqual({ ok: true });
    expect(called("set_own_avatar")[0]?.[2]).toEqual({ p_path: pic(ME, 2) });
    expect(remove).toHaveBeenCalledWith([pic(ME, 1)]);
    expect(buckets).toEqual(["portal-avatars"]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("removes nothing when there was no picture, or the same one was saved twice", async () => {
    rpcResults = {
      my_access: [approved(), approved()],
      set_own_avatar: [{ data: null, error: null }, { data: pic(ME, 2), error: null }],
    };
    expect(await saveOwnAvatar(pic(ME, 2))).toEqual({ ok: true });
    expect(await saveOwnAvatar(pic(ME, 2))).toEqual({ ok: true });
    expect(remove).not.toHaveBeenCalled();
  });

  it("maps 22023 to the generic couldn't-save copy and removes the uploaded object", async () => {
    rpcResults = { my_access: [approved()], set_own_avatar: [{ data: null, error: { code: "22023", message: "the picture was not uploaded" } }] };
    const out = await saveOwnAvatar(pic(ME, 2));
    expect(out).toEqual({ ok: false, error: AVATAR_COPY.notSaved });
    expect(remove).toHaveBeenCalledWith([pic(ME, 2)]);
  });

  it("maps 42501 to the not-allowed copy and still cleans up", async () => {
    rpcResults = { my_access: [approved()], set_own_avatar: [{ data: null, error: { code: "42501" } }] };
    const out = await saveOwnAvatar(pic(ME, 2));
    expect(out).toEqual({ ok: false, error: AVATAR_COPY.notAllowed });
    expect(remove).toHaveBeenCalledWith([pic(ME, 2)]);
  });

  it("names both causes of a 42501 (access or the two-step code) in Canadian English", () => {
    expect(AVATAR_COPY.notAllowed).toBe(
      "You don’t have access to change this picture. If you’re signed in, confirm your two-step code and try again.",
    );
  });

  it("still removes the uploaded object when the setter call throws", async () => {
    rpcResults = { my_access: [approved()] };
    rpc.mockImplementationOnce(async () => approved()).mockImplementationOnce(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await saveOwnAvatar(pic(ME, 2))).toEqual({ ok: false, error: AVATAR_COPY.notSaved });
    expect(remove).toHaveBeenCalledWith([pic(ME, 2)]);
  });

  it("succeeds and logs when removing the old picture fails; the sweep catches it", async () => {
    rpcResults = { my_access: [approved()], set_own_avatar: [{ data: pic(ME, 1), error: null }] };
    removeResult.mockReturnValueOnce({ data: null, error: { message: "boom" } });
    expect(await saveOwnAvatar(pic(ME, 2))).toEqual({ ok: true });
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("[portal] avatars: replaced picture kept"));
  });

  it("refuses a path outside the caller's folder without calling the database", async () => {
    rpcResults = { my_access: [approved()] };
    const out = await saveOwnAvatar(pic(OTHER, 2));
    expect(out).toEqual({ ok: false, error: AVATAR_COPY.notSaved });
    expect(called("set_own_avatar")).toHaveLength(0);
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("removeOwnAvatar", () => {
  it("clears the path, then removes the old object", async () => {
    rpcResults = { my_access: [approved()], set_own_avatar: [{ data: pic(ME, 1), error: null }] };
    expect(await removeOwnAvatar()).toEqual({ ok: true });
    expect(called("set_own_avatar")[0]?.[2]).toEqual({ p_path: null });
    expect(remove).toHaveBeenCalledWith([pic(ME, 1)]);
  });

  it("reports a failed clear and removes nothing", async () => {
    rpcResults = { my_access: [approved()], set_own_avatar: [{ data: null, error: { code: "XX000" } }] };
    expect(await removeOwnAvatar()).toEqual({ ok: false, error: AVATAR_COPY.notRemoved });
    expect(remove).not.toHaveBeenCalled();
  });
});

describe("admin avatar actions", () => {
  const admin = (aal2: boolean) => ({ can_administer: [{ data: true, error: null }], session_aal2: [{ data: aal2, error: null }] });

  it("beginAdminAvatarUpload refuses without aal2 and signs nothing", async () => {
    rpcResults = admin(false);
    const out = await beginAdminAvatarUpload(OTHER, "webp");
    expect(out).toEqual({ ok: false, error: expect.stringContaining("two-step sign-in") });
    expect(called("record_upload")).toHaveLength(0);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("beginAdminAvatarUpload refuses someone who isn't an admin", async () => {
    rpcResults = { can_administer: [{ data: false, error: null }] };
    expect((await beginAdminAvatarUpload(OTHER, "webp")).ok).toBe(false);
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("beginAdminAvatarUpload signs a path in the person's folder after counting", async () => {
    rpcResults = { ...admin(true), record_upload: [{ data: true, error: null }] };
    const out = await beginAdminAvatarUpload(OTHER, "jpg");
    expect((out as { path: string }).path).toMatch(new RegExp(`^${OTHER}/[0-9a-f-]{36}\\.jpg$`));
    expect(buckets).toEqual(["portal-avatars"]);
  });

  it("beginAdminAvatarUpload refuses a bad profile id", async () => {
    expect((await beginAdminAvatarUpload("nope", "webp")).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("saveAdminAvatar sets through admin_set_avatar, removes the old one, and adds no app-side audit", async () => {
    rpcResults = { ...admin(true), admin_set_avatar: [{ data: pic(OTHER, 1), error: null }] };
    expect(await saveAdminAvatar(OTHER, pic(OTHER, 2))).toEqual({ ok: true });
    expect(called("admin_set_avatar")[0]?.[2]).toEqual({ p_profile: OTHER, p_path: pic(OTHER, 2) });
    expect(remove).toHaveBeenCalledWith([pic(OTHER, 1)]);
    expect(called("log_admin_event")).toHaveLength(0);
    expect(called("log_admin_action")).toHaveLength(0);
  });

  it("saveAdminAvatar maps 42501 to the not-allowed copy and removes the upload", async () => {
    rpcResults = { ...admin(true), admin_set_avatar: [{ data: null, error: { code: "42501" } }] };
    expect(await saveAdminAvatar(OTHER, pic(OTHER, 2))).toEqual({ ok: false, error: AVATAR_COPY.notAllowed });
    expect(remove).toHaveBeenCalledWith([pic(OTHER, 2)]);
  });

  it("saveAdminAvatar still removes the upload when the setter call throws", async () => {
    rpcResults = admin(true);
    const real = rpc.getMockImplementation();
    rpc.mockImplementation(async (schema: string, fn: string, args?: unknown) => {
      if (fn === "admin_set_avatar") throw new TypeError("fetch failed");
      return real!(schema, fn, args);
    });
    try {
      expect(await saveAdminAvatar(OTHER, pic(OTHER, 2))).toEqual({ ok: false, error: AVATAR_COPY.notSaved });
      expect(remove).toHaveBeenCalledWith([pic(OTHER, 2)]);
    } finally {
      rpc.mockImplementation(real!);
    }
  });

  it("saveAdminAvatar refuses a path in someone else's folder", async () => {
    expect((await saveAdminAvatar(OTHER, pic(ME, 2))).ok).toBe(false);
    expect(called("admin_set_avatar")).toHaveLength(0);
  });

  it("removeAdminAvatar clears the path and removes the old object", async () => {
    rpcResults = { ...admin(true), admin_set_avatar: [{ data: pic(OTHER, 1), error: null }] };
    expect(await removeAdminAvatar(OTHER)).toEqual({ ok: true });
    expect(called("admin_set_avatar")[0]?.[2]).toEqual({ p_profile: OTHER, p_path: null });
    expect(remove).toHaveBeenCalledWith([pic(OTHER, 1)]);
  });

  it("removeAdminAvatar refuses without aal2", async () => {
    rpcResults = admin(false);
    expect((await removeAdminAvatar(OTHER)).ok).toBe(false);
    expect(called("admin_set_avatar")).toHaveLength(0);
  });
});
