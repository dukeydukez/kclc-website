import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../calendar/session", () => ({ calendarCaller: vi.fn() }));
const logPortalNotice = vi.fn();
vi.mock("../log", () => ({ logPortalNotice: (m: string) => logPortalNotice(m) }));

const { removeOrphan, removeAbandoned } = await import("./upload");

type Removed = { data: unknown[] | null; error: { message: string } | null };
const caller = (removed: Removed, row: unknown = null, createdAt = new Date().toISOString()) =>
  ({
    supabase: {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }),
      storage: {
        from: () => ({
          remove: async () => removed,
          info: async () => ({ data: { createdAt }, error: null }),
        }),
      },
    },
  }) as never;

afterEach(() => {
  logPortalNotice.mockReset();
  vi.restoreAllMocks();
});

describe("upload helpers log through the portal logger, never console directly", () => {
  it("removeOrphan notes an orphan kept by policy", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await removeOrphan(caller({ data: [], error: null }), "forum/t/x.pdf");
    expect(logPortalNotice).toHaveBeenCalledWith("files: failed upload kept as an orphan (policy)");
    expect(warn).not.toHaveBeenCalled();
  });

  it("removeAbandoned notes an abandoned upload kept after a storage error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await removeAbandoned(caller({ data: null, error: { message: "x" } }), "forum/t/x.pdf", "forum_attachments", "bad");
    expect(out.ok).toBe(false);
    expect(logPortalNotice).toHaveBeenCalledWith("files: abandoned upload kept as an orphan (error)");
    expect(warn).not.toHaveBeenCalled();
  });
});
