import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalViewer } from "../view-as/viewer";

vi.mock("server-only", () => ({}));

let viewer: PortalViewer | null = null;
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer: async () => viewer }));
vi.mock("@/lib/portal/admin/guard", () => ({ requireAdmin: async () => null }));
vi.mock("@/lib/portal/calendar/session", () => ({ calendarCaller: async () => null }));
vi.mock("@/lib/portal/seen/load", () => ({ loadUnread: async () => ({ updates: false, calendar: false, forum: false }) }));

let headerValues: Record<string, string> = {};
vi.mock("next/headers", () => ({ headers: async () => new Headers(headerValues) }));

type Access = Record<string, unknown>;
let access: { data: Access[] | null; error: unknown } = { data: [], error: null };
const rpc = vi.fn(async () => access);
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: async () => ({ schema: () => ({ rpc }) }) }));
vi.spyOn(console, "error").mockImplementation(() => {});

const { loadShellViewer } = await import("./load");

const T = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

// Staff are never date-forced into two-step, so the dated warning needs a leadership target.
const VIEWING_MARCUS: PortalViewer = {
  uid: T,
  realUid: A,
  viewingAs: { id: T, name: "Marcus Bell", firstName: "Marcus", role: "leadership", ministries: ["Media"], expiresAt: "2027-01-06T18:30:00Z", mfaEnrolled: false },
};
const LEADERSHIP_DUE: Access = {
  status: "approved",
  church_role: "leadership",
  mfa_required_from: "2027-01-05",
  details_answered_at: "2026-12-20T15:00:00Z",
  sensitive_member: false,
  email_announcements: true,
  email_digest: true,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-06T17:00:00Z"));
  viewer = VIEWING_MARCUS;
  headerValues = {};
  access = { data: [LEADERSHIP_DUE], error: null };
  rpc.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("loadShellViewer while viewing", () => {
  it("loadShellViewer while viewing returns the banner with the warning", async () => {
    const shell = await loadShellViewer(true);
    expect(shell.viewAs).toEqual({
      id: T,
      name: "Marcus Bell",
      firstName: "Marcus",
      role: "leadership",
      ministries: ["Media"],
      expiresAt: "2027-01-06T18:30:00Z",
      warning: "Marcus can’t get in yet: two-step setup not done (required since January 5, 2027).",
    });
    expect(shell.viewEnded).toBeNull();
  });

  it("viewEnded is expired when the proxy's header is present", async () => {
    viewer = { uid: A, realUid: A, viewingAs: null };
    headerValues = { "x-portal-view-ended": "expired" };
    const shell = await loadShellViewer(true);
    expect(shell.viewEnded).toBe("expired");
    expect(shell.viewAs).toBeNull();
  });

  it("an unreadable target row still shows the banner, without a warning", async () => {
    access = { data: null, error: { code: "XX000" } };
    const shell = await loadShellViewer(true);
    expect(shell.viewAs?.firstName).toBe("Marcus");
    expect(shell.viewAs?.warning).toBeNull();
  });

  it("not viewing, no banner and no extra access read", async () => {
    viewer = { uid: A, realUid: A, viewingAs: null };
    const shell = await loadShellViewer(true);
    expect(shell.viewAs).toBeNull();
    expect(shell.viewEnded).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("any other header value is ignored", async () => {
    headerValues = { "x-portal-view-ended": "idle" };
    expect((await loadShellViewer(true)).viewEnded).toBeNull();
  });
});
