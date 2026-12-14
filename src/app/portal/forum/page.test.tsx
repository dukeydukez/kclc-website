import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/components/portal/seen/MarkSeen", () => ({ MarkSeen: () => null }));
vi.mock("@/components/portal/forum/ForumScreen", () => ({ ForumScreen: () => null }));
vi.mock("@/components/portal/forum/CategoryTabs", () => ({ forumListHref: () => "/portal/forum" }));

const loadForumList = vi.fn();
vi.mock("@/lib/portal/forum/load", () => ({
  loadForumList: (...a: unknown[]) => loadForumList(...a),
  normalizeQuery: (q: string) => (q.trim().length >= 2 ? q.trim() : null),
}));

const { default: ForumPage } = await import("./page");
const { MarkSeen } = await import("@/components/portal/seen/MarkSeen");

function hasMarkSeen(node: ReactElement): boolean {
  const kids = (node.props as { children?: unknown }).children;
  return [kids].flat().some((c) => (c as ReactElement | null)?.type === MarkSeen);
}

async function render(params: Record<string, string>, q: string | null) {
  loadForumList.mockResolvedValue({
    kind: "ok",
    data: { threads: [], category: null, page: 1, hasMore: false, q },
  });
  return (await ForumPage({ searchParams: Promise.resolve(params) })) as ReactElement;
}

describe("forum page seen marker", () => {
  it("marks the forum seen for the unfiltered list", async () => {
    expect(hasMarkSeen(await render({}, null))).toBe(true);
  });

  it("does not mark it seen while a search is active", async () => {
    expect(hasMarkSeen(await render({ q: "word" }, "word"))).toBe(false);
  });
});
