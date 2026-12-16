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
    render(<TotpSetup next="/portal" />);
    expect(await screen.findByText("Finishing setup signs you out on other devices that haven’t done this step.")).toBeTruthy();
  });

  it("warns that a new or changed authenticator waits a day before it opens sensitive folders", async () => {
    render(<TotpSetup next="/portal" />);
    expect(
      await screen.findByText("A new or changed authenticator can’t open sensitive folders until a day after you set it up."),
    ).toBeTruthy();
  });
});
