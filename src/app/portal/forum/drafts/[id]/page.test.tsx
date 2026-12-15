import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound(), unstable_rethrow: () => {} }));
vi.mock("@/components/portal/forum/WordDraftReview", () => ({ WordDraftReview: () => null }));

const ID = "55555555-5555-4555-8555-555555555555";
const row = {
  id: ID,
  service_date: "2026-12-13",
  title: "Walking in the light",
  body: "Body",
  flags: [],
  video_url: null,
  preacher: null,
  status: "draft",
  thread_id: null,
};
let caller: { admin: boolean; aal2: boolean } | null = null;
const from = vi.fn(() => {
  const chain: Record<string, unknown> = {};
  for (const op of ["select", "eq", "maybeSingle"]) chain[op] = () => chain;
  chain.then = (resolve: (r: unknown) => void) => resolve({ data: row, error: null });
  return chain;
});
vi.mock("@/lib/portal/forum/session", () => ({
  forumCaller: async () => (caller ? { ...caller, uid: "u", leadership: true, superAdmin: false, supabase: { from } } : null),
}));

const { default: DraftPage } = await import("./page");
const { WordDraftReview } = await import("@/components/portal/forum/WordDraftReview");

const open = (id = ID) => DraftPage({ params: Promise.resolve({ id }) });

beforeEach(() => {
  notFound.mockClear();
  from.mockClear();
});

describe("word draft review page", () => {
  it.each([
    ["staff", { admin: false, aal2: false }],
    ["an admin at aal1", { admin: true, aal2: false }],
    ["a signed-out caller", null],
  ])("calls notFound() for %s", async (_who, who) => {
    caller = who;
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });

  it("calls notFound() for a bad id", async () => {
    caller = { admin: true, aal2: true };
    await expect(open("nope")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shows the review screen to an admin at aal2", async () => {
    caller = { admin: true, aal2: true };
    const page = (await open()) as ReactElement<{ draft: { id: string } }>;
    expect(page.type).toBe(WordDraftReview);
    expect(page.props.draft.id).toBe(ID);
  });
});
