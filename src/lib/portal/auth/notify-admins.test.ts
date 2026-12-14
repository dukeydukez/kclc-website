import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendPortalEmail = vi.fn();
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));

type Call = { table: string; columns: string; filters: [string, string][] };
const calls: Call[] = [];
let results: Record<string, { data: unknown; error: unknown }> = {};

function builder(table: string) {
  const call: Call = { table, columns: "", filters: [] };
  calls.push(call);
  const chain = {
    select(columns: string) {
      call.columns = columns;
      return chain;
    },
    eq(column: string, value: string) {
      call.filters.push([column, value]);
      return chain;
    },
    maybeSingle: async () => results[`${table}:single`],
    then: (resolve: (v: unknown) => unknown) => resolve(results[`${table}:list`]),
  };
  return chain;
}
vi.mock("@/lib/portal/supabase/admin", () => ({
  createPortalAdminClient: () => ({ from: builder }),
}));

const { notifyAdminsOfSignup } = await import("./notify-admins");

describe("notifyAdminsOfSignup", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
    vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
    calls.length = 0;
    sendPortalEmail.mockReset().mockResolvedValue(true);
    results = {
      "profiles:single": {
        data: { full_name: "Odette", email: "m@example.com", phone: null, role_title: null, requested_ministries: ["Youth"] },
        error: null,
      },
      "profiles:list": { data: [{ email: "a1@example.com", full_name: "A" }, { email: "a2@example.com", full_name: "B" }], error: null },
    };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reads approved super admins (only they can approve) with an explicit column list and emails them", async () => {
    await expect(notifyAdminsOfSignup("u1")).resolves.toBe(true);
    const adminQuery = calls.find((c) => c.filters.some(([col]) => col === "church_role"));
    expect(adminQuery?.columns).toBe("email, full_name");
    expect(adminQuery?.filters).toEqual(expect.arrayContaining([["church_role", "super_admin"], ["status", "approved"]]));
    for (const c of calls) expect(c.columns).not.toContain("*");
    expect(sendPortalEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: ["a1@example.com", "a2@example.com"], replyTo: "m@example.com" }),
    );
  });

  it("skips quietly without the secret key", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    await expect(notifyAdminsOfSignup("u1")).resolves.toBe(false);
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("returns false, not throws, when the lookup fails", async () => {
    results["profiles:list"] = { data: null, error: { code: "500" } };
    await expect(notifyAdminsOfSignup("u1")).resolves.toBe(false);
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });
});
