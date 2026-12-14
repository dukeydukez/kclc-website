import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

// Fixture preview routes are dev-only: every page must 404 in production
// before it renders anything, whatever the proxy decided.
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

const ROOT = path.resolve(__dirname);

function pages(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return pages(full);
    return name === "page.tsx" ? [full] : [];
  });
}

afterEach(() => vi.unstubAllEnvs());

describe("preview routes in production", () => {
  const files = pages(ROOT);

  it("finds the preview pages", () => {
    expect(files.length).toBeGreaterThanOrEqual(10);
  });

  it.each(files.map((f) => [path.relative(ROOT, f), f]))("%s calls notFound()", async (_name, file) => {
    vi.stubEnv("NODE_ENV", "production");
    const mod = (await import(/* @vite-ignore */ file)) as { default: (p: unknown) => unknown };
    await expect(Promise.resolve().then(() => mod.default({ searchParams: Promise.resolve({}) }))).rejects.toBeInstanceOf(NotFound);
  });
});
