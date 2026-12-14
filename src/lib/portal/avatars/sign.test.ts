import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { AVATAR_URL_SECONDS, signAvatarUrl } = await import("./sign");

const client = (result: { data: { signedUrl: string } | null; error: unknown }) => {
  const createSignedUrl = vi.fn(async () => result);
  const from = vi.fn(() => ({ createSignedUrl }));
  return { supabase: { storage: { from } } as never, from, createSignedUrl };
};

describe("signAvatarUrl", () => {
  it("signs a one-hour read link in portal-avatars", async () => {
    const c = client({ data: { signedUrl: "https://x.test/a" }, error: null });
    expect(AVATAR_URL_SECONDS).toBe(3600);
    expect(await signAvatarUrl(c.supabase, "p/a.webp")).toBe("https://x.test/a");
    expect(c.from).toHaveBeenCalledWith("portal-avatars");
    expect(c.createSignedUrl).toHaveBeenCalledWith("p/a.webp", 3600);
  });

  it("is null for no picture or a refused signature", async () => {
    const c = client({ data: null, error: { message: "denied" } });
    expect(await signAvatarUrl(c.supabase, null)).toBeNull();
    expect(c.createSignedUrl).not.toHaveBeenCalled();
    expect(await signAvatarUrl(c.supabase, "p/a.webp")).toBeNull();
  });
});
