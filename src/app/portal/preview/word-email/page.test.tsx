import { afterEach, describe, expect, it, vi } from "vitest";

// The Word This Week previews are dev-only: both pages 404 in production before rendering.
class NotFound extends Error {}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFound("notFound");
  },
  usePathname: () => "/portal/preview",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllEnvs());

describe("word draft previews in production", () => {
  it.each([
    ["word-email", () => import("./page")],
    ["forum/drafts", () => import("../forum/drafts/page")],
  ])("%s calls notFound()", { timeout: 30_000 }, async (_name, load) => {
    const mod = (await load()) as { default: (p: unknown) => unknown };
    vi.stubEnv("NODE_ENV", "production");
    await expect(Promise.resolve().then(() => mod.default({ searchParams: Promise.resolve({}) }))).rejects.toBeInstanceOf(NotFound);
  });

  it("renders in development", { timeout: 30_000 }, async () => {
    const mod = (await import("./page")) as { default: () => Promise<unknown> };
    await expect(mod.default()).resolves.toBeTruthy();
  });
});
