import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A fake service-role client: every RPC is recorded, nothing touches the network.
type RpcResult = { data: unknown; error: { code: string } | null };
let due: RpcResult;
let claims: RpcResult[];
const rpc = vi.fn(async (name: string, _args?: unknown): Promise<RpcResult> => {
  if (name === "security_alerts_due") return due;
  if (name === "claim_security_alerts") return claims.shift() ?? { data: [], error: null };
  return { data: null, error: null };
});
const createPortalAdminClient = vi.fn(() => ({ schema: () => ({ rpc }) }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

// The email sender is faked at the Resend boundary; the drain and route are real.
const sendPortalEmail = vi.fn(async (_message: Record<string, unknown>) => true);
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));

const route = await import("./route");
const { GET } = route;

const SECRET = "s".repeat(40);
const URL_ = "http://localhost/api/portal/security-alerts/drain";
const call = (auth?: string) => GET(new Request(URL_, auth ? { headers: { authorization: auth } } : {}));
const finishes = () => rpc.mock.calls.filter((c) => c[0] === "finish_security_alert").map((c) => c[1]);
const sent = () => sendPortalEmail.mock.calls.map((c) => c[0]);

const ROW = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const ROW2 = "2b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
const hashOf = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 32);
const row = (over: Record<string, unknown> = {}) => ({
  id: ROW,
  event: "factor_added",
  factor_type: "totp",
  occurred_at: "2026-12-16T20:42:00Z",
  person_email: "tia@kclc.test",
  person_name: "Tia Team",
  admin_emails: ["a@kclc.test", "b@kclc.test"],
  person_opens_sensitive: true,
  ...over,
});

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  due = { data: true, error: null };
  claims = [];
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("route config", () => {
  it("exports only Next route fields and handlers, on Node, never cached, 30 seconds", () => {
    expect(Object.keys(route).sort()).toEqual(["DELETE", "GET", "PATCH", "POST", "PUT", "dynamic", "maxDuration", "runtime"]);
    expect(route.runtime).toBe("nodejs");
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBe(30);
  });

  it("refuses other methods with 405", async () => {
    const res = await route.POST();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("GET");
  });
});

describe("GET /api/portal/security-alerts/drain", () => {
  it("401 without the cron bearer, and touches nothing", async () => {
    for (const auth of [undefined, "Bearer wrong", `Basic ${SECRET}`]) {
      const res = await call(auth);
      expect(res.status).toBe(401);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("401 when CRON_SECRET is unset", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(401);
  });

  it("stops after the cheap check when nothing is due", async () => {
    due = { data: false, error: null };
    const res = await call(`Bearer ${SECRET}`);
    expect(await res.json()).toEqual({ due: false });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["security_alerts_due"]);
  });

  it("500 when the due check fails, with no detail", async () => {
    due = { data: null, error: { code: "PGRST000" } };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: "failed" });
  });

  it("emails the person and each super admin separately, keyed by alert, audience and recipient, then finishes as sent", async () => {
    claims = [{ data: [row()], error: null }];
    const res = await call(`Bearer ${SECRET}`);
    expect(await res.json()).toEqual({ claimed: 1, sent: 1, failed: 0 });
    expect(sent()).toHaveLength(3);
    expect(sent()[0]).toMatchObject({ to: "tia@kclc.test", idempotencyKey: `security-alert:${ROW}:person:${hashOf("tia@kclc.test")}` });
    expect(sent()[1]).toMatchObject({ to: "a@kclc.test", idempotencyKey: `security-alert:${ROW}:admin:${hashOf("a@kclc.test")}` });
    expect(sent()[2]).toMatchObject({ to: "b@kclc.test", idempotencyKey: `security-alert:${ROW}:admin:${hashOf("b@kclc.test")}` });
    expect(String(sent()[0].subject)).toBe("Two-step sign-in: a new authenticator was added");
    expect(finishes()).toEqual([{ p_id: ROW, p_sent: true, p_no_recipient: false }]);
  });

  it("the person's email carries the one-day-wait line only when the row says they can open a sensitive folder", async () => {
    claims = [{ data: [row()], error: null }, { data: [], error: null }];
    await call(`Bearer ${SECRET}`);
    expect(String(sent()[0].text)).toContain("sensitive folders");
    vi.clearAllMocks();
    claims = [{ data: [row({ person_opens_sensitive: false })], error: null }, { data: [], error: null }];
    await call(`Bearer ${SECRET}`);
    expect(String(sent()[0].text)).not.toContain("sensitive folders");
    expect(String(sent()[1].text)).not.toContain("tell Dwayne");
  });

  it("a retry after the admin list changed reuses the keys of admins who stay, and keys carry no address", async () => {
    claims = [{ data: [row()], error: null }, { data: [], error: null }];
    await call(`Bearer ${SECRET}`);
    const first = sent().map((m) => m.idempotencyKey);
    vi.clearAllMocks();
    claims = [{ data: [row({ admin_emails: ["b@kclc.test", "c@kclc.test"], person_name: "Renamed" })], error: null }];
    await call(`Bearer ${SECRET}`);
    const second = sent().map((m) => m.idempotencyKey);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[2]);
    expect(second[2]).toBe(`security-alert:${ROW}:admin:${hashOf("c@kclc.test")}`);
    expect([...first, ...second].join(" ")).not.toMatch(/@|kclc/);
  });

  it("finishes as not sent when any email fails, so it retries", async () => {
    claims = [{ data: [row()], error: null }];
    sendPortalEmail.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const res = await call(`Bearer ${SECRET}`);
    expect(await res.json()).toEqual({ claimed: 1, sent: 0, failed: 1 });
    expect(sent()).toHaveLength(3);
    expect(finishes()).toEqual([{ p_id: ROW, p_sent: false, p_no_recipient: false }]);
  });

  it("the daily check's finding goes to super admins only", async () => {
    claims = [{ data: [row({ event: "factor_unledgered" })], error: null }];
    await call(`Bearer ${SECRET}`);
    expect(sent().map((m) => m.to)).toEqual(["a@kclc.test", "b@kclc.test"]);
  });

  it("a person with no other super admins still hears; with nobody to tell, the row is finished as undelivered", async () => {
    claims = [{ data: [row({ admin_emails: [] }), row({ id: ROW2, event: "factor_unledgered", admin_emails: [] })], error: null }];
    const res = await call(`Bearer ${SECRET}`);
    expect(sent().map((m) => m.to)).toEqual(["tia@kclc.test"]);
    expect(await res.json()).toEqual({ claimed: 2, sent: 2, failed: 0 });
    expect(finishes()).toEqual([
      { p_id: ROW, p_sent: true, p_no_recipient: false },
      { p_id: ROW2, p_sent: true, p_no_recipient: true },
    ]);
  });

  it("a row that throws is finished as failed and the rest of the batch still goes", async () => {
    claims = [{ data: [row({ occurred_at: "not a date" }), row({ id: ROW2 })], error: null }];
    const res = await call(`Bearer ${SECRET}`);
    expect(await res.json()).toEqual({ claimed: 2, sent: 1, failed: 1 });
    expect(finishes()).toEqual([
      { p_id: ROW, p_sent: false, p_no_recipient: false },
      { p_id: ROW2, p_sent: true, p_no_recipient: false },
    ]);
  });

  it("an unknown event never sends and retries until the outbox kills it", async () => {
    claims = [{ data: [row({ event: "something_else" })], error: null }];
    await call(`Bearer ${SECRET}`);
    expect(sent()).toEqual([]);
    expect(finishes()).toEqual([{ p_id: ROW, p_sent: false, p_no_recipient: false }]);
  });

  it("a claim error ends the run quietly with counts", async () => {
    claims = [{ data: null, error: { code: "57014" } }];
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ claimed: 0, sent: 0, failed: 0 });
  });

  it("returns no names or emails", async () => {
    claims = [{ data: [row()], error: null }];
    const body = JSON.stringify(await (await call(`Bearer ${SECRET}`)).json());
    expect(body).not.toMatch(/tia|kclc\.test|Team/);
  });
});

describe("vercel.json", () => {
  it("runs the security alert drain every minute, once", () => {
    const file = path.resolve(__dirname, "../../../../../../vercel.json");
    const config = JSON.parse(readFileSync(file, "utf8")) as { crons?: { path: string; schedule: string }[] };
    expect(config.crons?.filter((c) => c.path === "/api/portal/security-alerts/drain")).toEqual([
      { path: "/api/portal/security-alerts/drain", schedule: "* * * * *" },
    ]);
  });
});
