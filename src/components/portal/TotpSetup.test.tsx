// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/portal/supabase/browser", () => ({
  createPortalBrowserClient: () => ({
    auth: {
      mfa: {
        listFactors: async () => ({ data: { all: [], totp: [] }, error: null }),
        unenroll: async () => ({ data: {}, error: null }),
        enroll: async () => ({ data: { id: "f1", totp: { qr_code: "data:image/svg+xml,x", secret: "ABC" } }, error: null }),
      },
    },
  }),
}));

const { TotpSetup } = await import("./TotpSetup");

afterEach(cleanup);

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
});
