// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewDigest } from "@/app/portal/preview/admin/digest/fixtures";
import { DigestPreview } from "./DigestPreview";
import { PRIMARY } from "./format";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/admin/digest-actions", () => ({ sendDigestNow: vi.fn() }));

afterEach(cleanup);

const BASE = "/portal/admin/digest";

describe("DigestPreview", () => {
  it("shows the email in a sandboxed frame, with its subject, and a navy 44px send button", () => {
    render(<DigestPreview model={previewDigest("send", false)} basePath={BASE} />);
    const frame = screen.getByTitle("Digest email preview") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("Hi Keisha,");
    expect(screen.getByText(/This week at Kingsway: /)).toBeTruthy();
    const send = screen.getByRole("button", { name: "Send this week’s digest" });
    expect(send.className).toBe(PRIMARY);
  });

  it("toggles between the leadership and staff views with ?as=staff", () => {
    render(<DigestPreview model={previewDigest("send", true)} basePath={BASE} />);
    expect(screen.getByRole("link", { name: "As leadership see it" }).getAttribute("href")).toBe(BASE);
    const staff = screen.getByRole("link", { name: "As staff see it" });
    expect(staff.getAttribute("href")).toBe(`${BASE}?as=staff`);
    expect(staff.getAttribute("aria-current")).toBe("page");
  });

  it("replaces the control with a line when the digest is off", () => {
    render(<DigestPreview model={previewDigest("off", false)} basePath={BASE} />);
    expect(screen.getByText("The digest is switched off.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("has no send control once this week has gone out, or before two-step sign-in", () => {
    render(<DigestPreview model={previewDigest("done", false)} basePath={BASE} />);
    expect(screen.getByText(/This week’s digest went out/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    render(<DigestPreview model={previewDigest("aal1", false)} basePath={BASE} />);
    expect(screen.getByText(/two-step sign-in/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("warns above the send button when a run started this week and didn't finish", () => {
    const line = "A run started this week and didn’t finish. Check the audit log or your inbox before sending again.";
    render(<DigestPreview model={previewDigest("unfinished", false)} basePath={BASE} />);
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send this week’s digest" })).toBeTruthy();
    cleanup();
    render(<DigestPreview model={previewDigest("send", false)} basePath={BASE} />);
    expect(screen.queryByText(line)).toBeNull();
  });

  it("shows the test-mode banner with the one address", () => {
    render(<DigestPreview model={previewDigest("test", false)} basePath={BASE} />);
    expect(screen.getByText("Test mode: digest goes only to dwayne@example.org.")).toBeTruthy();
  });

  it("shows the test-mode banner and the unfinished-run warning together for ?state=test-unfinished", () => {
    render(<DigestPreview model={previewDigest("test-unfinished", false)} basePath={BASE} />);
    expect(screen.getByText("Test mode: digest goes only to dwayne@example.org.")).toBeTruthy();
    expect(screen.getByText("A run started this week and didn’t finish. Check the audit log or your inbox before sending again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send this week’s digest" })).toBeTruthy();
  });

  it("says so when this view of the week is empty", () => {
    render(<DigestPreview model={previewDigest("empty", true)} basePath={BASE} />);
    expect(screen.queryByTitle("Digest email preview")).toBeNull();
    expect(screen.getByText(/Nothing to send/)).toBeTruthy();
  });
});
