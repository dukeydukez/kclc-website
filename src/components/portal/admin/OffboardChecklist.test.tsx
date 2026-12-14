// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OffboardSummary } from "@/lib/portal/admin/offboard-checklist";
import { OffboardChecklist } from "./OffboardChecklist";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});

afterEach(cleanup);

const YOUTH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EASTER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const empty: OffboardSummary = {
  successorId: null,
  membershipsRemoved: [],
  ministriesWithoutLead: [],
  eventsReassigned: [],
  eventsUnowned: [],
  alreadySuspended: false,
};
const names = { ministries: { [YOUTH]: "Youth" }, events: { [EASTER]: "Easter rehearsal" } };

describe("OffboardChecklist", () => {
  it("shows “Nothing left to hand over” when there are no ministries or events to fix", () => {
    render(<OffboardChecklist name="Odette Fraser" summary={empty} names={names} banned />);
    expect(screen.getByText("Nothing left to hand over.")).toBeTruthy();
    expect(screen.getByText("Collect any church keys, fobs or access cards.")).toBeTruthy();
    expect(screen.getByText("They’re blocked from signing in.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("links each ministry and event to fix, with 44 px tap targets", () => {
    render(
      <OffboardChecklist
        name="Odette Fraser"
        summary={{ ...empty, ministriesWithoutLead: [YOUTH], eventsUnowned: [EASTER] }}
        names={names}
        banned
      />,
    );
    expect(screen.queryByText("Nothing left to hand over.")).toBeNull();
    const lead = screen.getByRole("link", { name: "Choose a new lead for Youth" });
    expect(lead.getAttribute("href")).toBe(`/portal/admin/ministries#ministry-${YOUTH}`);
    expect(lead.className).toMatch(/\bmin-h-11\b/);
    const owner = screen.getByRole("link", { name: "Give an owner to Easter rehearsal" });
    expect(owner.getAttribute("href")).toBe(`/portal/calendar/${EASTER}`);
  });

  it("puts a failed sign-in block at the top as an alert", () => {
    render(<OffboardChecklist name="Odette Fraser" summary={empty} names={names} banned={false} />);
    expect(screen.getByRole("alert").textContent).toContain("We couldn’t block their sign-in. Select Offboard again to retry.");
  });

  it("shows an unknown sign-in block as an alert too", () => {
    render(<OffboardChecklist name="Odette Fraser" summary={empty} names={names} banned={null} />);
    expect(screen.getByRole("alert").textContent).toContain("Their sign-in may not be blocked yet.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("has no em dash anywhere", () => {
    const { container } = render(
      <OffboardChecklist name="Odette Fraser" summary={{ ...empty, ministriesWithoutLead: [YOUTH] }} names={names} banned={false} />,
    );
    expect(container.textContent).not.toMatch(/\u2014/);
  });
});
