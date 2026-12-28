import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { argumentsContain, recordingClient, type RecordedCall, type RecordedResult } from "@/test/recordingClient";
import type { PortalViewer } from "./viewer";

// The spec's screen fidelity test at unit level. Each loader runs twice against
// the same canned rows: once as the person themselves, once as a Super Admin
// viewing as them. auth.getUser() names whoever is really signed in, so a loader
// that still asks auth for the id would put the admin's id into a query.

vi.mock("server-only", () => ({}));

const T = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const M = "33333333-3333-4333-8333-333333333333";
const THREAD = "44444444-4444-4444-8444-444444444444";

let current: ReturnType<typeof recordingClient>;
let viewer: PortalViewer | null = null;

vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: async () => current.client }));
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer: async () => viewer }));
vi.spyOn(console, "error").mockImplementation(() => {});
vi.spyOn(console, "warn").mockImplementation(() => {});

const ok = (data: unknown): RecordedResult => ({ data, error: null });
const single = (row: unknown, rows: unknown[]) => (ops: readonly string[]) =>
  ok(ops.includes("maybeSingle") || ops.includes("single") ? row : rows);

const TABLES = {
  profiles: single(
    { full_name: "Celine Robinson", preferred_name: null, church_role: "staff" },
    [{ id: T, full_name: "Celine Robinson", status: "approved", avatar_path: null, preferred_name: null }],
  ),
  ministry_members: ok([{ ministry_id: M, profile_id: T, role: "member" }]),
  ministries: ok([{ id: M, name: "Media", writes_plan: true }]),
  ministry_plans: ok([
    { ministry_id: M, status: "first", review_state: "draft", revision: 1, draft_saved_at: null, content: { leader: "Ada" } },
  ]),
  plan_dates: ok([]),
  posts: ok([{ id: "p1", title: "Sunday", body: "Hi", ministry_id: null, created_at: "2026-12-20T15:00:00Z" }]),
  forum_threads: single(
    {
      id: THREAD,
      title: "Lights",
      body: "Who has the key?",
      category: "general",
      author_id: T,
      created_at: "2026-12-20T15:00:00Z",
      updated_at: "2026-12-20T15:00:00Z",
      last_activity_at: "2026-12-20T15:00:00Z",
      edited_at: null,
      removed_at: null,
      removed_by: null,
      pinned: false,
      ministry_id: null,
    },
    [],
  ),
};

const RPCS = {
  my_access: ok([
    { status: "approved", church_role: "staff", mfa_required_from: "2027-01-05", details_answered_at: "2026-12-20T15:00:00Z", sensitive_member: false, email_announcements: true, email_digest: true },
  ]),
  can_administer: ok(true),
  can_manage_people: ok(false),
  can_approve_plans: ok(false),
  session_aal2: ok(true),
  my_show_online: ok(true),
  my_badge_count: ok(0),
  my_details: ok([{ preferred_name: null, birthday_month: 3, birthday_day: 4, birth_year: null, details_answered_at: "2026-12-20T15:00:00Z" }]),
  search_portal: ok([{ section: "forum", id: THREAD, title: "Lights", at: "2026-12-20T15:00:00Z", rank: 1 }]),
};

const AS_THEMSELVES: PortalViewer = { uid: T, realUid: T, viewingAs: null };
const AS_ADMIN_VIEWING: PortalViewer = {
  uid: T,
  realUid: A,
  viewingAs: { id: T, name: "Celine Robinson", firstName: "Celine", role: "staff", ministries: ["Media"], expiresAt: "2026-12-27T18:30:00Z", mfaEnrolled: true },
};

/**
 * Drops the live client from a caller so two runs compare by value. An admin
 * session's realUid is who is signed in by design (writes' "not yourself"
 * checks); it never reaches a query, so it's set aside here too.
 */
const withoutClient = (value: unknown) =>
  value && typeof value === "object" && "supabase" in value
    ? { ...(value as object), supabase: "client", ...("realUid" in value ? { realUid: "signed-in" } : {}) }
    : value;

async function run(load: () => Promise<unknown>, as: PortalViewer): Promise<{ data: unknown; calls: RecordedCall[] }> {
  viewer = as;
  current = recordingClient({ authUid: as.realUid, tables: TABLES, rpcs: RPCS });
  const data = withoutClient(await load());
  return { data, calls: current.calls };
}

const NOW = new Date("2027-01-04T15:00:00Z");

/**
 * The view-as banner is the one thing a view adds on purpose: the shell's
 * `viewAs` and the single portal.my_access() read behind its warning line. Set
 * aside so the rest still has to match exactly.
 */
function viewOnlyParts(name: string, run: { data: unknown; calls: RecordedCall[] }) {
  if (name !== "loadShellViewer") return run;
  const { viewAs, ...data } = run.data as { viewAs: unknown };
  expect(viewAs).toMatchObject({ id: T, firstName: "Celine" });
  const extra = run.calls.findLastIndex((c) => c.target === "rpc:my_access" && c.op === "rpc");
  expect(extra).toBeGreaterThanOrEqual(0);
  return { data: { ...data, viewAs: null }, calls: run.calls.filter((_, i) => i !== extra) };
}
const { loadShellViewer } = await import("../shell/load");
const { loadHome } = await import("../home/load");
const { loadWhatsNew, loadUnread } = await import("../seen/load");
const { searchPortal } = await import("../search/load");
const { loadMyDetails } = await import("../birthdays/load");
const { calendarCaller } = await import("../calendar/session");
const { requireAdmin } = await import("../admin/guard");
const { loadThread } = await import("../forum/load");
const { loadPlanDetail } = await import("../plans/detail");

// Checks that already held before the switch (the loader never used the id
// there) are labelled guard. searchPortal only asks whether someone is signed in.
type Check = "query" | "equal";
const LOADERS: [string, () => Promise<unknown>, Check[]][] = [
  ["loadShellViewer", () => loadShellViewer(true), []],
  ["loadHome", () => loadHome(NOW, true), []],
  ["loadWhatsNew", () => loadWhatsNew(NOW), []],
  ["searchPortal", () => searchPortal("lights"), ["query", "equal"]],
  ["loadMyDetails", () => loadMyDetails(), []],
  ["loadUnread", () => loadUnread(NOW), []],
  ["calendarCaller", () => calendarCaller(), []],
  ["requireAdmin", () => requireAdmin(), []],
  ["loadThread", () => loadThread(THREAD), ["query"]],
  ["loadPlanDetail", () => loadPlanDetail(M), []],
];
const label = (guards: Check[], check: Check, name: string) => (guards.includes(check) ? `guard: ${name}` : name);

// Loaders that take no clock (loadShellViewer's unread read) still see one instant in both runs.
beforeEach(() => {
  viewer = null;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe.each(LOADERS)("%s", (_name, load, guards) => {
  it(label(guards, "query", "the real admin's id never reaches a query"), async () => {
    const viewing = await run(load, AS_ADMIN_VIEWING);
    expect(viewing.calls.length).toBeGreaterThan(0);
    expect(argumentsContain(viewing.calls, A)).toBe(false);
    expect(JSON.stringify(viewing.data) ?? "").not.toContain(A);
  });

  it(label(guards, "equal", "both runs return equal data"), async () => {
    const themselves = await run(load, AS_THEMSELVES);
    const viewing = viewOnlyParts(_name, await run(load, AS_ADMIN_VIEWING));
    expect(viewing.data).toEqual(themselves.data);
    expect(viewing.calls).toEqual(themselves.calls);
  });

  it("guard: signed out (no viewer) never falls back to the real id", async () => {
    viewer = null;
    current = recordingClient({ authUid: A, tables: TABLES, rpcs: RPCS });
    const data = withoutClient(await load());
    expect(argumentsContain(current.calls, A)).toBe(false);
    expect(JSON.stringify(data) ?? "").not.toContain(A);
  });
});

describe("fixtures", () => {
  it("the person-specific loaders return real data, not an error", async () => {
    expect(((await run(() => loadHome(NOW, true), AS_ADMIN_VIEWING)).data as { kind: string }).kind).toBe("ok");
    expect(((await run(() => loadMyDetails(), AS_ADMIN_VIEWING)).data as { kind: string }).kind).toBe("ok");
    expect(((await run(() => searchPortal("lights"), AS_ADMIN_VIEWING)).data as { kind: string }).kind).toBe("ok");
    expect((await run(() => calendarCaller(), AS_ADMIN_VIEWING)).data).toMatchObject({ uid: T });
  });
});
