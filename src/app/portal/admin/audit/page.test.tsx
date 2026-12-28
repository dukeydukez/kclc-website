// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadAudit = vi.fn();
vi.mock("@/lib/portal/admin/load", () => ({ AUDIT_LIMIT: 200, loadAudit: () => loadAudit() }));
vi.mock("@/components/portal/admin/AdminFrame", () => ({
  AdminFrame: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Empty: ({ children }: { children: ReactNode }) => <p>{children}</p>,
}));

const { default: AuditPage } = await import("./page");

afterEach(cleanup);

const row = (id: string, action: string) => ({
  id,
  actor: "Dwayne",
  action,
  target: "Grace Adeyemi",
  detail: {},
  createdAt: "2026-12-16T15:00:00Z",
});

describe("/portal/admin/audit", () => {
  it("labels the birthday and preferred-name actions in plain words", async () => {
    loadAudit.mockResolvedValue({
      kind: "ok",
      data: [row("a-1", "profile.details"), row("a-2", "profile.preferred_name_cleared")],
    });
    render(await AuditPage());
    expect(screen.getByText("Birthday or name updated")).toBeTruthy();
    expect(screen.getByText("Preferred name cleared")).toBeTruthy();
    expect(screen.queryByText("profile.details")).toBeNull();
  });

  it("labels the sensitive folder switch", async () => {
    loadAudit.mockResolvedValue({ kind: "ok", data: [row("a-4", "folder.sensitive")] });
    render(await AuditPage());
    expect(screen.getByText("Sensitive folder switched")).toBeTruthy();
  });

  it("labels the five authenticator alert actions in plain words", async () => {
    loadAudit.mockResolvedValue({
      kind: "ok",
      data: [
        row("m-1", "mfa.factor_added"),
        row("m-2", "mfa.factor_removed"),
        row("m-3", "mfa.factor_unledgered"),
        row("m-4", "mfa.alert_failed"),
        row("m-5", "mfa.alert_undelivered"),
      ],
    });
    render(await AuditPage());
    for (const label of [
      "Authenticator added",
      "Authenticator removed",
      "Unrecorded authenticator found",
      "Authenticator alert failed",
      "Authenticator alert not delivered",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.queryByText(/^mfa\./)).toBeNull();
  });

  it("guard: shows an unknown action as it is written", async () => {
    loadAudit.mockResolvedValue({ kind: "ok", data: [row("a-3", "something.new")] });
    render(await AuditPage());
    expect(screen.getByText("something.new")).toBeTruthy();
  });

  it("labels view-as events", async () => {
    loadAudit.mockResolvedValue({ kind: "ok", data: [row("v-1", "view_as.start"), row("v-2", "view_as.end")] });
    render(await AuditPage());
    expect(screen.getByText("View as started")).toBeTruthy();
    expect(screen.getByText("View as ended")).toBeTruthy();
    expect(screen.queryByText("view_as.start")).toBeNull();
    expect(screen.queryByText("view_as.end")).toBeNull();
  });
});
