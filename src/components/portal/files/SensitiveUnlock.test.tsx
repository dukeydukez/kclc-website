// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UnlockResult } from "@/lib/portal/files/unlock";

const refresh = vi.fn();
const unlockSensitiveFolder = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/portal/files/unlock", () => ({
  unlockSensitiveFolder: (...a: unknown[]) => unlockSensitiveFolder(...a),
  lockSensitiveFolders: vi.fn(),
}));

const { SensitiveUnlock } = await import("./SensitiveUnlock");

const ID = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const folder = { id: ID, name: "Altar Call", owner: "Intercession", churchWide: false, access: "This ministry only", sensitive: true };

const fail = (reason: Extract<UnlockResult, { ok: false }>["reason"], message: string): UnlockResult => ({ ok: false, reason, message });

beforeEach(() => {
  refresh.mockReset();
  unlockSensitiveFolder.mockReset();
});
afterEach(cleanup);

const typeCode = (code: string) => fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: code } });
const submit = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Unlock folder" }));
  });
};

describe("SensitiveUnlock", () => {
  it("shows the locked copy verbatim with the folder name and the record notice", () => {
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    expect(screen.getByRole("heading", { level: 1, name: "This folder is locked" })).toBeTruthy();
    expect(screen.getByText("Enter the 6-digit code from your authenticator app to open Altar Call for 15 minutes.")).toBeTruthy();
    expect(
      screen.getByText("Each time you try a code, open this folder, open or download a file, or add or delete one, we record your name and the time. Super admins can see that record."),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uses the one-time-code input attributes", () => {
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    const input = screen.getByLabelText("6-digit code");
    expect(input.getAttribute("inputmode")).toBe("numeric");
    expect(input.getAttribute("autocomplete")).toBe("one-time-code");
    expect(input.getAttribute("maxlength")).toBe("6");
  });

  it("unlocks with the code and refreshes the page", async () => {
    unlockSensitiveFolder.mockResolvedValue({ ok: true, until: "2026-12-16T20:42:00Z" });
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("123456");
    await submit();
    expect(unlockSensitiveFolder).toHaveBeenCalledWith({ folderId: ID, code: "123456" });
    expect(refresh).toHaveBeenCalled();
  });

  it("shows a wrong code in an alert and keeps the form", async () => {
    unlockSensitiveFolder.mockResolvedValue(fail("wrong_code", "That code didn’t work. Check your app and try again."));
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("123456");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("That code didn’t work. Check your app and try again.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("asks for six digits before calling the server", async () => {
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("12");
    await submit();
    expect(unlockSensitiveFolder).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Enter the 6-digit code from your authenticator app.");
  });

  it("paused disables the field as well as the button", async () => {
    unlockSensitiveFolder.mockResolvedValue(fail("paused", "Too many tries. Try again after 3:45 p.m."));
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("123456");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe("Too many tries. Try again after 3:45 p.m.");
    expect((screen.getByRole("button", { name: "Unlock folder" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("6-digit code") as HTMLInputElement).disabled).toBe(true);
  });

  it("the paused field looks disabled like the button: grey, not-allowed, and no burgundy border", async () => {
    unlockSensitiveFolder.mockResolvedValue(fail("paused", "Too many tries. Try again after 3:45 p.m."));
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("123456");
    await submit();
    const field = screen.getByLabelText("6-digit code");
    expect(field.className).not.toContain("border-burgundy");
    expect(field.className).toContain("disabled:cursor-not-allowed");
    expect(field.className).toContain("disabled:bg-silver");
    expect(field.className).toContain("disabled:border-line");
  });

  it("the paused button re-enables on its own when the pause ends, without a reload", async () => {
    vi.useFakeTimers();
    try {
      unlockSensitiveFolder.mockResolvedValue(fail("paused", "Too many tries. Try again after 3:45 p.m."));
      render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
      typeCode("123456");
      await submit();
      const button = () => screen.getByRole("button", { name: "Unlock folder" }) as HTMLButtonElement;
      expect(button().disabled).toBe(true);
      act(() => vi.advanceTimersByTime(15 * 60_000 - 1));
      expect(button().disabled).toBe(true);
      act(() => vi.advanceTimersByTime(1));
      expect(button().disabled).toBe(false);
      expect((screen.getByLabelText("6-digit code") as HTMLInputElement).disabled).toBe(false);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(refresh).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a factor_too_new answer shows its message and takes the code form and the code line away", async () => {
    const message =
      "Your two-step sign-in can’t open sensitive folders yet. If you set up or changed your authenticator in the last day, try again tomorrow. If you have more than one authenticator, ask Dwayne to remove the extra one. If you didn’t make a change, tell Dwayne.";
    unlockSensitiveFolder.mockResolvedValue(fail("factor_too_new", message));
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("123456");
    await submit();
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(screen.queryByLabelText("6-digit code")).toBeNull();
    expect(screen.queryByRole("button", { name: "Unlock folder" })).toBeNull();
    expect(screen.queryByText(/Enter the 6-digit code from your authenticator app to open/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Set up two-step sign-in" })).toBeNull();
  });

  it("with no two-step factor, shows the setup link back to this folder and no code input", () => {
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor={false} />);
    expect(screen.getByText("You need two-step sign-in to open this folder.")).toBeTruthy();
    expect(screen.getByText("A new or changed authenticator can’t open sensitive folders until a day after you set it up.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Set up two-step sign-in" });
    expect(link.getAttribute("href")).toBe(`/portal/security/setup?next=%2Fportal%2Ffiles%2F${ID}`);
    expect(screen.queryByLabelText("6-digit code")).toBeNull();
  });

  it("a no_factor answer from the server shows the same setup link", async () => {
    unlockSensitiveFolder.mockResolvedValue(fail("no_factor", "You need two-step sign-in to open this folder."));
    render(<SensitiveUnlock basePath="/portal/files" folder={folder} hasFactor />);
    typeCode("123456");
    await submit();
    expect(screen.getByRole("link", { name: "Set up two-step sign-in" })).toBeTruthy();
  });

  it("the preview shows its state and never calls the action", async () => {
    render(
      <SensitiveUnlock
        basePath="/portal/preview/files"
        folder={folder}
        hasFactor
        preview={fail("wrong_code", "That code didn’t work. Check your app and try again.")}
      />,
    );
    expect(screen.getByRole("alert").textContent).toBe("That code didn’t work. Check your app and try again.");
    typeCode("123456");
    await submit();
    expect(unlockSensitiveFolder).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
