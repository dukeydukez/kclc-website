// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ComponentProps, ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CELINE_BANNER } from "./fixtures";

vi.mock("next/navigation", () => ({
  usePathname: () => "/portal",
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const updateProfile = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/account/actions", () => ({
  updateProfile,
  rotateCalendarFeedToken: vi.fn(),
  setFeedBirthdays: vi.fn(),
  setFeedMinistries: vi.fn(),
  setShowOnline: vi.fn(),
}));
vi.mock("@/lib/portal/push/actions", () => ({ removePushDevice: vi.fn(), sendTestPush: vi.fn(), setPushPref: vi.fn() }));

const { ViewAsProvider } = await import("./ViewAsContext");
const { PushOptInCard } = await import("../push/PushOptInCard");
const { PushSettingsSection } = await import("../push/PushSettingsSection");
const { CalendarFeedSection } = await import("../account/CalendarFeedSection");
const { ShowOnlineSwitch } = await import("../account/ShowOnlineSwitch");
const { ProfileForm } = await import("../account/ProfileForm");

afterEach(cleanup);

const PROFILE = {
  fullName: "Celine Grant",
  phone: "",
  roleTitle: "",
  directoryShowEmail: false,
  directoryShowPhone: false,
  emailAnnouncements: true,
  emailDigest: true,
} as ComponentProps<typeof ProfileForm>["initial"];

// While viewing, these return before reading their props, so none are needed.
function viewing(Component: ComponentType<Record<string, never>>) {
  return render(
    <ViewAsProvider value={CELINE_BANNER}>
      <Component />
    </ViewAsProvider>,
  );
}

describe("private sections while viewing as", () => {
  it("guard: PushOptInCard renders nothing, even in a state that shows it", () => {
    const { container } = render(
      <ViewAsProvider value={CELINE_BANNER}>
        <PushOptInCard enabled vapidKey={null} preview="ready" />
      </ViewAsProvider>,
    );
    expect(container.innerHTML).toBe("");
  });

  it.each([
    ["PushSettingsSection", PushSettingsSection],
    ["CalendarFeedSection", CalendarFeedSection],
    ["ShowOnlineSwitch", ShowOnlineSwitch],
  ] as const)("guard: %s renders nothing", (_name, Component) => {
    const { container } = viewing(Component as unknown as ComponentType<Record<string, never>>);
    expect(container.innerHTML).toBe("");
  });

  it("guard: a form says it is read-only and its save button does nothing", () => {
    const initial = PROFILE;
    render(
      <ViewAsProvider value={CELINE_BANNER}>
        <ProfileForm initial={initial} />
      </ViewAsProvider>,
    );
    expect(screen.getByText("Read-only while viewing as Celine.")).toBeTruthy();
    const form = document.querySelector("form");
    form?.requestSubmit();
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it("ProfileForm's fields and Save are disabled while viewing", () => {
    render(
      <ViewAsProvider value={CELINE_BANNER}>
        <ProfileForm initial={PROFILE} />
      </ViewAsProvider>,
    );
    expect(screen.getByLabelText(/Full name/).matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: /save/i }).matches(":disabled")).toBe(true);
  });
});
