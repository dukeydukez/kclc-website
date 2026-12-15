import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("../avatars/sign", () => ({ signAvatarUrl: async () => null }));

type Read = { data: unknown; error: unknown };

const profileSelect = vi.fn();
let showOnline: Read = { data: false, error: null };
const rpc = vi.fn(async (fn: string): Promise<Read> => {
  if (fn === "my_access") {
    return { data: [{ mfa_required_from: null, email_announcements: true, email_digest: false }], error: null };
  }
  if (fn === "profile_contact") return { data: [{ email: "me@kclc.test", phone: "" }], error: null };
  if (fn === "my_show_online") return showOnline;
  return { data: null, error: { code: "unexpected" } };
});

function chain(result: Read, onSelect?: (cols: string) => void) {
  const q = {
    select: (cols: string) => {
      onSelect?.(cols);
      return q;
    },
    eq: () => q,
    order: () => q,
    maybeSingle: async () => result,
    then: (resolve: (r: Read) => unknown) => resolve(result),
  };
  return q;
}

const PROFILE = {
  full_name: "Grace",
  role_title: null,
  church_role: "staff",
  directory_show_email: false,
  directory_show_phone: false,
  avatar_path: null,
};

const client = {
  auth: {
    getUser: async () => ({ data: { user: { id: "u1" } } }),
    mfa: { listFactors: async () => ({ data: { all: [] }, error: null }) },
  },
  from: (table: string) => {
    if (table === "profiles") return chain({ data: PROFILE, error: null }, profileSelect);
    if (table === "calendar_feeds") return chain({ data: null, error: null });
    return chain({ data: [], error: null });
  },
  schema: () => ({ rpc: (fn: string) => rpc(fn) }),
};

vi.mock("../supabase/server", () => ({ createPortalServerClient: async () => client }));

const { loadAccount } = await import("./load");
vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  profileSelect.mockClear();
  rpc.mockClear();
  showOnline = { data: false, error: null };
});

describe("loadAccount show_online", () => {
  it("reads the switch through portal.my_show_online(), never the column", async () => {
    const loaded = await loadAccount();
    expect(loaded.kind).toBe("ok");
    expect(loaded.kind === "ok" && loaded.view.showOnline).toBe(false);
    expect(rpc).toHaveBeenCalledWith("my_show_online");
    expect(profileSelect).toHaveBeenCalledTimes(1);
    expect(profileSelect.mock.calls[0][0]).not.toContain("show_online");
  });

  it("fails closed to the error screen when the read fails", async () => {
    showOnline = { data: null, error: { code: "42501" } };
    expect((await loadAccount()).kind).toBe("error");
  });
});
