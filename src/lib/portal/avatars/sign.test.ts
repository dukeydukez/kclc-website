import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { AVATAR_URL_SECONDS, servedAvatarUrl, shownAvatarPath, signAvatarUrl, signAvatarUrls } = await import("./sign");

type Signed = { path: string | null; signedUrl: string; error: string | null };
const client = (result: { data: Signed[] | null; error: unknown } | (() => never)) => {
  const createSignedUrls = vi.fn(async (_paths: string[], _seconds: number) => (typeof result === "function" ? result() : result));
  const from = vi.fn((_bucket: string) => ({ createSignedUrls }));
  return { supabase: { storage: { from } } as never, from, createSignedUrls };
};
const ok = (paths: string[]) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://x.test/${p}`, error: null })), error: null });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("signAvatarUrls", () => {
  it("makes one one-hour call for distinct paths and maps each path to its link", async () => {
    const c = client(ok(["a/1.webp", "b/2.webp"]));
    const urls = await signAvatarUrls(c.supabase, ["a/1.webp", null, "b/2.webp", "a/1.webp"]);
    expect(AVATAR_URL_SECONDS).toBe(3600);
    expect(c.from).toHaveBeenCalledWith("portal-avatars");
    expect(c.createSignedUrls).toHaveBeenCalledTimes(1);
    expect(c.createSignedUrls).toHaveBeenCalledWith(["a/1.webp", "b/2.webp"], 3600);
    expect(urls).toEqual(new Map([["a/1.webp", "https://x.test/a/1.webp"], ["b/2.webp", "https://x.test/b/2.webp"]]));
  });

  it("makes no call when there are no paths", async () => {
    const c = client(ok([]));
    expect(await signAvatarUrls(c.supabase, [null, null])).toEqual(new Map());
    expect(c.createSignedUrls).not.toHaveBeenCalled();
  });

  it("is an empty Map, logged, when storage refuses or throws", async () => {
    const refused = client({ data: null, error: { name: "StorageError" } });
    expect(await signAvatarUrls(refused.supabase, ["a/1.webp"])).toEqual(new Map());
    const thrown = client(() => {
      throw new Error("network");
    });
    expect(await signAvatarUrls(thrown.supabase, ["a/1.webp"])).toEqual(new Map());
    expect(console.error).toHaveBeenCalledTimes(2);
  });

  it("leaves out a path whose own signature failed", async () => {
    const c = client({ data: [{ path: "a/1.webp", signedUrl: "", error: "Object not found" }, ...ok(["b/2.webp"]).data], error: null });
    expect(await signAvatarUrls(c.supabase, ["a/1.webp", "b/2.webp"])).toEqual(new Map([["b/2.webp", "https://x.test/b/2.webp"]]));
  });
});

describe("signAvatarUrl", () => {
  it("signs one path through the same batch call", async () => {
    const c = client(ok(["p/a.webp"]));
    expect(await signAvatarUrl(c.supabase, "p/a.webp")).toBe("https://x.test/p/a.webp");
    expect(c.createSignedUrls).toHaveBeenCalledWith(["p/a.webp"], 3600);
  });

  it("is null for no picture or a refused signature", async () => {
    const c = client({ data: null, error: { name: "StorageError" } });
    expect(await signAvatarUrl(c.supabase, null)).toBeNull();
    expect(c.createSignedUrls).not.toHaveBeenCalled();
    expect(await signAvatarUrl(c.supabase, "p/a.webp")).toBeNull();
  });
});

describe("shownAvatarPath", () => {
  it("serves only an approved person's picture", () => {
    expect(shownAvatarPath({ status: "approved", avatar_path: "p/a.webp" })).toBe("p/a.webp");
    expect(shownAvatarPath({ status: "suspended", avatar_path: "p/a.webp" })).toBeNull();
    expect(shownAvatarPath({ status: "pending", avatar_path: "p/a.webp" })).toBeNull();
    expect(shownAvatarPath({ status: "approved", avatar_path: null })).toBeNull();
  });
});

describe("servedAvatarUrl", () => {
  const urls = new Map([["p/a.webp", "https://x.test/a"]]);
  it("looks up an approved person's link and is null otherwise", () => {
    expect(servedAvatarUrl({ status: "approved", avatar_path: "p/a.webp" }, urls)).toBe("https://x.test/a");
    expect(servedAvatarUrl({ status: "suspended", avatar_path: "p/a.webp" }, urls)).toBeNull();
    expect(servedAvatarUrl({ status: "approved", avatar_path: "p/missing.webp" }, urls)).toBeNull();
    expect(servedAvatarUrl({ status: "approved", avatar_path: null }, urls)).toBeNull();
  });
});
