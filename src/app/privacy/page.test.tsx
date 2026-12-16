// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

const { default: PrivacyPage, metadata } = await import("./page");

afterEach(cleanup);

describe("Privacy page", () => {
  it("has its title and description", () => {
    expect(metadata.title).toBe("Privacy | Kingsway Community Life Centre");
    expect(metadata.description).toBeTruthy();
  });

  it("renders the sections in order under one h1", () => {
    render(<PrivacyPage />);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Privacy"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Our promise",
      "What we collect and why",
      "Who we share it with",
      "How long we keep it",
      "Your choices and rights",
      "Contact us",
    ]);
  });

  it("gives the church office address and email, and the date", () => {
    render(<PrivacyPage />);
    const address = document.querySelector("address");
    expect(address?.textContent).toContain("Kingsway Community Life Centre");
    expect(address?.textContent).toContain("73 Alness Street, Unit 3, North York, ON");
    expect(screen.getByRole("link", { name: "admin@kclcministries.org" }).getAttribute("href")).toBe(
      "mailto:admin@kclcministries.org",
    );
    expect(screen.getByText("Last updated: December 16, 2026")).toBeTruthy();
  });

  it("says the contact forms add you to the newsletter only if you tick the box", () => {
    render(<PrivacyPage />);
    const heading = screen.getByRole("heading", { level: 3, name: "Newsletter" });
    const text = heading.nextElementSibling?.textContent ?? "";
    expect(text).toMatch(/only if you tick the box/i);
    expect(text).toMatch(/unsubscribe/i);
    expect(text).not.toMatch(/we also add your email address/i);
  });

  it("says the staff portal keeps a shared birthday and preferred name, and the year only by choice", () => {
    render(<PrivacyPage />);
    const heading = screen.getByRole("heading", { level: 3, name: "The staff portal" });
    expect(heading.nextElementSibling?.textContent).toContain(
      "your birthday (month and day, and the year only if you choose to give it) and the name you like to be called, if you share them",
    );
  });

  it("says birthdays and preferred names can be removed on My account and are cleared on suspension", () => {
    render(<PrivacyPage />);
    expect(document.body.textContent).toContain(
      "You can remove your birthday or preferred name at any time on My account, and we clear them when an account is suspended.",
    );
  });

  it("names the privacy officer by role, with no personal name", () => {
    render(<PrivacyPage />);
    expect(document.body.textContent).toContain(
      "Our privacy officer is the Church Administrator, reachable at admin@kclcministries.org",
    );
  });

  it("says new newsletter subscribers confirm by email", () => {
    render(<PrivacyPage />);
    const text = screen.getByRole("heading", { level: 3, name: "Newsletter" }).nextElementSibling?.textContent ?? "";
    expect(text).toMatch(/confirm/i);
  });

  it("states the retention the portal's cleanup job actually applies", () => {
    render(<PrivacyPage />);
    const list = screen.getByRole("heading", { level: 2, name: "How long we keep it" }).parentElement?.textContent ?? "";
    expect(list).not.toMatch(/past posts and files stay/i);
    expect(list).toMatch(/suspended or declined[^.]*deleted 24 months after[^.]*last activity/i);
    expect(list).toMatch(/forum threads/i);
    expect(list).toMatch(/pinned/i);
    expect(list).toMatch(/events/i);
    expect(list).toMatch(/Word This Week drafts/i);
    expect(list).toMatch(/plan comments/i);
    expect(list).toMatch(/activity records[^.]*24 months/i);
    expect(list).toMatch(/sign-in and form rate-limit records[^.]*one day/i);
    expect(list).toMatch(/announcements and the shared file library[^.]*history/i);
  });

  it("says alerts keep a push address per device and never show what was written", () => {
    render(<PrivacyPage />);
    const heading = screen.getByRole("heading", { level: 3, name: "The staff portal" });
    expect(heading.nextElementSibling?.textContent).toContain(
      "If you turn on alerts, we keep a push address for each device you choose, so we can send the alerts you asked for. Alerts never show what was written, only what kind of thing happened.",
    );
  });

  it("says opening a sensitive folder is recorded, who sees the record and when it's deleted", () => {
    render(<PrivacyPage />);
    const heading = screen.getByRole("heading", { level: 3, name: "The staff portal" });
    expect(heading.nextElementSibling?.textContent).toContain(
      "If you open a sensitive folder in the staff portal, we record your name, what you opened and when. Super admins can see that record, and we delete it after 24 months.",
    );
  });

  it("lists the push services as processors", () => {
    render(<PrivacyPage />);
    const list = screen.getByRole("heading", { level: 2, name: "Who we share it with" }).parentElement?.textContent ?? "";
    expect(list).toContain(
      "Apple, Google, Mozilla and Microsoft push services deliver portal alerts to your device. They see an encrypted message they can\u2019t read.",
    );
  });

  it("says when a device\u2019s alert settings are deleted", () => {
    render(<PrivacyPage />);
    const list = screen.getByRole("heading", { level: 2, name: "How long we keep it" }).parentElement?.textContent ?? "";
    expect(list).toContain(
      "Alert settings for a device are deleted when you turn them off, sign out on that device, or your account is suspended.",
    );
  });

  it("links the Privacy Commissioner of Canada", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("link", { name: "priv.gc.ca" }).getAttribute("href")).toBe("https://www.priv.gc.ca");
  });

  it("uses no em dashes", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.textContent).not.toContain("—");
  });
});
