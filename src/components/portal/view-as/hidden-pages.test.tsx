// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PortalViewer } from "@/lib/portal/view-as/viewer";
import { ADMIN_ID, CELINE, CELINE_BANNER } from "./fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

let viewer: PortalViewer | null = null;
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer: async () => viewer }));

// The private sections, as markers: none may render while viewing.
vi.mock("@/components/portal/account/AccountScreen", () => ({
  AccountScreen: () => (
    <>
      <i data-testid="CalendarFeedSection" />
      <i data-testid="PushSettingsSection" />
      <i data-testid="ShowOnlineSwitch" />
    </>
  ),
}));
vi.mock("@/lib/portal/account/load", () => ({ loadAccount: vi.fn(async () => ({ kind: "ok", view: {} })) }));
vi.mock("@/components/portal/TotpSetup", () => ({ TotpSetup: () => <i data-testid="TotpSetup" /> }));
vi.mock("@/components/portal/TotpVerify", () => ({ TotpVerify: () => <i data-testid="TotpVerify" /> }));
vi.mock("@/components/portal/SignOutButton", () => ({ SignOutButton: () => <button type="button">Sign out</button> }));
const rpc = vi.fn(async () => ({ data: [{ status: "approved", church_role: "staff", sensitive_member: false }], error: null }));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: async () => ({ schema: () => ({ rpc }) }) }));

const unlockSensitiveFolder = vi.fn();
vi.mock("@/lib/portal/files/unlock", () => ({ unlockSensitiveFolder, lockSensitiveFolders: vi.fn() }));

const { default: AccountPage } = await import("@/app/portal/account/page");
const { default: SecuritySetupPage } = await import("@/app/portal/security/setup/page");
const { default: SecurityVerifyPage } = await import("@/app/portal/security/verify/page");
const { SensitiveUnlock } = await import("../files/SensitiveUnlock");
const { ViewAsProvider } = await import("./ViewAsContext");

const HIDDEN = "Hidden while viewing as Celine. This is their private account information.";
const PRIVATE = ["CalendarFeedSection", "PushSettingsSection", "ShowOnlineSwitch", "TotpSetup", "TotpVerify"];
const params = { searchParams: Promise.resolve({}) };

const VIEWING: PortalViewer = { uid: CELINE.id, realUid: ADMIN_ID, viewingAs: CELINE };

beforeEach(() => {
  viewer = VIEWING;
});
afterEach(cleanup);

function expectHidden() {
  const notice = document.querySelector("[data-view-as-hidden]");
  expect(notice?.textContent).toBe(HIDDEN);
  for (const id of PRIVATE) expect(screen.queryByTestId(id)).toBeNull();
}

describe("hidden pages show the notice", () => {
  it("account page", async () => {
    render(await AccountPage());
    expectHidden();
  });

  it("security setup page", async () => {
    render(await SecuritySetupPage(params));
    expectHidden();
  });

  it("security verify page", async () => {
    render(await SecurityVerifyPage(params));
    expectHidden();
  });

  it("guard: not viewing, the account page renders its sections", async () => {
    viewer = { uid: ADMIN_ID, realUid: ADMIN_ID, viewingAs: null };
    render(await AccountPage());
    expect(screen.getByTestId("CalendarFeedSection")).toBeTruthy();
    expect(document.querySelector("[data-view-as-hidden]")).toBeNull();
  });
});

const folder = { id: "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f", name: "Altar Call", owner: "Intercession", churchWide: false, access: "This ministry only", sensitive: true };

describe("sensitive folder stays closed while viewing", () => {
  it("the notice renders and the unlock form doesn't", () => {
    render(
      <ViewAsProvider value={CELINE_BANNER}>
        <SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />
      </ViewAsProvider>,
    );
    expect(screen.getByText("This folder is sensitive. Its files stay closed while viewing as Celine.")).toBeTruthy();
    expect(screen.queryByLabelText("6-digit code")).toBeNull();
    expect(screen.queryByRole("button", { name: "Unlock folder" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Set up two-step sign-in" })).toBeNull();
  });

  it("guard: not viewing, the unlock form renders", () => {
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    expect(screen.getByLabelText("6-digit code")).toBeTruthy();
  });
});
