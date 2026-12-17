// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const listFactors = vi.hoisted(() => vi.fn(async () => ({ data: { all: [], totp: [] }, error: null })));
const enroll = vi.hoisted(() => vi.fn(async () => ({ data: { id: "f1", totp: { qr_code: "data:image/svg+xml,x", secret: "ABC" } }, error: null })));
const createClient = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/portal/supabase/browser", () => ({
  createPortalBrowserClient: () => {
    createClient();
    return {
      auth: {
        mfa: { listFactors, unenroll: async () => ({ data: {}, error: null }), enroll },
      },
    };
  },
}));

const { TotpSetup } = await import("./TotpSetup");

afterEach(() => {
  cleanup();
  createClient.mockClear();
  enroll.mockClear();
});

describe("TotpSetup", () => {
  it("says that finishing setup signs out other devices that haven't done this step", async () => {
    render(<TotpSetup next="/portal" showSensitiveWait={false} />);
    expect(await screen.findByText("Finishing setup signs you out on other devices that haven’t done this step.")).toBeTruthy();
  });

  const WAIT = "A new or changed authenticator can’t open sensitive folders until a day after you set it up.";

  it("warns people who can open sensitive folders that a new authenticator waits a day", async () => {
    render(<TotpSetup next="/portal" showSensitiveWait />);
    expect(await screen.findByText(WAIT)).toBeTruthy();
  });

  it("leaves the sensitive-folder line out for everyone else", async () => {
    render(<TotpSetup next="/portal" showSensitiveWait={false} />);
    await screen.findByText("Finishing setup signs you out on other devices that haven’t done this step.");
    expect(screen.queryByText(WAIT)).toBeNull();
  });

  describe("preview (dev only)", () => {
    const preview = { qrCode: "data:image/svg+xml,x", secret: "PREVIEWSECRET" };

    it("shows the ready screen at once and never touches the Supabase client", () => {
      render(<TotpSetup next="/portal" showSensitiveWait preview={preview} />);
      expect(screen.getByText("PREVIEWSECRET")).toBeTruthy();
      expect(screen.getByText(WAIT)).toBeTruthy();
      expect(createClient).not.toHaveBeenCalled();
      expect(enroll).not.toHaveBeenCalled();
    });

    it("Copy setup key is at least 44 by 44 px", () => {
      render(<TotpSetup next="/portal" showSensitiveWait preview={preview} />);
      const cls = screen.getByRole("button", { name: "Copy setup key" }).className;
      expect(cls).toMatch(/\bmin-h-11\b/);
      expect(cls).toMatch(/\bmin-w-11\b/);
    });

    it("leaves the wait line out when it is off", () => {
      render(<TotpSetup next="/portal" showSensitiveWait={false} preview={preview} />);
      expect(screen.queryByText(WAIT)).toBeNull();
    });
  });
});
