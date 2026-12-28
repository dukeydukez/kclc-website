// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_UNREAD } from "@/lib/portal/seen/sections";
import type { ShellViewer } from "@/lib/portal/shell/nav";
import { CELINE_BANNER } from "./fixtures";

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

const { PortalFrame } = await import("../PortalFrame");
const { MarkSeen } = await import("../seen/MarkSeen");
const { ViewAsProvider } = await import("./ViewAsContext");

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
