import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getPortalViewer = vi.fn();
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer }));

const caller = { supabase: {}, uid: "p" };
const filesCaller = vi.fn();
vi.mock("@/lib/portal/files/session", () => ({ filesCaller, logFilesFailure: vi.fn() }));

const fileLink = vi.fn();
vi.mock("@/lib/portal/files/link", () => ({ fileLink }));

// Neither the service role nor a server action may be reached from this route.
const createPortalAdminClient = vi.fn(() => {
  throw new Error("admin client in the view-as file route");
});
vi.mock("@/lib/portal/supabase/admin", () => ({ createPortalAdminClient }));
const actionCalled = vi.fn();
vi.mock("@/lib/portal/files/actions", () => ({ viewUrl: actionCalled, downloadUrl: actionCalled }));
vi.mock("@/lib/portal/forum/attachments", () => ({ forumAttachmentUrl: actionCalled }));

const { GET } = await import("./route");

const SIGNED = "https://x.supabase.co/storage/v1/object/sign/portal-files/a.pdf?token=t";
const FILE = "22222222-2222-4222-8222-222222222222";
const ADMIN = "11111111-1111-4111-8111-111111111111";
const PERSON = "33333333-3333-4333-8333-333333333333";
const viewing = { uid: PERSON, realUid: ADMIN, viewingAs: { id: PERSON, firstName: "Celine" } };
const call = (query: string) => GET(new Request(`http://localhost/api/portal/view-as/file?${query}`) as never);

beforeEach(() => {
  vi.clearAllMocks();
  getPortalViewer.mockResolvedValue(viewing);
  filesCaller.mockResolvedValue(caller);
  fileLink.mockResolvedValue({ ok: true, url: SIGNED });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/portal/view-as/file", () => {
  it("404 when not viewing", async () => {
    for (const viewer of [null, { uid: ADMIN, realUid: ADMIN, viewingAs: null }]) {
      getPortalViewer.mockResolvedValue(viewer);
      const res = await call(`source=library&id=${FILE}&kind=view`);
      expect(res.status).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(filesCaller).not.toHaveBeenCalled();
    expect(fileLink).not.toHaveBeenCalled();
  });

  it("400 on a bad id or kind", async () => {
    for (const q of [
      "source=library&id=../etc&kind=view",
      `source=library&id=${FILE}&kind=delete`,
      `source=elsewhere&id=${FILE}&kind=view`,
      `id=${FILE}&kind=view`,
    ]) {
      const res = await call(q);
      expect(res.status, q).toBe(400);
    }
    expect(fileLink).not.toHaveBeenCalled();
  });

  it("302 to the signed URL with no-store while viewing", async () => {
    const res = await call(`source=forum&id=${FILE}&kind=download`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(SIGNED);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fileLink).toHaveBeenCalledWith(caller, { source: "forum", id: FILE, kind: "download" }, { viewing: true });
  });

  it("404 with the copy when fileLink refuses", async () => {
    fileLink.mockResolvedValue({ ok: false, error: "This folder is sensitive. Its files stay closed while viewing." });
    const res = await call(`source=library&id=${FILE}&kind=view`);
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "This folder is sensitive. Its files stay closed while viewing." });

    filesCaller.mockResolvedValue(null);
    expect((await call(`source=library&id=${FILE}&kind=view`)).status).toBe(404);

    fileLink.mockRejectedValue(new Error("boom"));
    filesCaller.mockResolvedValue(caller);
    expect((await call(`source=library&id=${FILE}&kind=view`)).status).toBe(404);
  });

  it("never calls a server action or the admin client", async () => {
    await call(`source=library&id=${FILE}&kind=view`);
    await call(`source=forum&id=${FILE}&kind=download`);
    expect(actionCalled).not.toHaveBeenCalled();
    expect(createPortalAdminClient).not.toHaveBeenCalled();
    const src = readFileSync(path.join(__dirname, "route.ts"), "utf8");
    expect(src).not.toMatch(/supabase\/admin|files\/actions|forum\/attachments|createPortalAdminClient/);
  });
});
