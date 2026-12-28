// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_UNREAD } from "@/lib/portal/seen/sections";

let pathname = "/portal";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("@/lib/portal/shell/actions", () => ({ shellAccess: vi.fn(async () => ({ admin: false, plans: false, unread: NO_UNREAD, me: null, viewAs: null, viewEnded: null })) }));
vi.mock("./PortalShell", () => ({ PortalShell: ({ children }: { children: ReactNode }) => <div data-shell="">{children}</div> }));
vi.mock("./online/OnlineContext", () => ({ OnlineProvider: ({ children }: { children: ReactNode }) => <>{children}</> }));
const actions = vi.hoisted(() => ({
  touchPushDevice: vi.fn(),
  forgetPushDevice: vi.fn(),
  savePushSubscription: vi.fn(),
  loadMyBadge: vi.fn(),
}));
vi.mock("@/lib/portal/push/actions", () => actions);
vi.mock("@/lib/portal/auth/actions", () => ({
  signIn: vi.fn(),
  sendMagicLink: vi.fn(),
  signOut: vi.fn(),
}));

import { SignInCard } from "./auth/SignInCard";
import { PortalFrame } from "./PortalFrame";
import { TEST_ENDPOINT, TEST_KEYS, restorePushBrowser, stubPushBrowser } from "./push/testing";

const VIEWER = { admin: false, plans: false, unread: NO_UNREAD, me: null, viewAs: null, viewEnded: null };
const settle = () => act(async () => new Promise((r) => setTimeout(r, 20)));

beforeEach(() => {
  localStorage.clear();
  for (const fn of Object.values(actions)) fn.mockReset();
  actions.touchPushDevice.mockResolvedValue({ ok: true, owned: true });
  actions.forgetPushDevice.mockResolvedValue({ ok: true });
  actions.loadMyBadge.mockResolvedValue(1);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  restorePushBrowser();
  vi.restoreAllMocks();
});

describe("PortalFrame alert mounts", () => {
  it("mounted on /portal/forum/x with a live subscription whose touch returns owned: false, forgets with the endpoint and keys and unsubscribes", async () => {
    pathname = "/portal/forum/x";
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    const live = env.state.subscription;
    actions.touchPushDevice.mockResolvedValue({ ok: true, owned: false });
    render(<PortalFrame viewer={VIEWER} pushEnabled>page</PortalFrame>);
    await waitFor(() => expect(live?.unsubscribe).toHaveBeenCalled());
    expect(actions.forgetPushDevice).toHaveBeenCalledWith({ endpoint: TEST_ENDPOINT, keys: TEST_KEYS });
    expect(actions.savePushSubscription).not.toHaveBeenCalled();
  });

  it("syncs the badge inside the shell", async () => {
    pathname = "/portal/updates";
    const env = stubPushBrowser();
    render(<PortalFrame viewer={VIEWER} pushEnabled>page</PortalFrame>);
    await waitFor(() => expect(env.setAppBadge).toHaveBeenCalledWith(1));
  });

  it("mounts neither on the bare preview routes", async () => {
    pathname = "/portal/preview";
    stubPushBrowser({ permission: "granted", subscribed: true });
    render(<PortalFrame viewer={VIEWER} pushEnabled>page</PortalFrame>);
    await settle();
    expect(actions.loadMyBadge).not.toHaveBeenCalled();
    expect(actions.touchPushDevice).not.toHaveBeenCalled();
  });

  it("does nothing with the feature off", async () => {
    pathname = "/portal/forum/x";
    stubPushBrowser({ permission: "granted", subscribed: true });
    render(<PortalFrame viewer={VIEWER} pushEnabled={false}>page</PortalFrame>);
    await settle();
    expect(actions.loadMyBadge).not.toHaveBeenCalled();
    expect(actions.touchPushDevice).not.toHaveBeenCalled();
  });

  it("guard: the sign-in page renders no component that unsubscribes", async () => {
    pathname = "/portal/sign-in";
    const env = stubPushBrowser({ permission: "granted", subscribed: true });
    const live = env.state.subscription;
    render(
      <PortalFrame viewer={VIEWER} pushEnabled>
        <SignInCard params={{ idle: "1" }} />
      </PortalFrame>,
    );
    await settle();
    expect(env.getSubscription).not.toHaveBeenCalled();
    expect(live?.unsubscribe).not.toHaveBeenCalled();
    expect(actions.forgetPushDevice).not.toHaveBeenCalled();
  });

  it("wraps the page in the view-as frame only while viewing", async () => {
    pathname = "/portal";
    const { CELINE_BANNER } = await import("./view-as/fixtures");
    const plain = render(<PortalFrame viewer={VIEWER}>page</PortalFrame>);
    expect(plain.container.querySelector("[data-view-as-frame]")).toBeNull();
    plain.unmount();
    const viewing = render(
      <PortalFrame viewer={{ ...VIEWER, viewAs: { ...CELINE_BANNER, expiresAt: new Date(Date.now() + 600_000).toISOString() } }}>page</PortalFrame>,
    );
    const frame = viewing.container.querySelector("[data-view-as-frame]");
    expect(frame?.querySelector("[data-view-as-banner]")).toBeTruthy();
    expect(frame?.textContent).toContain("page");
  });
});
