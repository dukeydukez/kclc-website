// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_UNREAD } from "@/lib/portal/seen/sections";
import type { ShellViewer } from "@/lib/portal/shell/nav";
import { CELINE_BANNER } from "./fixtures";
import { FakeChannel, restoreBroadcastChannel, stubBroadcastChannel } from "./testing";

let pathname = "/portal";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const shellAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/shell/actions", () => ({ shellAccess }));
const markSeen = vi.hoisted(() => vi.fn());
vi.mock("@/lib/portal/seen/actions", () => ({ markSeen }));
vi.mock("@/lib/portal/push/badge", () => ({ applyBadge: vi.fn(async () => {}) }));

const onlineMe = vi.hoisted(() => vi.fn());
vi.mock("../online/OnlineContext", () => ({
  OnlineProvider: ({ me, children }: { me: unknown; children: ReactNode }) => {
    onlineMe(me);
    return <>{children}</>;
  },
}));
vi.mock("../PortalShell", () => ({ PortalShell: ({ children }: { children: ReactNode }) => <div data-shell="">{children}</div> }));
vi.mock("../push/BadgeSync", () => ({ BadgeSync: () => <i data-testid="badge-sync" /> }));
vi.mock("../push/PushDeviceCheck", () => ({ PushDeviceCheck: () => <i data-testid="push-device-check" /> }));
vi.mock("../push/RegisterWorker", () => ({ RegisterWorker: () => null }));
const reloadPage = vi.hoisted(() => vi.fn());
vi.mock("./reload", () => ({ reloadPage }));

const { PortalFrame } = await import("../PortalFrame");
const { MarkSeen } = await import("../seen/MarkSeen");
const { ViewAsProvider } = await import("./ViewAsContext");
const { VIEW_AS_CHANNEL } = await import("./broadcast");

const ME = { id: "u1", showOnline: true };
const BASE: ShellViewer = { admin: true, plans: false, unread: NO_UNREAD, me: ME, viewAs: null, viewEnded: null };
const VIEWING: ShellViewer = { ...BASE, viewAs: CELINE_BANNER };

const settle = () => act(async () => new Promise((r) => setTimeout(r, 10)));

function navigateTwice(viewer: ShellViewer) {
  pathname = "/portal";
  const view = render(<PortalFrame viewer={viewer} pushEnabled>page</PortalFrame>);
  pathname = "/portal/forum";
  view.rerender(<PortalFrame viewer={viewer} pushEnabled>page</PortalFrame>);
  pathname = "/portal/files";
  view.rerender(<PortalFrame viewer={viewer} pushEnabled>page</PortalFrame>);
  return view;
}

beforeEach(() => {
  shellAccess.mockReset();
  shellAccess.mockResolvedValue(BASE);
  markSeen.mockReset();
  markSeen.mockResolvedValue({ ok: true, badge: null });
  onlineMe.mockReset();
  reloadPage.mockReset();
});
afterEach(cleanup);

describe("while viewing as someone", () => {
  it("PortalFrame while viewing never calls shellAccess", async () => {
    navigateTwice(VIEWING);
    await settle();
    expect(shellAccess).not.toHaveBeenCalled();
  });

  it("never tracks presence", async () => {
    navigateTwice(VIEWING);
    await settle();
    expect(onlineMe).toHaveBeenCalled();
    for (const [me] of onlineMe.mock.calls) expect(me).toBeNull();
  });

  it("renders no BadgeSync or PushDeviceCheck", async () => {
    const view = navigateTwice(VIEWING);
    await settle();
    expect(view.queryByTestId("badge-sync")).toBeNull();
    expect(view.queryByTestId("push-device-check")).toBeNull();
  });

  it("MarkSeen while viewing calls no action", async () => {
    render(
      <ViewAsProvider value={CELINE_BANNER}>
        <MarkSeen section="forum" />
      </ViewAsProvider>,
    );
    await settle();
    expect(markSeen).not.toHaveBeenCalled();
  });
});

describe("not viewing", () => {
  it("guard: not viewing, all four still run", async () => {
    const view = navigateTwice(BASE);
    render(<MarkSeen section="forum" />);
    await settle();
    expect(shellAccess).toHaveBeenCalled();
    expect(onlineMe).toHaveBeenCalledWith(ME);
    expect(view.getByTestId("badge-sync")).toBeTruthy();
    expect(view.getByTestId("push-device-check")).toBeTruthy();
    expect(markSeen).toHaveBeenCalledWith("forum");
  });
});

describe("a tab that missed the start or end of a view", () => {
  it("reloads when the server refuses the shell refresh (a view started in another tab)", async () => {
    shellAccess.mockRejectedValue(new Error("403"));
    navigateTwice(BASE);
    await settle();
    expect(shellAccess).toHaveBeenCalled();
    expect(reloadPage).toHaveBeenCalled();
  });

  it("reloads when the shell refresh says a view is now running", async () => {
    shellAccess.mockResolvedValue(VIEWING);
    navigateTwice(BASE);
    await settle();
    expect(reloadPage).toHaveBeenCalled();
  });

  it("a viewing tab reloads on navigation once the view has expired", async () => {
    const expired: ShellViewer = { ...VIEWING, viewAs: { ...CELINE_BANNER, expiresAt: new Date(Date.now() - 1000).toISOString() } };
    navigateTwice(expired);
    await settle();
    expect(shellAccess).not.toHaveBeenCalled();
    expect(reloadPage).toHaveBeenCalled();
  });

  it("guard: a live view and an ordinary refresh never reload", async () => {
    const live: ShellViewer = { ...VIEWING, viewAs: { ...CELINE_BANNER, expiresAt: new Date(Date.now() + 600_000).toISOString() } };
    navigateTwice(live);
    cleanup();
    navigateTwice(BASE);
    await settle();
    expect(reloadPage).not.toHaveBeenCalled();
  });
});

describe("another tab starts or ends a view", () => {
  beforeEach(stubBroadcastChannel);
  afterEach(restoreBroadcastChannel);

  it("receiving a start from another tab reloads this one", () => {
    render(<PortalFrame viewer={BASE}>page</PortalFrame>);
    FakeChannel.fromAnotherTab(VIEW_AS_CHANNEL, "started");
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("receiving an exit from another tab reloads a viewing tab", () => {
    const live: ShellViewer = { ...VIEWING, viewAs: { ...CELINE_BANNER, expiresAt: new Date(Date.now() + 600_000).toISOString() } };
    render(<PortalFrame viewer={live}>page</PortalFrame>);
    FakeChannel.fromAnotherTab(VIEW_AS_CHANNEL, "ended");
    expect(reloadPage).toHaveBeenCalledTimes(1);
  });

  it("stops listening once unmounted", () => {
    const view = render(<PortalFrame viewer={BASE}>page</PortalFrame>);
    view.unmount();
    FakeChannel.fromAnotherTab(VIEW_AS_CHANNEL, "ended");
    expect(reloadPage).not.toHaveBeenCalled();
  });
});

describe("the banner and the expiry notice in the frame", () => {
  const live: ShellViewer = { ...VIEWING, viewAs: { ...CELINE_BANNER, expiresAt: new Date(Date.now() + 600_000).toISOString() } };

  it("puts the banner above the shell while viewing, never inside it", () => {
    pathname = "/portal";
    const { container } = render(<PortalFrame viewer={live}>page</PortalFrame>);
    const bar = container.querySelector("[data-view-as-banner]");
    const shell = container.querySelector("[data-shell]");
    expect(bar).toBeTruthy();
    expect(shell?.contains(bar as Node)).toBe(false);
    expect(bar?.compareDocumentPosition(shell as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("shows the banner on a page outside the shell too", () => {
    pathname = "/portal/security";
    const { container } = render(<PortalFrame viewer={live}>page</PortalFrame>);
    expect(container.querySelector("[data-view-as-banner]")).toBeTruthy();
  });

  it("guard: no banner when not viewing", () => {
    pathname = "/portal";
    const { container } = render(<PortalFrame viewer={BASE}>page</PortalFrame>);
    expect(container.querySelector("[data-view-as-banner]")).toBeNull();
  });

  it("shows the expiry notice on a bare page too, where an expiry reload can land", () => {
    pathname = "/portal/security";
    const view = render(<PortalFrame viewer={{ ...BASE, viewEnded: "expired" }}>page</PortalFrame>);
    expect(view.getAllByText("View as ended after 30 minutes.")).toHaveLength(1);
  });

  it("shows the expiry notice once on the load where the view ran out", () => {
    pathname = "/portal";
    const view = render(<PortalFrame viewer={{ ...BASE, viewEnded: "expired" }}>page</PortalFrame>);
    expect(view.getAllByText("View as ended after 30 minutes.")).toHaveLength(1);
  });
});
