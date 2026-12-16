// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MinistryEntry } from "@/lib/portal/admin/load";

vi.mock("@/lib/portal/admin/content-actions", () => ({ addMinistryMember: vi.fn(), removeMinistryMember: vi.fn() }));

const { MinistryMembers } = await import("./MinistryMembers");

afterEach(cleanup);

const ministry = (sensitive: boolean): MinistryEntry => ({
  id: "m1",
  slug: "intercession",
  name: "Intercession",
  description: null,
  sortOrder: 1,
  archived: false,
  writesPlan: true,
  sensitive,
  members: [{ profileId: "p1", fullName: "Odette Fraser", role: "lead" }],
});
const people = [{ id: "p2", name: "Bo Chen" }];
const NOTICE = "Only a super admin can change who’s on this ministry.";

describe("MinistryMembers on a sensitive ministry", () => {
  it("hides every control from a content admin and shows the notice, keeping the member list", () => {
    render(<MinistryMembers ministry={ministry(true)} people={people} superAdmin={false} />);
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(screen.getByText("Odette Fraser")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save member" })).toBeNull();
    expect(screen.queryByLabelText("Add or change a member")).toBeNull();
  });

  it("guard: keeps the controls for a super admin", () => {
    render(<MinistryMembers ministry={ministry(true)} people={people} superAdmin />);
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByRole("button", { name: "Save member" })).toBeTruthy();
  });

  it("guard: keeps the controls for a content admin on a normal ministry", () => {
    render(<MinistryMembers ministry={ministry(false)} people={people} superAdmin={false} />);
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByRole("button", { name: "Save member" })).toBeTruthy();
  });
});
