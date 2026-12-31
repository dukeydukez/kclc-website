// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/FadeIn", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/PageHero", () => ({ default: () => null }));
vi.mock("@/components/ServiceRequestForm", () => ({ default: () => null }));
vi.mock("@/components/announcements/AnnouncementDeadlineLine", () => ({ default: () => null }));

const { default: ConnectPage } = await import("./page");

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ success: true })));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fillMessage() {
  render(<ConnectPage />);
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Odette Fraser" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "odette@example.com" } });
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Hello." } });
}

async function sentBody(): Promise<Record<string, unknown>> {
  fireEvent.click(screen.getByRole("button", { name: "Send Message" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  return JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body));
}

describe("Connect page message form newsletter opt-in", () => {
  it("shows an unticked newsletter box", () => {
    fillMessage();
    const box = screen.getByRole("checkbox", { name: "Send me the KCLC newsletter" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
  });

  it("sends newsletter: false when the box is left alone", async () => {
    fillMessage();
    expect((await sentBody()).newsletter).toBe(false);
  });

  it("sends newsletter: true when the box is ticked", async () => {
    fillMessage();
    fireEvent.click(screen.getByRole("checkbox", { name: "Send me the KCLC newsletter" }));
    expect((await sentBody()).newsletter).toBe(true);
  });
});

describe("Connect page newsletter consent notice (CASL)", () => {
  it("names the sender, mailing address and contact, says how to unsubscribe, and describes the box", () => {
    render(<ConnectPage />);
    const box = screen.getByRole("checkbox", { name: "Send me the KCLC newsletter" });
    const notice = document.getElementById(box.getAttribute("aria-describedby") ?? "");
    expect(notice?.textContent).toContain("Kingsway Community Life Centre, 73 Alness Street, Unit 3, North York, ON");
    expect(notice?.textContent).toContain("admin@kclcministries.org");
    expect(notice?.textContent).toMatch(/Unsubscribe any time/);
    expect(notice?.textContent).not.toContain("—");
  });
});

describe("Connect page message form screen-reader feedback", () => {
  it("announces a server error as an alert", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "Too many messages. Try again later." }), { status: 429 }));
    fillMessage();
    fireEvent.click(screen.getByRole("button", { name: "Send Message" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Too many messages. Try again later.");
  });

  it("moves focus to the confirmation once the message is sent", async () => {
    fillMessage();
    fireEvent.click(screen.getByRole("button", { name: "Send Message" }));
    const heading = await screen.findByRole("heading", { name: "Message Sent" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});
