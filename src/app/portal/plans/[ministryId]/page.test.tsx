import { describe, expect, it, vi } from "vitest";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
vi.mock("next/navigation", () => ({ notFound, redirect }));
const loadPlanDetail = vi.fn();
vi.mock("@/lib/portal/plans/detail", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/portal/plans/detail")>()),
  loadPlanDetail: (...a: unknown[]) => loadPlanDetail(...a),
}));
vi.mock("server-only", () => ({}));
const PlanEditor = () => null;
const PlanReaderPlaceholder = () => null;
vi.mock("@/components/portal/plans/PlanEditor", () => ({ PlanEditor }));
vi.mock("@/components/portal/plans/PlanReaderPlaceholder", () => ({ PlanReaderPlaceholder }));

const { default: PlanPage } = await import("./page");

const M = "22222222-2222-4222-8222-222222222222";
const props = (mode?: string) => ({
  params: Promise.resolve({ ministryId: M }),
  searchParams: Promise.resolve(mode === undefined ? {} : { mode }),
});

const base = {
  id: "u1",
  canEdit: false,
  canSubmit: false,
  canEnter: false,
  canSubmitAsEntry: false,
  submitsPlan: false,
  needsSecondSignIn: false,
  canReview: false,
  canFinalize: false,
  canReopen: false,
  leadIds: [],
};

function as(viewer: Partial<typeof base>) {
  loadPlanDetail.mockResolvedValue({ kind: "ok", data: { ministryId: M, viewer: { ...base, ...viewer } } });
}

async function view(mode?: string) {
  const el = (await PlanPage(props(mode))) as { type: unknown; props: { entering?: boolean } };
  return { type: el.type === PlanEditor ? "editor" : el.type === PlanReaderPlaceholder ? "reader" : "other", entering: el.props.entering };
}

describe("/portal/plans/[ministryId]", () => {
  it("sends a signed-out person to sign in", async () => {
    loadPlanDetail.mockResolvedValue({ kind: "signed_out" });
    await expect(PlanPage(props())).rejects.toThrow(`NEXT_REDIRECT /portal/sign-in?next=${encodeURIComponent(`/portal/plans/${M}`)}`);
  });

  it("gives an admin at aal2 outside the ministry the reader by default", async () => {
    as({ canEnter: true, canSubmitAsEntry: true, submitsPlan: true, canReview: true });
    expect(await view()).toEqual({ type: "reader", entering: undefined });
  });

  it("gives that admin the editor in entry mode with ?mode=enter", async () => {
    as({ canEnter: true, canSubmitAsEntry: true, submitsPlan: true, canReview: true });
    expect(await view("enter")).toEqual({ type: "editor", entering: true });
  });

  it("ignores ?mode=enter without canEnter", async () => {
    as({ canReview: true, needsSecondSignIn: true });
    expect(await view("enter")).toEqual({ type: "reader", entering: undefined });
    as({ canEdit: true, canSubmit: true, submitsPlan: true });
    expect(await view("enter")).toEqual({ type: "editor", entering: false });
  });

  it("gives a member the editor, as before", async () => {
    as({ canEdit: true });
    expect(await view()).toEqual({ type: "editor", entering: false });
  });
});
