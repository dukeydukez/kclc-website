import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("../avatars/sign", () => ({ signAvatarUrl: async () => null }));

type Read = { data: unknown; error: unknown };

const profileSelect = vi.fn();
let showOnline: Read = { data: false, error: null };
let feedRow: Read = { data: null, error: null };
const feedSelect = vi.fn();
const DETAILS_ROW = {
  preferred_name: "Gee",
  birthday_month: 3,
  birthday_day: 4,
  birth_year: 1980,
  details_answered_at: "2026-12-16T15:00:00Z",
};
let details: Read = { data: [DETAILS_ROW], error: null };
const rpc = vi.fn(async (fn: string): Promise<Read> => {
  if (fn === "my_access") {
    return { data: [{ mfa_required_from: null, email_announcements: true, email_digest: false }], error: null };
  }
  if (fn === "profile_contact") return { data: [{ email: "me@kclc.test", phone: "" }], error: null };
  if (fn === "my_show_online") return showOnline;
  if (fn === "my_details") return details;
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
    if (table === "calendar_feeds") return chain(feedRow, feedSelect);
    return chain({ data: [], error: null });
  },
  schema: () => ({ rpc: (fn: string) => rpc(fn) }),
};

vi.mock("../supabase/server", () => ({ createPortalServerClient: async () => client }));
let pushLoad: unknown = { kind: "ok", enabled: false };
const loadPushSettings = vi.fn(async () => pushLoad);
vi.mock("../push/load", () => ({ loadPushSettings }));

const { loadAccount } = await import("./load");
vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  profileSelect.mockClear();
  rpc.mockClear();
  showOnline = { data: false, error: null };
  feedRow = { data: null, error: null };
  feedSelect.mockClear();
  details = { data: [DETAILS_ROW], error: null };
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

describe("loadAccount details and feed birthdays", () => {
  it("reads the caller's own details through portal.my_details()", async () => {
    const loaded = await loadAccount();
    expect(rpc).toHaveBeenCalledWith("my_details");
    expect(loaded.kind === "ok" && loaded.view.details).toEqual({
      preferredName: "Gee",
      month: 3,
      day: 4,
      year: 1980,
      answered: true,
    });
  });

  it("fails closed to the error screen when the details read fails", async () => {
    details = { data: null, error: { code: "42501" } };
    expect((await loadAccount()).kind).toBe("error");
  });

  it("has includeBirthdays off when there's no feed", async () => {
    const loaded = await loadAccount();
    expect(loaded.kind === "ok" && loaded.view.feed).toEqual({ exists: false, ministryIds: [], includeBirthdays: false });
  });

  it("reads include_birthdays from the caller's feed row", async () => {
    feedRow = { data: { ministry_ids: null, include_birthdays: true }, error: null };
    const loaded = await loadAccount();
    expect(feedSelect.mock.calls[0][0]).toContain("include_birthdays");
    expect(loaded.kind === "ok" && loaded.view.feed).toEqual({ exists: true, ministryIds: [], includeBirthdays: true });
  });

  it("nests the Alerts settings from loadPushSettings, its one query site", async () => {
    const settings = { kind: "ok", enabled: true, prefs: {}, devices: [], isSuperAdmin: false, vapidKey: "k" };
    pushLoad = settings;
    const loaded = await loadAccount();
    expect(loadPushSettings).toHaveBeenCalled();
    expect(loaded.kind === "ok" && loaded.view.alerts).toEqual(settings);
  });

  it("keeps the account when the Alerts settings fail, with alerts null", async () => {
    pushLoad = { kind: "error" };
    const loaded = await loadAccount();
    expect(loaded.kind).toBe("ok");
    expect(loaded.kind === "ok" && loaded.view.alerts).toBeNull();
    pushLoad = { kind: "ok", enabled: false };
  });
});
