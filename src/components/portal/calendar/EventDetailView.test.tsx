// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewDetail } from "@/app/portal/preview/calendar/fixtures";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/portal/calendar/actions", () => ({ approveEvent: vi.fn(), declineEvent: vi.fn(), deleteEvent: vi.fn() }));

const { EventDetailView } = await import("./EventDetailView");

afterEach(cleanup);

describe("EventDetailView", () => {
  it("shows an On the website badge and the summary for a confirmed public event", () => {
    const detail = { ...previewDetail(), status: "confirmed" as const, onWebsite: true, visibilityLabel: "Public", publicSummary: "Worship and games." };
    render(<EventDetailView detail={detail} editHref="/portal/calendar/x/edit" />);
    expect(screen.getByText("On the website")).toBeTruthy();
    expect(screen.getByText("Public")).toBeTruthy();
    expect(screen.getByText("Worship and games.")).toBeTruthy();
  });

  it("has no website badge otherwise", () => {
    render(<EventDetailView detail={{ ...previewDetail(), onWebsite: false }} editHref="/portal/calendar/x/edit" />);
    expect(screen.queryByText("On the website")).toBeNull();
  });
});
