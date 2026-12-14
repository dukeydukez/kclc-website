// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { previewOffboard } from "@/app/portal/preview/admin/offboard/fixtures";
import { OffboardScreen } from "./OffboardScreen";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, ...rest }: { href: string }) => createElement("a", { href, ...rest }) };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/admin/offboard", () => ({ offboardPerson: vi.fn(), retryOffboardBan: vi.fn() }));
// The offboard page also holds the person's picture editor.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/portal/avatars/actions", () => ({}));

afterEach(cleanup);

describe("OffboardScreen", () => {
  it("stamps the checklist in house time style with one full stop", () => {
    render(<OffboardScreen data={previewOffboard("done")} />);
    expect(screen.getByText(/^Offboarded /).textContent).toBe("Offboarded January 4, 2027, 10:00 AM.");
  });

  it("lists upcoming events with house-style times", () => {
    render(<OffboardScreen data={previewOffboard("confirm")} />);
    expect(screen.getByText(/March 25, 2027, 7:00 PM/)).toBeTruthy();
  });
});
