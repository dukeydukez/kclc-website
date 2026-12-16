import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// A fake service-role client: the listing RPCs and storage.remove only record
// calls. Nothing here touches the network.
type Listing = { data: string[] | null; error: { code: string } | null };
const listings: Record<string, Listing> = {};
const rpc = vi.fn(async (name: string) => listings[name] ?? { data: [], error: null });
const removeResult = vi.fn((): { data: unknown; error: { message: string } | null } => ({ data: [], error: null }));
const remove = vi.fn(async (_paths: string[]) => removeResult());
const from = vi.fn((_bucket: string) => ({ remove }));
const createPortalAdminClient = vi.fn(() => ({ schema: () => ({ rpc }), storage: { from } }));
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));

const route = await import("./route");
const { GET } = route;

const SECRET = "s".repeat(40);
const call = (auth?: string) =>
  GET(new Request("http://localhost/api/portal/storage-sweep", auth ? { headers: { authorization: auth } } : {}));
const paths = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.clearAllMocks();
  for (const key of Object.keys(listings)) delete listings[key];
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/portal/storage-sweep", () => {
  it("401 with no bearer, a wrong one, or no CRON_SECRET, and never builds a client", async () => {
    for (const auth of [undefined, `Bearer ${"x".repeat(40)}`, SECRET, `Basic ${SECRET}`]) {
      const res = await call(auth);
      expect(res.status, String(auth)).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    vi.stubEnv("CRON_SECRET", "");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(401);
    expect(createPortalAdminClient).not.toHaveBeenCalled();
  });

  it("removes the listed paths from each bucket in chunks of at most 1000 and reports the counts", async () => {
    const forum = paths("forum/t/", 2500);
    const avatars = paths("a/", 3);
    listings.forum_orphan_paths = { data: forum, error: null };
    listings.avatar_orphan_paths = { data: avatars, error: null };
    const folders = paths("f/", 2);
    listings.folder_orphan_paths = { data: folders, error: null };

    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ forum: 2500, avatars: 3, folders: 2 });

    expect(from.mock.calls.map((c) => c[0])).toEqual([
      "portal-files",
      "portal-files",
      "portal-files",
      "portal-avatars",
      "portal-files",
    ]);
    expect(remove.mock.calls.map((c) => c[0])).toEqual([
      forum.slice(0, 1000),
      forum.slice(1000, 2000),
      forum.slice(2000),
      avatars,
      folders,
    ]);
  });

  it("calls remove not at all when nothing is listed", async () => {
    const res = await call(`Bearer ${SECRET}`);
    expect(await res.json()).toEqual({ forum: 0, avatars: 0, folders: 0 });
    expect(remove).not.toHaveBeenCalled();
  });

  it("500 and a structured log when storage refuses a removal", async () => {
    listings.forum_orphan_paths = { data: ["forum/t/x.pdf"], error: null };
    removeResult.mockReturnValueOnce({ data: null, error: { message: "boom" } });
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "failed", forum: null, avatars: 0, folders: 0 });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[portal] storage sweep"), expect.any(String));
  });

  it("500 when a listing fails, with the other bucket still swept and counted", async () => {
    listings.forum_orphan_paths = { data: ["forum/t/x.pdf"], error: null };
    listings.avatar_orphan_paths = { data: null, error: { code: "42501" } };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: "failed", forum: 1, avatars: null, folders: 0 });
  });

  it("a failed forum sweep still runs the avatar sweep, then reports 500 with both counts", async () => {
    listings.forum_orphan_paths = { data: null, error: { code: "XX000" } };
    listings.avatar_orphan_paths = { data: ["a/1", "a/2"], error: null };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ status: "failed", forum: null, avatars: 2, folders: 0 });
    expect(remove.mock.calls.map((c) => c[0])).toEqual([["a/1", "a/2"]]);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[portal] storage sweep (forum)"), expect.any(String));
  });

  it("a failed folder sweep reports 500 after the other two ran", async () => {
    listings.folder_orphan_paths = { data: null, error: { code: "XX000" } };
    listings.avatar_orphan_paths = { data: ["a/1"], error: null };
    const res = await call(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ status: "failed", forum: 0, avatars: 1, folders: null });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("[portal] storage sweep (folders)"), expect.any(String));
  });

  it("is dynamic, never cached, and runs on the default Node runtime", () => {
    expect(route.dynamic).toBe("force-dynamic");
    expect(route.maxDuration).toBe(60);
    expect("runtime" in route).toBe(false);
  });
});
