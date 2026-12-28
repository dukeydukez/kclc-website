import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Res = { data: unknown; error: { code?: string } | null };
const selects: { table: string; cols: string }[] = [];
let results: Record<string, Res> = {};
let user: { id: string } | null = { id: "u1" };

function table(name: string) {
  const res = () => results[name] ?? { data: null, error: null };
  const q = {
    select: (cols: string) => {
      selects.push({ table: name, cols });
      return q;
    },
    eq: () => q,
    order: () => q,
    maybeSingle: async () => res(),
    then: (resolve: (r: Res) => unknown) => resolve(res()),
  };
  return q;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (name: string) => table(name),
  }),
}));

const { loadPushSettings, pushClientConfig } = await import("./load");

const DEVICE = { id: "d1", device_label: "iPhone", created_at: "2026-12-01T10:00:00Z", last_seen_at: "2026-12-16T10:00:00Z" };

beforeEach(() => {
  vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "BPublicKey");
  selects.length = 0;
  user = { id: "u1" };
  results = {
    push_subscriptions: { data: [DEVICE], error: null },
    push_prefs: { data: { updates: false, forum_replies: true, event_decisions: true, plan_reviews: true, admin_signups: true, birthdays: true }, error: null },
    profiles: { data: { church_role: "super_admin" }, error: null },
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("loadPushSettings", () => {
  it("selects only the four device columns, never the endpoint or keys", async () => {
    await loadPushSettings();
    const device = selects.filter((s) => s.table === "push_subscriptions");
    expect(device).toEqual([{ table: "push_subscriptions", cols: "id, device_label, created_at, last_seen_at" }]);
    expect(selects.map((s) => s.cols).join(" ")).not.toMatch(/endpoint|p256dh|auth/);
  });

  it("returns devices, prefs, the super-admin flag and the key", async () => {
    expect(await loadPushSettings()).toEqual({
      kind: "ok",
      enabled: true,
      prefs: { updates: false, forum_replies: true, event_decisions: true, plan_reviews: true, admin_signups: true, birthdays: true },
      devices: [{ id: "d1", label: "iPhone", createdAt: DEVICE.created_at, lastSeenAt: DEVICE.last_seen_at }],
      isSuperAdmin: true,
      vapidKey: "BPublicKey",
    });
  });

  it("uses the column defaults when there is no prefs row yet", async () => {
    results.push_prefs = { data: null, error: null };
    results.profiles = { data: { church_role: "staff" }, error: null };
    const out = await loadPushSettings();
    expect(out.kind === "ok" && out.prefs).toEqual({
      updates: true, forum_replies: true, event_decisions: true, plan_reviews: true, admin_signups: true, birthdays: false,
    });
    expect(out.kind === "ok" && out.isSuperAdmin).toBe(false);
  });

  it("reads nothing with the feature off", async () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    const out = await loadPushSettings();
    expect(out.kind === "ok" && out.enabled).toBe(false);
    expect(selects).toEqual([]);
  });

  it("is signed_out without a user and error on a failed read", async () => {
    user = null;
    expect(await loadPushSettings()).toEqual({ kind: "signed_out" });
    user = { id: "u1" };
    results.push_subscriptions = { data: null, error: { code: "XX000" } };
    expect(await loadPushSettings()).toEqual({ kind: "error" });
  });
});

describe("pushClientConfig", () => {
  it("passes the flag and the public key together", () => {
    expect(pushClientConfig()).toEqual({ enabled: true, vapidKey: "BPublicKey" });
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    expect(pushClientConfig()).toEqual({ enabled: false, vapidKey: null });
  });
});
