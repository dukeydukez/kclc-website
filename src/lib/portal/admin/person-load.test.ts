import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
let profiles: Row[] = [];
let isAdmin = true;
let readError: { code: string } | null = null;
let facts: Row[] = [];
let factsError: { code: string } | null = null;
const rpcCalls: { fn: string; args: unknown }[] = [];
const createSignedUrls = vi.fn(async (paths: string[], _seconds: number) => ({
  data: paths.map((path) => ({ path, signedUrl: `https://x.test/${path}`, error: null as string | null })),
  error: null as unknown,
}));
const storageFrom = vi.fn((_bucket: string) => ({ createSignedUrls }));

function builder() {
  let rows = [...profiles];
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.eq = (column: string, value: unknown) => {
    rows = rows.filter((r) => r[column] === value);
    return chain;
  };
  chain.maybeSingle = () => Promise.resolve({ data: readError ? null : (rows[0] ?? null), error: readError });
  return chain;
}

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }) },
    from: () => builder(),
    schema: () => ({
      rpc: async (fn: string, args?: unknown) => {
        rpcCalls.push({ fn, args });
        if (fn === "admin_profile_facts") return { data: factsError ? null : facts, error: factsError };
        return { data: isAdmin, error: null };
      },
    }),
    storage: { from: storageFrom },
  }),
}));

const { loadPerson } = await import("./person-load");

const ME = "11111111-1111-4111-8111-111111111111";
const JORDAN = "33333333-3333-4333-8333-333333333333";
const PIC = `${JORDAN}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp`;

beforeEach(() => {
  vi.clearAllMocks();
  isAdmin = true;
  readError = null;
  facts = [];
  factsError = null;
  rpcCalls.length = 0;
  profiles = [
    { id: JORDAN, full_name: "Jordan Clarke", status: "suspended", avatar_path: PIC, church_role: "leadership", approves_plans: true },
    { id: ME, full_name: "Admin Person", status: "approved", avatar_path: null, church_role: "admin", approves_plans: false },
  ];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadPerson", () => {
  it("reads an approved person with a one-hour signed picture link", async () => {
    profiles = profiles.map((p) => (p.id === JORDAN ? { ...p, status: "approved" } : p));
    const load = await loadPerson(JORDAN);
    expect(load).toEqual({
      kind: "ok",
      superAdmin: true,
      data: {
        person: { id: JORDAN, fullName: "Jordan Clarke", status: "approved", avatarUrl: `https://x.test/${PIC}`, hasPicture: true, churchRole: "leadership", approvesPlans: true, preferredName: null, birthday: "Not answered yet" },
        isSelf: false,
      },
    });
    expect(storageFrom).toHaveBeenCalledWith("portal-avatars");
    expect(createSignedUrls).toHaveBeenCalledWith([PIC], 3600);
  });

  it("reads any status, with a one-hour signed picture link (Task 2)", async () => {
    const load = await loadPerson(JORDAN);
    expect(load).toEqual({
      kind: "ok",
      superAdmin: true,
      data: {
        person: { id: JORDAN, fullName: "Jordan Clarke", status: "suspended", avatarUrl: `https://x.test/${PIC}`, hasPicture: true, churchRole: "leadership", approvesPlans: true, preferredName: null, birthday: "Not answered yet" },
        isSelf: false,
      },
    });
  });

  it("shows the moderating admin a suspended person's picture, so Remove is never blind", async () => {
    const load = await loadPerson(JORDAN);
    expect(load.kind === "ok" && load.data.person).toMatchObject({ status: "suspended", avatarUrl: `https://x.test/${PIC}` });
    expect(createSignedUrls).toHaveBeenCalledWith([PIC], 3600);
  });

  it("marks your own page and signs nothing without a picture", async () => {
    const load = await loadPerson(ME);
    expect(load.kind === "ok" && load.data).toEqual({
      person: { id: ME, fullName: "Admin Person", status: "approved", avatarUrl: null, hasPicture: false, churchRole: "admin", approvesPlans: false, preferredName: null, birthday: "Not answered yet" },
      isSelf: true,
    });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it("keeps hasPicture when the link won't sign, so Remove still shows", async () => {
    profiles = profiles.map((p) => (p.id === JORDAN ? { ...p, status: "approved" } : p));
    createSignedUrls.mockResolvedValueOnce({ data: null as never, error: { message: "nope" } });
    const load = await loadPerson(JORDAN);
    expect(load.kind === "ok" && load.data.person).toMatchObject({ avatarUrl: null, hasPicture: true });
  });

  it("is an empty page for a bad or unknown id, and reads nothing for a bad one", async () => {
    expect(await loadPerson("nope")).toEqual({ kind: "ok", superAdmin: true, data: { person: null, isSelf: false } });
    expect(await loadPerson("44444444-4444-4444-8444-444444444444")).toEqual({ kind: "ok", superAdmin: true, data: { person: null, isSelf: false } });
  });

  describe("birthday and preferred name", () => {
    const fact = (over: Row) => ({ id: JORDAN, preferred_name: null, birthday_month: null, birthday_day: null, birth_year: null, details_answered_at: null, ...over });

    it("reads that person's facts through admin_profile_facts", async () => {
      await loadPerson(JORDAN);
      expect(rpcCalls).toContainEqual({ fn: "admin_profile_facts", args: { p_profile: JORDAN } });
    });

    it("says Not answered yet before they've answered About you", async () => {
      facts = [fact({})];
      const load = await loadPerson(JORDAN);
      expect(load.kind === "ok" && load.data.person).toMatchObject({ birthday: "Not answered yet", preferredName: null });
    });

    it("says Not shared when they answered without a birthday", async () => {
      facts = [fact({ details_answered_at: "2026-12-20T15:00:00Z" })];
      const load = await loadPerson(JORDAN);
      expect(load.kind === "ok" && load.data.person).toMatchObject({ birthday: "Not shared" });
    });

    it("shows the full birthday with the year, and the preferred name", async () => {
      facts = [fact({ details_answered_at: "2026-12-20T15:00:00Z", birthday_month: 3, birthday_day: 4, birth_year: 1980, preferred_name: "Sis. Monique" })];
      const load = await loadPerson(JORDAN);
      expect(load.kind === "ok" && load.data.person).toMatchObject({ birthday: "March 4, 1980", preferredName: "Sis. Monique" });
    });

    it("shows month and day without a shared year", async () => {
      facts = [fact({ details_answered_at: "2026-12-20T15:00:00Z", birthday_month: 3, birthday_day: 4 })];
      const load = await loadPerson(JORDAN);
      expect(load.kind === "ok" && load.data.person).toMatchObject({ birthday: "March 4" });
    });

    it("reports a facts read error as an error page", async () => {
      factsError = { code: "XX000" };
      expect(await loadPerson(JORDAN)).toEqual({ kind: "error", superAdmin: true });
    });
  });

  it("refuses someone who isn't an admin, and reports a read error", async () => {
    isAdmin = false;
    expect(await loadPerson(JORDAN)).toEqual({ kind: "forbidden" });
    isAdmin = true;
    readError = { code: "XX000" };
    expect(await loadPerson(JORDAN)).toEqual({ kind: "error", superAdmin: true });
  });
});
