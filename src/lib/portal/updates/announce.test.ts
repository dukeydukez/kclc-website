import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Not viewing: the service-role guard allows. (view-as/service-role.test.ts covers the refusals.)
vi.mock("@/lib/portal/view-as/viewer", () => ({ serviceRoleRefusal: async () => null }));

const batchSend = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    batch = { send: batchSend };
  },
}));

type Query = { table: string; columns: string; filters: [string, string, unknown][] };
const queries: Query[] = [];
let profiles: { data: unknown; error: unknown } = { data: [], error: null };

function from(table: string) {
  const q: Query = { table, columns: "", filters: [] };
  queries.push(q);
  const chain = {
    select(columns: string) {
      q.columns = columns;
      return chain;
    },
    eq(col: string, v: unknown) {
      q.filters.push(["eq", col, v]);
      return chain;
    },
    neq(col: string, v: unknown) {
      q.filters.push(["neq", col, v]);
      return chain;
    },
    limit() {
      return chain;
    },
    then: (resolve: (v: unknown) => unknown) => resolve(profiles),
  };
  return chain;
}
const createPortalAdminClient = vi.fn(() => ({ from }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const { announceChurchWide } = await import("./announce");

const post = { id: "11111111-1111-4111-8111-111111111111", title: "Watch Night", body: "**Join us** at 10 PM.", authorName: "Pastor Reid" };
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ email: `p${i}@example.com` }));

describe("announceChurchWide", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org/");
    vi.stubEnv("PORTAL_RESEND_API_KEY", "re_test");
    vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
    queries.length = 0;
    createPortalAdminClient.mockClear();
    batchSend.mockReset().mockResolvedValue({ data: { data: [] }, error: null, headers: null });
    profiles = { data: people(120), error: null };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reads approved, opted-in, confirmed people with an explicit column list", async () => {
    await announceChurchWide(post);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({ table: "profiles", columns: "email" });
    expect(queries[0].filters).toEqual(
      expect.arrayContaining([
        ["eq", "status", "approved"],
        ["eq", "email_announcements", true],
        ["eq", "email_confirmed", true],
      ]),
    );
  });

  it("emails 120 people in batches of 50, 50 and 20, one address per email", async () => {
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "sent", sent: 120, failed: 0 });
    expect(batchSend.mock.calls.map(([items]) => items.length)).toEqual([50, 50, 20]);
    const all = batchSend.mock.calls.flatMap(([items]) => items);
    expect(new Set(all.map((m: { to: string[] }) => m.to[0])).size).toBe(120);
    for (const m of all) {
      expect(m.to).toHaveLength(1);
      expect(m).not.toHaveProperty("cc");
      expect(m).not.toHaveProperty("bcc");
    }
  });

  it("links to the post and to the account page for unsubscribing, from the site URL", async () => {
    await announceChurchWide(post);
    const [first] = batchSend.mock.calls[0][0];
    const postUrl = `https://kclcministries.org/portal/updates#post-${post.id}`;
    expect(first.subject).toBe("Watch Night");
    expect(first.html).toContain(`href="${postUrl}"`);
    expect(first.html).toContain('href="https://kclcministries.org/portal/account"');
    expect(first.html).toContain("<strong>Join us</strong>");
    expect(first.text).toContain(postUrl);
    expect(first.text).toContain("https://kclcministries.org/portal/account");
  });

  it("skips duplicate and blank addresses", async () => {
    profiles = { data: [{ email: "a@example.com" }, { email: "A@example.com " }, { email: "" }, { email: "b@example.com" }], error: null };
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "sent", sent: 2, failed: 0 });
  });

  it("reports nobody to email without calling Resend", async () => {
    profiles = { data: [], error: null };
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "none" });
    expect(batchSend).not.toHaveBeenCalled();
  });

  it("fails safely and logs when the recipient read fails", async () => {
    profiles = { data: null, error: { code: "500" } };
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "failed" });
    expect(batchSend).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("fails safely without the service key and never builds the admin client", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "failed" });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("fails safely without a Resend key (local dev)", async () => {
    vi.stubEnv("PORTAL_RESEND_API_KEY", "");
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "failed" });
    expect(batchSend).not.toHaveBeenCalled();
  });

  it("returns a partial result when one batch fails", async () => {
    batchSend.mockResolvedValueOnce({ data: null, error: { name: "application_error", message: "x" }, headers: null });
    await expect(announceChurchWide(post)).resolves.toEqual({ kind: "sent", sent: 70, failed: 50 });
  });
});
