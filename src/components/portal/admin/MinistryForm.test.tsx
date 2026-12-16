// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/portal/admin/content-actions", () => ({ createMinistry: vi.fn(), updateMinistry: vi.fn() }));
const setMinistryWritesPlan = vi.fn(async (_id: string, on: boolean) => ({
  ok: true as const,
  message: on ? "This ministry now writes a 2027 plan." : "This ministry no longer writes a 2027 plan.",
}));
vi.mock("@/lib/portal/admin/actions", () => ({
  setMinistryWritesPlan: (id: string, on: boolean) => setMinistryWritesPlan(id, on),
  setPlanApprover: vi.fn(),
}));

const { MinistryForm } = await import("./MinistryForm");

const YOUTH = "22222222-2222-4222-8222-222222222222";
const MINISTRY = { id: YOUTH, slug: "youth", name: "Youth", description: null, sortOrder: 1, archived: false, writesPlan: false, sensitive: false, members: [] };

afterEach(cleanup);

describe("MinistryForm: Writes a 2027 plan", () => {
  it("shows the switch on an existing ministry, set from writes_plan", () => {
    render(<MinistryForm ministry={{ ...MINISTRY, writesPlan: true }} />);
    expect(screen.getByRole("switch", { name: "Writes a 2027 plan" }).getAttribute("aria-checked")).toBe("true");
  });

  it("has no switch on the add form", () => {
    render(<MinistryForm />);
    expect(screen.queryByRole("switch", { name: "Writes a 2027 plan" })).toBeNull();
  });

  it("saves through setMinistryWritesPlan as soon as it's flipped", async () => {
    render(<MinistryForm ministry={MINISTRY} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Writes a 2027 plan" }));
    });
    expect(setMinistryWritesPlan).toHaveBeenCalledWith(YOUTH, true);
    expect(screen.getByRole("switch", { name: "Writes a 2027 plan" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("This ministry now writes a 2027 plan.")).toBeTruthy();
  });
});
