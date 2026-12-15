import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// No real email, ever: Resend must never be constructed, and the sender is a fake.
const resendConstructed = vi.fn();
vi.mock("resend", () => ({
  Resend: class {
    constructor() {
      resendConstructed();
    }
  },
}));
const sendPortalEmail = vi.fn(async (_message: unknown) => true);
vi.mock("@/lib/portal/email/send", () => ({ sendPortalEmail }));

// An in-memory word_drafts table behind the service-role client.
type Row = {
  id: string;
  service_date: string;
  title: string;
  body: string;
  summary: string | null;
  flags: unknown;
  video_url: string | null;
  preacher: string | null;
  status: string;
  updated_at: string;
};
type DbError = { code: string; message: string };
const db = {
  rows: [] as Row[],
  ops: [] as string[],
  nextId: 1,
  clock: 0,
  insertError: null as DbError | null,
  updateError: null as DbError | null,
  selectError: null as DbError | null,
  /** Runs once, just before the next insert: lets a test slip in a racing writer. */
  beforeInsert: null as null | (() => void),
  /** Runs once, just before the next update. */
  beforeUpdate: null as null | (() => void),
  /** Every update payload the app sent, as sent. */
  updates: [] as Record<string, unknown>[],
};
const stamp = () => new Date(Date.UTC(2026, 11, 15, 12, 0, db.clock++)).toISOString();

function from(table: string) {
  expect(table).toBe("word_drafts");
  let op: "select" | "insert" | "update" | "delete" = "select";
  let payload: Record<string, unknown> = {};
  const filters: [string, unknown][] = [];
  const matches = () => db.rows.filter((r) => filters.every(([k, v]) => (r as Record<string, unknown>)[k] === v));
  const pick = (r: Row) => ({ ...r, flags: structuredClone(r.flags) });

  const runUpdate = () => {
    db.ops.push("update");
    const hook = db.beforeUpdate;
    db.beforeUpdate = null;
    hook?.();
    db.updates.push({ ...payload });
    if (db.updateError) return { data: null, error: db.updateError };
    const hit = matches();
    // Like the before update trigger: the database stamps updated_at, whatever the app sends.
    for (const r of hit) Object.assign(r, payload, { updated_at: stamp() });
    return { data: hit.map(pick), error: null };
  };

  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (k: string, v: unknown) => {
      filters.push([k, v]);
      return chain;
    },
    insert: (p: Record<string, unknown>) => {
      op = "insert";
      payload = p;
      return chain;
    },
    update: (p: Record<string, unknown>) => {
      op = "update";
      payload = p;
      return chain;
    },
    upsert: () => {
      throw new Error("upsert is not allowed");
    },
    delete: () => {
      op = "delete";
      db.ops.push("delete");
      throw new Error("delete is not allowed");
    },
    maybeSingle: async () => {
      db.ops.push("select");
      if (db.selectError) return { data: null, error: db.selectError };
      const hit = matches();
      return { data: hit[0] ? pick(hit[0]) : null, error: null };
    },
    single: async () => {
      expect(op).toBe("insert");
      db.ops.push("insert");
      const hook = db.beforeInsert;
      db.beforeInsert = null;
      hook?.();
      if (db.insertError) return { data: null, error: db.insertError };
      if (db.rows.some((r) => r.service_date === payload.service_date)) {
        return { data: null, error: { code: "23505", message: "duplicate key" } };
      }
      const row = { id: `draft-${db.nextId++}`, status: "draft", updated_at: stamp(), ...payload } as Row;
      db.rows.push(row);
      return { data: pick(row), error: null };
    },
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      expect(op).toBe("update");
      return Promise.resolve(runUpdate()).then(resolve, reject);
    },
  };
  return chain;
}
const createPortalAdminClient = vi.fn(() => ({ from }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const route = await import("./route");
const { POST } = route;

const SECRET = "w".repeat(40);
const URL_ = "http://localhost/api/portal/word-drafts";
const draft = {
  kind: "draft",
  serviceDate: "2026-12-13",
  title: "Faith that waits",
  body: "Pastor opened Habakkuk 2 and asked what we do while the vision tarries.",
  summary: "A word on waiting well.",
  flags: ["Check the scripture reference in paragraph 2."],
  videoUrl: "https://www.youtube.com/watch?v=abc123",
  preacher: "Pastor Patrick",
};
const failed = { kind: "failed", serviceDate: "2026-12-13", reason: "No video found for Sunday." };

const post = (body: unknown, auth: string | null = `Bearer ${SECRET}`, raw = false) =>
  POST(
    new Request(URL_, {
      method: "POST",
      headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
  );

const seed = (status: string, extra: Partial<Row> = {}) => {
  const row: Row = {
    id: "existing-1",
    service_date: "2026-12-13",
    title: "Old title",
    body: "Old body",
    summary: "Old summary",
    flags: [],
    video_url: "https://www.youtube.com/watch?v=old",
    preacher: "Old preacher",
    status,
    updated_at: "2026-12-14T10:00:00.000Z",
    ...extra,
  };
  db.rows.push(row);
  return row;
};

let warn: ReturnType<typeof vi.spyOn>;
let error: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  db.rows = [];
  db.ops = [];
  db.nextId = 1;
  db.clock = 0;
  db.insertError = null;
  db.updateError = null;
  db.selectError = null;
  db.beforeInsert = null;
  db.beforeUpdate = null;
  db.updates = [];
  vi.stubEnv("WORD_DRAFT_SECRET", SECRET);
  vi.stubEnv("CRON_SECRET", "c".repeat(40));
  vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", "reviewer@kclcministries.org");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@send.kclcministries.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
  vi.clearAllMocks();
  sendPortalEmail.mockImplementation(async () => true);
  error = vi.spyOn(console, "error").mockImplementation(() => {});
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  expect(resendConstructed).not.toHaveBeenCalled();
  expect(db.ops).not.toContain("delete");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Sent = { to: string; subject: string; text: string; idempotencyKey?: string };
const sent = () => sendPortalEmail.mock.calls.map(([m]) => m as Sent);

describe("POST /api/portal/word-drafts", () => {
  it("401 without the secret", async () => {
    for (const auth of [null, "Bearer " + "x".repeat(40), SECRET, "Bearer " + "c".repeat(40)]) {
      const res = await post(draft, auth);
      expect(res.status, String(auth)).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("400 on an invalid body, with no DB call and no echo of the body", async () => {
    const cases: [unknown, boolean][] = [
      ["{not json", true],
      [{ ...draft, title: "x" }, false],
      [{ ...draft, videoUrl: "https://evil.example/watch" }, false],
      [{ kind: "posted", serviceDate: "2026-12-13" }, false],
      [{ ...draft, serviceDate: "2026-02-30" }, false],
      [[], false],
    ];
    for (const [body, raw] of cases) {
      const res = await post(body, `Bearer ${SECRET}`, raw);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const json = (await res.json()) as { error: string };
      expect(typeof json.error).toBe("string");
      expect(JSON.stringify(json)).not.toContain("evil.example");
    }
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("400 on a body over 64 KB, before parsing, even without a content-length", async () => {
    const big = { ...draft, body: "a".repeat(70 * 1024) };
    const res = await post(big);
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    // The cap answered, not Zod (the body would fail its 9000-character limit too).
    expect(await res.json()).toEqual({ error: "body too large" });

    // A lying content-length doesn't get past the cap either.
    const lying = await POST(
      new Request(URL_, {
        method: "POST",
        headers: { authorization: `Bearer ${SECRET}`, "content-length": "10" },
        body: JSON.stringify(big),
      }),
    );
    expect(lying.status).toBe(400);
    expect(await lying.json()).toEqual({ error: "body too large" });

    // Multi-byte characters count as bytes, not characters.
    const wide = await post({ ...draft, body: "é".repeat(33 * 1024) });
    expect(wide.status).toBe(400);
    expect(await wide.json()).toEqual({ error: "body too large" });
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("stores a new draft and emails the reviewer", async () => {
    const res = await post(draft);
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { id } = (await res.json()) as { id: string };
    expect(id).toBe("draft-1");

    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({
      service_date: "2026-12-13",
      title: draft.title,
      body: draft.body,
      summary: draft.summary,
      flags: draft.flags,
      video_url: draft.videoUrl,
      preacher: draft.preacher,
      status: "draft",
    });

    expect(sent()).toHaveLength(1);
    const [mail] = sent();
    expect(mail.to).toBe("reviewer@kclcministries.org");
    expect(mail.idempotencyKey).toBe(`word-draft-draft-1-${db.rows[0].updated_at}`);
    expect(mail.text).toContain("https://kclcministries.org/portal/forum/drafts/draft-1");
    expect(mail.text).toContain("Pastor Patrick");
  });

  it("replaces a waiting draft for the same Sunday and sends a fresh email", async () => {
    const row = seed("draft");
    const res = await post(draft);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ id: "existing-1" });

    expect(db.rows).toHaveLength(1);
    expect(row).toMatchObject({ title: draft.title, body: draft.body, preacher: draft.preacher, status: "draft" });
    expect(row.updated_at).not.toBe("2026-12-14T10:00:00.000Z");
    expect(db.ops).not.toContain("insert");
    // One clock: the database sets updated_at, the app never sends it.
    expect(db.updates).toHaveLength(1);
    expect("updated_at" in db.updates[0]).toBe(false);

    expect(sent()).toHaveLength(1);
    expect(sent()[0].idempotencyKey).toBe(`word-draft-existing-1-${row.updated_at}`);
  });

  it("never replaces a decided draft (409, no email)", async () => {
    for (const status of ["posted", "skipped"]) {
      db.rows = [];
      db.ops = [];
      const row = seed(status);
      const res = await post(draft);
      expect(res.status, status).toBe(409);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(row.title).toBe("Old title");
      expect(db.ops).toEqual(["select"]);
    }
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("409 when the draft is decided between the read and the update (55000)", async () => {
    const row = seed("draft");
    db.beforeUpdate = () => {
      row.status = "posted";
      db.updateError = { code: "55000", message: "already decided" };
    };
    const res = await post(draft);
    expect(res.status).toBe(409);
    expect(row.title).toBe("Old title");
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("409 when the guarded update matches no row (decided in between)", async () => {
    const row = seed("draft");
    db.beforeUpdate = () => {
      row.status = "skipped";
    };
    const res = await post(draft);
    expect(res.status).toBe(409);
    expect(row.title).toBe("Old title");
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("follows the winner when an insert races another writer (23505)", async () => {
    // Another writer stores a waiting draft first: this one replaces it.
    db.beforeInsert = () => {
      seed("draft");
    };
    const res = await post(draft);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: "existing-1" });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].title).toBe(draft.title);
    expect(db.ops).toEqual(["select", "insert", "select", "update"]);
    expect(sent()).toHaveLength(1);

    // The racing row is already decided: 409, untouched, no email.
    db.rows = [];
    db.ops = [];
    sendPortalEmail.mockClear();
    db.beforeInsert = () => {
      seed("posted");
    };
    const decided = await post(draft);
    expect(decided.status).toBe(409);
    expect(db.rows[0].title).toBe("Old title");
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("still answers 201 when the email send fails, and logs it", async () => {
    sendPortalEmail.mockImplementation(async () => false);
    const res = await post(draft);
    expect(res.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(error).toHaveBeenCalled();
    expect(error.mock.calls.some((args: unknown[]) => String(args[0]).startsWith("[portal]"))).toBe(true);
  });

  it("emails the failure report and stores nothing", async () => {
    const res = await post(failed);
    expect(res.status).toBe(202);
    expect(res.headers.get("cache-control")).toBe("no-store");
    // It only looks for a waiting draft for that Sunday; it never writes.
    expect(db.ops).toEqual(["select"]);
    expect(sent()).toHaveLength(1);
    const hash = (reason: string) => createHash("sha256").update(reason).digest("hex").slice(0, 12);
    expect(sent()[0]).toMatchObject({
      to: "reviewer@kclcministries.org",
      idempotencyKey: `word-draft-failed-2026-12-13-${hash(failed.reason)}`,
    });
    expect(sent()[0].text).toContain("No video found for Sunday.");

    sendPortalEmail.mockImplementation(async () => false);
    expect((await post(failed)).status).toBe(202);
    expect(error).toHaveBeenCalled();
  });

  it("a failure report for a Sunday with a waiting draft points to that draft instead", async () => {
    seed("draft", { id: "waiting-7" });
    const res = await post(failed);
    expect(res.status).toBe(202);
    expect(db.ops).toEqual(["select"]);
    expect(db.rows).toHaveLength(1);
    const mail = sent()[0];
    expect(mail.text).toContain("No video found for Sunday.");
    expect(mail.text).toContain("Review and post: https://kclcministries.org/portal/forum/drafts/waiting-7");
    expect(mail.text).not.toContain("Nothing goes to the forum");
  });

  it("a failure report for a Sunday already posted or skipped keeps the plain wording", async () => {
    seed("posted");
    await post(failed);
    expect(sent()[0].text).toContain("Nothing goes to the forum this week unless you post it yourself.");
  });

  it("a failure report still goes out when the draft lookup fails", async () => {
    db.selectError = { code: "XX000", message: "boom" };
    const res = await post(failed);
    expect(res.status).toBe(202);
    expect(sent()).toHaveLength(1);
    expect(sent()[0].text).toContain("No video found for Sunday.");
    expect(error).toHaveBeenCalled();
  });

  it("stores the draft but sends nothing when the reviewer email is unset", async () => {
    vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", "");
    const res = await post(draft);
    expect(res.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(sendPortalEmail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[portal\] .*WORD_DRAFT_REVIEWER_EMAIL/));

    warn.mockClear();
    const report = await post(failed);
    expect(report.status).toBe(202);
    expect(sendPortalEmail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[portal\] .*WORD_DRAFT_REVIEWER_EMAIL/));
  });

  it("a failure report with a new reason gets its own key; the same reason repeats the key", async () => {
    await post(failed);
    await post(failed);
    await post({ ...failed, reason: "Transcript was empty." });
    const keys = sent().map((m) => m.idempotencyKey);
    expect(keys[0]).toMatch(/^word-draft-failed-2026-12-13-[0-9a-f]{12}$/);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toMatch(/^word-draft-failed-2026-12-13-[0-9a-f]{12}$/);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("a retry with identical content changes nothing and sends no email (200, same id)", async () => {
    const row = seed("draft", {
      title: draft.title,
      body: draft.body,
      summary: draft.summary,
      flags: [...draft.flags],
      video_url: draft.videoUrl,
      preacher: draft.preacher,
    });
    const res = await post(draft);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ id: "existing-1" });
    expect(db.ops).toEqual(["select"]);
    expect(row.updated_at).toBe("2026-12-14T10:00:00.000Z");
    expect(sendPortalEmail).not.toHaveBeenCalled();

    // Any one field different is a real change: updated and emailed.
    for (const change of [
      { title: "Faith that waits, again" },
      { body: draft.body + " More." },
      { summary: "Different." },
      { flags: [] },
      { videoUrl: "https://www.youtube.com/watch?v=other" },
      { preacher: "Guest speaker" },
    ]) {
      sendPortalEmail.mockClear();
      const changed = await post({ ...draft, ...change });
      expect(changed.status, JSON.stringify(change)).toBe(200);
      expect(sendPortalEmail, JSON.stringify(change)).toHaveBeenCalledTimes(1);
      await post(draft); // back to the original content for the next case
    }
  });

  it("500 when the insert hits a unique violation twice", async () => {
    db.insertError = { code: "23505", message: "duplicate key" };
    const res = await post(draft);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "failed" });
    expect(db.ops).toEqual(["select", "insert", "select", "insert"]);
    expect(sendPortalEmail).not.toHaveBeenCalled();
  });

  it("400 on an unreadable body or invalid UTF-8, with no DB call", async () => {
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("connection reset"));
      },
    });
    const res = await POST(
      new Request(URL_, {
        method: "POST",
        headers: { authorization: `Bearer ${SECRET}` },
        body: broken,
        duplex: "half",
      } as RequestInit),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");

    // Bad bytes inside the body's value: decoded leniently they'd become U+FFFD and pass Zod.
    const text = JSON.stringify(draft);
    const at = new TextEncoder().encode(text.slice(0, text.indexOf("Pastor opened"))).length;
    const json = new TextEncoder().encode(text);
    const bad = new Uint8Array([...json.slice(0, at), 0xff, 0xfe, ...json.slice(at)]);
    const invalid = await POST(
      new Request(URL_, { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: bad }),
    );
    expect(invalid.status).toBe(400);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("still answers 201 when the email sender throws", async () => {
    sendPortalEmail.mockImplementation(async () => {
      throw new Error("boom");
    });
    const res = await post(draft);
    expect(res.status).toBe(201);
    expect(db.rows).toHaveLength(1);
    expect(error).toHaveBeenCalled();
  });

  it("500 on an unexpected database error, logged, with no email", async () => {
    db.selectError = { code: "XX000", message: "boom with a name in it" };
    const res = await post(draft);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "failed" });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("[portal]"), "XX000");
    expect(sendPortalEmail).not.toHaveBeenCalled();

    db.selectError = null;
    db.insertError = { code: "42501", message: "denied" };
    expect((await post(draft)).status).toBe(500);
  });

  it("exports POST only, is dynamic, and runs on the default Node runtime", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect("runtime" in route).toBe(false);
    for (const method of ["GET", "PUT", "PATCH", "DELETE"]) expect(method in route).toBe(false);
  });
});
