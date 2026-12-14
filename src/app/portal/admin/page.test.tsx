// @vitest-environment jsdom
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const loadQueue = vi.fn();
vi.mock("@/lib/portal/admin/load", () => ({ loadQueue: () => loadQueue() }));
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect:${to}`);
});
vi.mock("next/navigation", () => ({ redirect: (to: string) => redirect(to) }));
vi.mock("@/components/portal/admin/AdminFrame", () => ({
  CONTENT_ADMIN_HOME: "/portal/admin/ministries",
  AdminFrame: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Empty: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));
vi.mock("@/components/portal/admin/ApproveForm", () => ({ ApproveForm: () => null }));

const { default: ApprovalQueuePage } = await import("./page");

const entry = (id: string, fullName: string) => ({
  id,
  fullName,
  email: `${id}@example.org`,
  roleTitle: null,
  requested: [],
  createdAt: "2026-12-14T15:00:00Z",
});

describe("/portal/admin approval queue", () => {
  it("marks each waiting card with the person's id, so one card can be picked out", async () => {
    loadQueue.mockResolvedValue({
      kind: "ok",
      data: { queue: [entry("p-1", "Keisha Campbell-Richards"), entry("p-2", "Andre Whyte")], ministries: [] },
    });
    const { container } = render(await ApprovalQueuePage());
    const cards = container.querySelectorAll("[data-person-id]");
    expect([...cards].map((c) => c.getAttribute("data-person-id"))).toEqual(["p-1", "p-2"]);
    expect(container.querySelector('[data-person-id="p-2"]')?.textContent).toContain("Andre Whyte");
  });

  it("sends a content admin, who can't approve anyone, to Ministries", async () => {
    loadQueue.mockResolvedValue({ kind: "forbidden", superAdmin: false, superOnly: true });
    await expect(ApprovalQueuePage()).rejects.toThrow("redirect:/portal/admin/ministries");
    expect(redirect).toHaveBeenCalledWith("/portal/admin/ministries");
  });

  it("doesn't redirect someone who isn't an admin at all: the frame refuses them", async () => {
    redirect.mockClear();
    loadQueue.mockResolvedValue({ kind: "forbidden" });
    await ApprovalQueuePage();
    expect(redirect).not.toHaveBeenCalled();
  });
});
