// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AccountView } from "@/lib/portal/account/load";

vi.mock("./AvatarEditor", () => ({ AvatarEditor: () => null }));
vi.mock("./ProfileForm", () => ({ ProfileForm: () => null }));
vi.mock("./ShowOnlineSwitch", () => ({ ShowOnlineSwitch: () => null }));
vi.mock("./CalendarFeedSection", () => ({ CalendarFeedSection: () => null }));
vi.mock("../birthdays/AboutYouForm", () => ({ AboutYouForm: () => null }));
vi.mock("../SignOutButton", () => ({ SignOutButton: () => null }));
vi.mock("../auth/fields", () => ({ TextLink: () => null }));
const section = vi.fn((_props: unknown) => <p>alerts body</p>);
vi.mock("../push/PushSettingsSection", () => ({ PushSettingsSection: (props: unknown) => section(props) }));

import { AccountScreen } from "./AccountScreen";

afterEach(() => {
  cleanup();
  section.mockClear();
});

const ALERTS = { kind: "ok" as const, enabled: true, prefs: {} as never, devices: [], isSuperAdmin: false, vapidKey: "k" };

function view(alerts: AccountView["alerts"]): AccountView {
  return {
    email: "",
    churchRole: "staff",
    mfaRequiredFrom: null,
    hasTotp: false,
    avatarUrl: null,
    hasPicture: false,
    showOnline: true,
    profile: { fullName: "Grace", phone: "", roleTitle: "", directoryShowEmail: false, directoryShowPhone: false, emailAnnouncements: true, emailDigest: true },
    feed: { exists: false, ministryIds: [], includeBirthdays: false },
    details: { preferredName: null, month: null, day: null, year: null, answered: true },
    ministries: [],
    alerts,
  };
}

describe("AccountScreen Alerts section", () => {
  it("renders the section at #alerts with the settings when the switch is on", () => {
    render(<AccountScreen loaded={{ kind: "ok", view: view(ALERTS) }} previewAlerts="denied" />);
    expect(screen.getByRole("heading", { name: "Alerts" }).id).toBe("alerts");
    expect(section).toHaveBeenCalledWith({ settings: ALERTS, preview: "denied" });
  });

  it("renders nothing for alerts when the switch is off", () => {
    render(<AccountScreen loaded={{ kind: "ok", view: view({ ...ALERTS, enabled: false }) }} />);
    expect(screen.queryByRole("heading", { name: "Alerts" })).toBeNull();
  });

  it("says so when the settings couldn’t load", () => {
    render(<AccountScreen loaded={{ kind: "ok", view: view(null) }} />);
    expect(screen.getByRole("alert").textContent).toContain("couldn’t load your alert settings");
    expect(section).not.toHaveBeenCalled();
  });
});
