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

  it("offers Google and Apple or Outlook copies of the event", () => {
    const detail = previewDetail();
    render(<EventDetailView detail={detail} editHref="/portal/calendar/x/edit" />);
    const google = screen.getByRole("link", { name: "Google Calendar (opens in a new tab)" });
    expect(google.getAttribute("href")).toBe(detail.addToCalendar?.googleUrl);
    expect(google.getAttribute("target")).toBe("_blank");
    expect(google.getAttribute("rel")).toBe("noopener noreferrer");
    const file = screen.getByRole("link", { name: "Apple or Outlook (downloads a calendar file)" });
    expect(file.getAttribute("href")).toBe(`/portal/calendar/${detail.id}/ics`);
    expect(file.hasAttribute("download")).toBe(true);
    expect(screen.getByRole("link", { name: "calendar link on your account page" }).getAttribute("href")).toBe("/portal/account#calendar-link");
  });

  it("warns that a proposed event may still be declined, and says nothing once it's confirmed", () => {
    const warning = "This event isn’t approved yet. If it’s declined, delete it from your calendar.";
    render(<EventDetailView detail={{ ...previewDetail(), status: "proposed" }} editHref="/portal/calendar/x/edit" />);
    const shown = screen.getByText(warning);
    // Staff read (and tab to) the warning before they can tap either button.
    const google = screen.getByRole("link", { name: "Google Calendar (opens in a new tab)" });
    expect(shown.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    render(<EventDetailView detail={{ ...previewDetail(), status: "confirmed" }} editHref="/portal/calendar/x/edit" />);
    expect(screen.queryByText(warning)).toBeNull();
  });

  it("tells phone users which button keeps a series, before the buttons", () => {
    render(<EventDetailView detail={{ ...previewDetail(), status: "confirmed", repeat: "Every week until June 30, 2027" }} editHref="/portal/calendar/x/edit" />);
    const phone = screen.getByText("On a phone, tap Apple or Outlook to get every date. Google adds only the first one.");
    const google = screen.getByRole("link", { name: "Google Calendar (opens in a new tab)" });
    expect(phone.compareDocumentPosition(google) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/^Apple or Outlook adds every date in the series\. It’s a copy, so if the event changes, your calendar won’t\./)).toBeTruthy();
    expect(screen.queryByText(/This adds every date/)).toBeNull();
  });

  it("puts the proposed warning first, then the phone line, when an event is both", () => {
    render(<EventDetailView detail={{ ...previewDetail(), status: "proposed", repeat: "Every week until June 30, 2027" }} editHref="/portal/calendar/x/edit" />);
    const proposed = screen.getByText("This event isn’t approved yet. If it’s declined, delete it from your calendar.");
    const phone = screen.getByText("On a phone, tap Apple or Outlook to get every date. Google adds only the first one.");
    expect(proposed.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no phone line on a one-off event", () => {
    render(<EventDetailView detail={{ ...previewDetail(), repeat: null }} editHref="/portal/calendar/x/edit" />);
    expect(screen.queryByText(/On a phone/)).toBeNull();
  });

  it("explains a single event is a copy, in the same words", () => {
    render(<EventDetailView detail={{ ...previewDetail(), repeat: null }} editHref="/portal/calendar/x/edit" />);
    expect(screen.getByText(/^It’s a copy, so if the event changes, your calendar won’t\./)).toBeTruthy();
  });

  it("has no add-to-calendar section when there are no links", () => {
    render(<EventDetailView detail={{ ...previewDetail(), addToCalendar: null }} editHref="/portal/calendar/x/edit" />);
    expect(screen.queryByRole("heading", { name: "Add to your calendar" })).toBeNull();
  });
});
