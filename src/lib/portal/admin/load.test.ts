import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
let tables: Record<string, Row[]> = {};
let rpcs: Record<string, unknown> = {};
const createSignedUrls = vi.fn(async (paths: string[], _seconds: number) => ({
  data: paths.map((path) => ({ path, signedUrl: `https://x.test/${path}`, error: null })),
  error: null,
}));

// Filters the admin loaders use: eq and neq on a column; the rest pass rows through.
function builder(table: string) {
  let rows = [...(tables[table] ?? [])];
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.order = () => chain;
  chain.limit = () => chain;
  chain.eq = (column: string, value: unknown) => {
    rows = rows.filter((r) => r[column] === value);
    return chain;
  };
  chain.neq = (column: string, value: unknown) => {
    rows = rows.filter((r) => r[column] !== value);
    return chain;
  };
  chain.then = (resolve: (r: unknown) => void) => resolve({ data: rows, error: null });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }) },
    from: (t: string) => builder(t),
    schema: () => ({
      rpc: async (name: string, args?: unknown) => {
        const value = name in gates ? gates[name] : (rpcs[name] ?? []);
        return { data: typeof value === "function" ? value(args) : value, error: null };
      },
    }),
    storage: { from: () => ({ createSignedUrls }) },
  }),
}));

const { loadAudit, loadFolders, loadKeyDates, loadMinistries, loadPeople, loadPlanDatesForAdmin, loadQueue } = await import("./load");

// can_administer: any admin; can_manage_people: super admin only.
let gates: Record<string, boolean> = {};

const ME = "11111111-1111-4111-8111-111111111111";
const KEISHA = "22222222-2222-4222-8222-222222222222";
const JORDAN = "33333333-3333-4333-8333-333333333333";
const PENDING = "44444444-4444-4444-8444-444444444444";
const person = (id: string, name: string, status: string, avatar_path: string | null) => ({
  id,
  full_name: name,
  role_title: null,
  status,
  church_role: "staff",
  avatar_path,
});

beforeEach(() => {
  gates = { can_administer: true, can_manage_people: true };
  createSignedUrls.mockClear();
  tables = {
    profiles: [
      person(KEISHA, "Keisha Campbell-Richards", "approved", `${KEISHA}/a.webp`),
      person(JORDAN, "Jordan Clarke", "suspended", `${JORDAN}/b.webp`),
      person(ME, "Admin Person", "approved", null),
      person(PENDING, "Grace Adeyemi-Williamson", "pending", `${PENDING}/c.webp`),
    ],
    ministry_members: [],
    ministries: [],
  };
  rpcs = {
    admin_profile_facts: [{ id: PENDING, email_confirmed: true, requested_ministries: [], created_at: "2026-12-10T00:00:00Z", mfa_required_from: null }],
    profile_contact: [{ email: "grace@example.test", phone: null }],
  };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadPeople", () => {
  it("signs approved people's pictures in one call and never a suspended person's", async () => {
    const load = await loadPeople();
    if (load.kind !== "ok") throw new Error(load.kind);
    const byId = Object.fromEntries(load.data.people.map((p) => [p.id, p.avatarUrl]));
    expect(byId).toEqual({ [KEISHA]: `https://x.test/${KEISHA}/a.webp`, [JORDAN]: null, [ME]: null });
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith([`${KEISHA}/a.webp`], 3600);
  });
});

describe("loadQueue", () => {
  it("never serves a pending person's picture", async () => {
    const load = await loadQueue();
    if (load.kind !== "ok") throw new Error(load.kind);
    expect(load.data.queue).toHaveLength(1);
    expect(load.data.queue[0]).toMatchObject({ id: PENDING, avatarUrl: null });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });
});

describe("super admin gate on people pages", () => {
  it("refuses a content admin on Approvals, People and the audit log, marked superOnly", async () => {
    gates = { can_administer: true, can_manage_people: false };
    for (const load of [await loadQueue(), await loadPeople(), await loadAudit()]) {
      expect(load).toEqual({ kind: "forbidden", superAdmin: false, superOnly: true });
    }
  });

  it("serves a content admin the content pages, flagged as not a super admin", async () => {
    gates = { can_administer: true, can_manage_people: false };
    tables = { ...tables, folders: [], key_dates: [] };
    for (const load of [await loadMinistries(), await loadFolders(), await loadKeyDates()]) {
      expect(load).toMatchObject({ kind: "ok", superAdmin: false });
    }
  });

  it("flags a super admin, and refuses a non-admin without a superOnly mark", async () => {
    expect(await loadPeople()).toMatchObject({ kind: "ok", superAdmin: true });
    gates = { can_administer: false, can_manage_people: false };
    expect(await loadPeople()).toEqual({ kind: "forbidden" });
    expect(await loadFolders()).toEqual({ kind: "forbidden" });
  });
});

describe("loadPlanDatesForAdmin", () => {
  it("reads the three plan dates, or nulls when no row is readable", async () => {
    tables = { ...tables, plan_dates: [{ initial_due: "2027-01-11", revised_due: null, board_signoff: "2027-03-07" }] };
    expect(await loadPlanDatesForAdmin()).toEqual({
      kind: "ok",
      superAdmin: true,
      data: { initialDue: "2027-01-11", revisedDue: null, boardSignoff: "2027-03-07" },
    });
    tables = { ...tables, plan_dates: [] };
    expect(await loadPlanDatesForAdmin()).toMatchObject({ kind: "ok", data: { initialDue: null, revisedDue: null, boardSignoff: null } });
  });

  it("is for admins only", async () => {
    gates = { can_administer: false, can_manage_people: false };
    expect(await loadPlanDatesForAdmin()).toEqual({ kind: "forbidden" });
  });
});

describe("loadMinistries writes_plan", () => {
  it("carries each ministry's Writes a 2027 plan setting", async () => {
    tables = {
      ...tables,
      ministries: [
        { id: "m1", slug: "youth", name: "Youth", description: null, sort_order: 1, archived: false, writes_plan: true },
        { id: "m2", slug: "pastor", name: "Pastor", description: null, sort_order: 2, archived: false, writes_plan: false },
      ],
      ministry_members: [],
    };
    const load = await loadMinistries();
    expect(load.kind === "ok" && load.data.ministries.map((m) => [m.name, m.writesPlan])).toEqual([
      ["Youth", true],
      ["Pastor", false],
    ]);
  });
});

describe("sensitive folders in admin", () => {
  it("marks each ministry that owns a sensitive folder, asked per ministry", async () => {
    tables = {
      ...tables,
      ministries: [
        { id: "m1", slug: "intercession", name: "Intercession", description: null, sort_order: 1, archived: false, writes_plan: true },
        { id: "m2", slug: "youth", name: "Youth", description: null, sort_order: 2, archived: false, writes_plan: true },
      ],
    };
    rpcs = { ...rpcs, ministry_has_sensitive_folder: (args: { p_ministry: string }) => args.p_ministry === "m1" };
    const load = await loadMinistries();
    expect(load.kind === "ok" && load.data.ministries.map((m) => [m.name, m.sensitive])).toEqual([
      ["Intercession", true],
      ["Youth", false],
    ]);
  });

  it("carries each folder's sensitive switch", async () => {
    tables = {
      ...tables,
      folders: [
        { id: "f1", name: "Altar Call", visibility: "ministry", ministry_id: "m1", sort_order: 0, sensitive: true },
        { id: "f2", name: "Policies", visibility: "all", ministry_id: null, sort_order: 1, sensitive: false },
      ],
    };
    const load = await loadFolders();
    expect(load.kind === "ok" && load.data.folders.map((f) => [f.name, f.sensitive])).toEqual([
      ["Altar Call", true],
      ["Policies", false],
    ]);
  });
});
