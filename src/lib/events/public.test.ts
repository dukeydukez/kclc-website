import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rpc = vi.fn();
const schema = vi.fn(() => ({ rpc }));
const createPortalAdminClient = vi.fn(() => ({ schema }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const { PUBLIC_EVENTS_DAYS, loadPublicEvents, previewFixturesEnabled } = await import("./public");

const NOW = new Date("2027-01-15T20:00:00Z"); // 3:00 PM EST, Friday January 15, 2027

function setPortalEnv() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pk");
  vi.stubEnv("PORTAL_EMAIL_FROM", "portal@example.org");
  vi.stubEnv("PORTAL_SITE_URL", "https://example.org");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sk");
}

const ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Carol service",
  public_summary: "Join us for carols.",
  starts_at: "2027-01-17T15:00:00+00:00",
  ends_at: "2027-01-17T17:00:00+00:00",
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  location_name: "Main church area",
  ministry_name: null,
};

beforeEach(() => {
  rpc.mockReset();
  schema.mockClear();
  createPortalAdminClient.mockClear();
  vi.stubEnv("PORTAL_PREVIEW_FIXTURES", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("loadPublicEvents", () => {
  it("shows 90 days", () => {
    expect(PUBLIC_EVENTS_DAYS).toBe(90);
  });

  it("loadPublicEvents returns [] when SUPABASE_SECRET_KEY is missing and never throws", async () => {
    setPortalEnv();
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    await expect(loadPublicEvents(NOW)).resolves.toEqual([]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("SUPABASE_SECRET_KEY"));
  });

  it("returns [] when the portal env is missing altogether (a build with no Supabase variables)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    await expect(loadPublicEvents(NOW)).resolves.toEqual([]);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("calls portal.public_calendar from Toronto midnight today for 90 days and maps the rows", async () => {
    setPortalEnv();
    rpc.mockResolvedValue({ data: [ROW], error: null });
    const got = await loadPublicEvents(NOW);
    expect(schema).toHaveBeenCalledWith("portal");
    expect(rpc).toHaveBeenCalledWith("public_calendar", {
      p_from: "2027-01-15T05:00:00.000Z",
      p_to: "2027-04-15T05:00:00.000Z",
    });
    expect(got).toEqual([
      {
        id: ROW.id,
        title: "Carol service",
        summary: "Join us for carols.",
        startsAt: new Date("2027-01-17T15:00:00Z"),
        endsAt: new Date("2027-01-17T17:00:00Z"),
        allDay: false,
        location: "Main church area",
        ministry: null,
      },
    ]);
  });

  it("throws on a Supabase query error, so ISR keeps the last good page", async () => {
    setPortalEnv();
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST301", message: "boom" } });
    await expect(loadPublicEvents(NOW)).rejects.toThrow();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("public events"), "PGRST301");
  });

  it("throws when the rows don't match the function's shape", async () => {
    setPortalEnv();
    rpc.mockResolvedValue({ data: [{ id: "x" }], error: null });
    await expect(loadPublicEvents(NOW)).rejects.toThrow();
  });
});

describe("preview fixtures", () => {
  it("are used under next dev with PORTAL_PREVIEW_FIXTURES=1, without touching Supabase", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PORTAL_PREVIEW_FIXTURES", "1");
    const got = await loadPublicEvents(NOW);
    expect(got.length).toBeGreaterThan(3);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("fixtures are ignored when NODE_ENV is production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PORTAL_PREVIEW_FIXTURES", "1");
    expect(previewFixturesEnabled()).toBe(false);
    setPortalEnv();
    rpc.mockResolvedValue({ data: [], error: null });
    await expect(loadPublicEvents(NOW)).resolves.toEqual([]);
    expect(createPortalAdminClient).toHaveBeenCalled();
  });

  it("need the flag to be exactly 1", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PORTAL_PREVIEW_FIXTURES", "true");
    expect(previewFixturesEnabled()).toBe(false);
  });
});
