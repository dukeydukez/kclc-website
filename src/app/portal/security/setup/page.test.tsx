// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// my_access() is faked; the page's own decision is what's under test.
let access: { data: unknown; error: { code: string } | null };
const rpc = vi.fn(async () => access);
vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({ schema: () => ({ rpc }) }),
}));
const setupProps = vi.fn();
vi.mock("@/components/portal/TotpSetup", () => ({
  TotpSetup: (props: Record<string, unknown>) => {
    setupProps(props);
    return null;
  },
}));
vi.mock("@/components/portal/AuthCard", () => ({ AuthCard: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/portal/SignOutButton", () => ({ SignOutButton: () => null }));
// Not viewing as anyone; the viewing branch is covered in view-as/hidden-pages.test.tsx.
vi.mock("@/lib/portal/view-as/viewer", () => ({ getPortalViewer: async () => null }));

const { default: SecuritySetupPage } = await import("./page");

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function shown(): Promise<unknown> {
  render(await SecuritySetupPage({ searchParams: Promise.resolve({ next: "/portal/files" }) }));
  return setupProps.mock.calls.at(-1)?.[0];
}

describe("/portal/security/setup", () => {
  it("shows the sensitive-folder wait to a member of a ministry with a sensitive folder", async () => {
    access = { data: [{ status: "approved", church_role: "staff", sensitive_member: true }], error: null };
    expect(await shown()).toEqual({ next: "/portal/files", showSensitiveWait: true });
  });

  it("shows it to a super admin", async () => {
    access = { data: [{ status: "approved", church_role: "super_admin", sensitive_member: false }], error: null };
    expect(await shown()).toMatchObject({ showSensitiveWait: true });
  });

  it("hides it from other staff, and when the access read fails", async () => {
    access = { data: [{ status: "approved", church_role: "leadership", sensitive_member: false }], error: null };
    expect(await shown()).toMatchObject({ showSensitiveWait: false });
    vi.spyOn(console, "error").mockImplementation(() => {});
    access = { data: null, error: { code: "PGRST000" } };
    expect(await shown()).toMatchObject({ showSensitiveWait: false });
  });
});
