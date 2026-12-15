import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const sendPortalEmail = vi.fn(async (_m: unknown) => true);
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));

type Result = { data: unknown; error: { code?: string; message?: string } | null };
// One fake client: the waiting list is a select, each claim is an update. Both
// are recorded; the claim for an id answers from `claims`.
let waiting: Result;
let claims: Record<string, Result>;
const updates: { id: string; patch: Record<string, unknown>; filters: [string, unknown][] }[] = [];
const selectFilters: [string, unknown][] = [];
const fakeDb = {
  from: (_table: string) => ({
    select: (_cols: string) => {
      const q = {
        eq: (c: string, v: unknown) => (selectFilters.push([c, v]), q),
        is: (c: string, v: unknown) => (selectFilters.push([`is:${c}`, v]), q),
        then: (res: (r: Result) => unknown) => res(waiting),
      };
      return q;
    },
    update: (patch: Record<string, unknown>) => {
      const rec = { id: "", patch, filters: [] as [string, unknown][] };
      updates.push(rec);
      const q = {
        eq: (c: string, v: unknown) => (rec.filters.push([c, v]), c === "id" && (rec.id = String(v)), q),
        is: (c: string, v: unknown) => (rec.filters.push([`is:${c}`, v]), q),
        select: (_cols: string) => ({ then: (res: (r: Result) => unknown) => res(claims[rec.id] ?? { data: [], error: null }) }),
      };
      return q;
    },
  }),
};
const createPortalAdminClient = vi.fn(() => fakeDb);
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const route = await import("./route");
const { GET } = route;

const SECRET = "s".repeat(40);
const call = (auth?: string) => GET(new Request("http://localhost/api/portal/word-drafts/remind", auth ? { headers: { authorization: auth } } : {}));
const row = (id: string, title = `Title ${id}`) => ({ id, title, summary: "Sum", flags: [], preacher: "Pastor", service_date: "2026-12-20" });

let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  // Tuesday 9 AM Toronto (EST).
  vi.useFakeTimers({ now: new Date("2026-12-22T14:00:00Z"), toFake: ["Date"] });
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", "reviewer@kclcministries.org");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@send.kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
  vi.clearAllMocks();
  updates.length = 0;
  selectFilters.length = 0;
  waiting = { data: [], error: null };
  claims = {};
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/portal/word-drafts/remind", () => {
  it("401 without a bearer, with a wrong secret, and when CRON_SECRET is unset", async () => {
    for (const auth of [undefined, `Bearer ${"x".repeat(40)}`, SECRET, `Basic ${SECRET}`]) {
      const res = await call(auth);
      expect(res.status, String(auth)).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(401);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("outside reminder time: 200 { skipped: true }, nothing read or sent", async () => {
    vi.setSystemTime(new Date("2026-12-22T15:00:00Z"));
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ skipped: true });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("sends one reminder per waiting draft, claiming each first with a guarded update", async () => {
    waiting = { data: [{ id: "a" }, { id: "b" }], error: null };
    claims = { a: { data: [row("a")], error: null }, b: { data: [row("b")], error: null } };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ sent: 2 });
    expect(selectFilters).toEqual([["status", "draft"], ["is:reminded_at", null]]);
    expect(updates.map((u) => u.id)).toEqual(["a", "b"]);
    for (const u of updates) {
      expect(typeof u.patch.reminded_at).toBe("string");
      expect(Object.keys(u.patch)).toEqual(["reminded_at"]);
      expect(u.filters).toEqual([["id", u.id], ["status", "draft"], ["is:reminded_at", null]]);
    }
    expect(sendPortalEmail).toHaveBeenCalledTimes(2);
    const first = sendPortalEmail.mock.calls[0][0] as { to: string; subject: string; idempotencyKey: string };
    expect(first.to).toBe("reviewer@kclcministries.org");
    expect(first.subject).toBe("Still waiting: Title a");
    expect(first.idempotencyKey).toBe("word-draft-remind-a");
    expect((sendPortalEmail.mock.calls[1][0] as { idempotencyKey: string }).idempotencyKey).toBe("word-draft-remind-b");
  });

  it("lists stored flags of either shape by their text", async () => {
    waiting = { data: [{ id: "a" }], error: null };
    claims = { a: { data: [{ ...row("a"), flags: ["Plain flag", { text: "Quoted flag", quote: "Pastor Dennis" }] }], error: null } };
    await call(`Bearer ${SECRET}`);
    const sent = sendPortalEmail.mock.calls[0][0] as { text: string };
    expect(sent.text).toContain("- Plain flag\n- Quoted flag");
  });

  it("sends nothing for a draft whose claim returns no row (another run got it)", async () => {
    waiting = { data: [{ id: "a" }, { id: "b" }], error: null };
    claims = { a: { data: [], error: null }, b: { data: [row("b")], error: null } };
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ sent: 1 });
    expect(sendPortalEmail).toHaveBeenCalledTimes(1);
    expect((sendPortalEmail.mock.calls[0][0] as { idempotencyKey: string }).idempotencyKey).toBe("word-draft-remind-b");
  });

  it("unset reviewer: logs a notice, claims nothing, 200 { sent: 0, reason: 'no reviewer' }", async () => {
    vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", "");
    waiting = { data: [{ id: "a" }], error: null };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, reason: "no reviewer" });
    expect(updates).toHaveLength(0);
    expect(sendPortalEmail).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("a failed send is logged, reminded_at stays set, and the run goes on", async () => {
    waiting = { data: [{ id: "a" }, { id: "b" }], error: null };
    claims = { a: { data: [row("a")], error: null }, b: { data: [row("b")], error: null } };
    sendPortalEmail.mockResolvedValueOnce(false);
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ sent: 1 });
    expect(updates).toHaveLength(2);
    expect(updates.every((u) => Object.keys(u.patch).join() === "reminded_at")).toBe(true);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("a send that throws is logged and counted as not sent", async () => {
    waiting = { data: [{ id: "a" }], error: null };
    claims = { a: { data: [row("a")], error: null } };
    sendPortalEmail.mockRejectedValueOnce(new Error("boom"));
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ sent: 0 });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("a database error on the list is a 500 that logs only the code", async () => {
    waiting = { data: null, error: { code: "XX000", message: "secret detail about a person" } };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain("secret detail");
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("secret detail");
    expect(JSON.stringify(errorSpy.mock.calls)).toContain("XX000");
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("a claim error on one draft is logged by code, the rest still get their reminder, and the run ends in 500 with the count", async () => {
    waiting = { data: [{ id: "a" }, { id: "b" }], error: null };
    claims = { a: { data: null, error: { code: "XX001", message: "hidden" } }, b: { data: [row("b")], error: null } };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "failed", sent: 1 });
    expect(JSON.stringify(errorSpy.mock.calls)).toContain("XX001");
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("hidden");
    expect(sendPortalEmail).toHaveBeenCalledTimes(1);
    expect((sendPortalEmail.mock.calls[0][0] as { idempotencyKey: string }).idempotencyKey).toBe("word-draft-remind-b");
  });

  it("is dynamic and GET only", () => {
    expect(route.dynamic).toBe("force-dynamic");
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) expect(m in route).toBe(false);
  });
});

describe("vercel.json", () => {
  it("adds the two reminder crons after the existing ones", () => {
    const file = path.resolve(__dirname, "../../../../../../vercel.json");
    const config = JSON.parse(readFileSync(file, "utf8")) as { crons?: { path: string; schedule: string }[] };
    expect(config.crons?.slice(-2)).toEqual([
      { path: "/api/portal/word-drafts/remind", schedule: "0 13 * * 2" },
      { path: "/api/portal/word-drafts/remind", schedule: "0 14 * * 2" },
    ]);
  });
});
