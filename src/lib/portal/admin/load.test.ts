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
    schema: () => ({ rpc: async (name: string) => ({ data: name === "can_administer" ? true : (rpcs[name] ?? []), error: null }) }),
    storage: { from: () => ({ createSignedUrls }) },
  }),
}));

const { loadPeople, loadQueue } = await import("./load");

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
