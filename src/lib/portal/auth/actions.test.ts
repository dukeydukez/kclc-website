import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = {
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOtp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
};
const cookieSet = vi.fn();
let ipCounter = 0;
let requestHeaders = new Headers();

vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({ auth }),
}));
vi.mock("next/headers", () => ({
  headers: async () => requestHeaders,
  cookies: async () => ({ set: cookieSet }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));

const { signUp, signIn, sendMagicLink, requestReset, updatePassword } = await import("./actions");

function form(values: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const signUpFields = {
  fullName: "Odette Fraser",
  email: "odette@example.com",
  phone: "",
  roleTitle: "Youth Pastor",
  ministries: "Youth, Media",
  password: "a-long-pass",
  turnstileToken: "",
};

describe("portal auth actions", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org/");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    requestHeaders = new Headers({ "x-forwarded-for": `10.0.0.${++ipCounter}` });
    for (const fn of Object.values(auth)) fn.mockReset();
    cookieSet.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("signUp", () => {
    it("passes the trigger's metadata keys and the confirm redirect", async () => {
      auth.signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{}] } }, error: null });
      const result = await signUp(form(signUpFields));
      expect(result.ok).toBe(true);
      expect(auth.signUp).toHaveBeenCalledWith({
        email: "odette@example.com",
        password: "a-long-pass",
        options: {
          emailRedirectTo: "https://kclcministries.org/portal/auth/confirm",
          data: {
            full_name: "Odette Fraser",
            phone: null,
            role_title: "Youth Pastor",
            requested_ministries: ["Youth", "Media"],
          },
        },
      });
    });

    it("gives a duplicate sign-up the same neutral message", async () => {
      auth.signUp.mockResolvedValueOnce({ data: { user: { id: "u1", identities: [{}] } }, error: null });
      const first = await signUp(form(signUpFields));

      // Confirmations on: Supabase returns an obfuscated user with no identities.
      auth.signUp.mockResolvedValueOnce({ data: { user: { id: "fake", identities: [] } }, error: null });
      const obfuscated = await signUp(form(signUpFields));

      // Confirmations off: Supabase returns user_already_exists.
      auth.signUp.mockResolvedValueOnce({
        data: { user: null },
        error: { code: "user_already_exists", message: "User already registered", status: 422 },
      });
      const explicit = await signUp(form(signUpFields));

      expect(first).toEqual({ ok: true, message: expect.stringContaining("Check your email") });
      expect(obfuscated).toEqual(first);
      expect(explicit).toEqual(first);
    });

    it("returns field errors without calling Supabase", async () => {
      const result = await signUp(form({ ...signUpFields, password: "short" }));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.fieldErrors?.password).toBeTruthy();
      expect(auth.signUp).not.toHaveBeenCalled();
    });

    it("allows 5 sign-ups an hour per IP", async () => {
      auth.signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{}] } }, error: null });
      for (let i = 0; i < 5; i += 1) expect((await signUp(form(signUpFields))).ok).toBe(true);
      expect(await signUp(form(signUpFields))).toEqual({
        ok: false,
        error: "Too many attempts. Try again in an hour.",
      });
    });
  });

  describe("signIn", () => {
    it("shows one message for any failed sign-in", async () => {
      auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error: { code: "email_not_confirmed", message: "Email not confirmed", status: 400 },
      });
      const result = await signIn(form({ email: "m@example.com", password: "whatever" }));
      expect(result).toEqual({ ok: false, error: "That email and password don’t match." });
      expect(cookieSet).not.toHaveBeenCalled();
    });

    it("sets trusted mode and redirects to a safe next path", async () => {
      auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "u1" }, session: {} }, error: null });
      await expect(
        signIn(form({ email: "m@example.com", password: "pw", keepSignedIn: "on", next: "/portal/files" })),
      ).rejects.toThrow("REDIRECT:/portal/files");
      expect(cookieSet).toHaveBeenCalledWith("portal_mode", "trusted", expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }));
      expect(cookieSet).toHaveBeenCalledWith("portal_seen", expect.stringMatching(/^\d+$/), expect.any(Object));
    });

    it("uses shared mode by default and ignores an off-site next", async () => {
      auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "u1" }, session: {} }, error: null });
      await expect(
        signIn(form({ email: "m@example.com", password: "pw", next: "https://evil.example" })),
      ).rejects.toThrow("REDIRECT:/portal");
      expect(cookieSet).toHaveBeenCalledWith("portal_mode", "shared", expect.any(Object));
    });

    it("allows 10 attempts an hour per IP plus email", async () => {
      auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: "invalid_credentials" } });
      const attempt = () => signIn(form({ email: "m@example.com", password: "pw" }));
      for (let i = 0; i < 10; i += 1) await attempt();
      expect(await attempt()).toEqual({ ok: false, error: "Too many attempts. Try again in an hour." });
      expect(auth.signInWithPassword).toHaveBeenCalledTimes(10);
    });
  });

  describe("magic link and reset", () => {
    it("never creates users and answers the same either way", async () => {
      auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: null });
      const known = await sendMagicLink(form({ email: "m@example.com" }));
      auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: { code: "otp_disabled", message: "Signups not allowed" } });
      const unknown = await sendMagicLink(form({ email: "nobody@example.com" }));
      expect(unknown).toEqual(known);
      expect(auth.signInWithOtp).toHaveBeenCalledWith(
        expect.objectContaining({ options: expect.objectContaining({ shouldCreateUser: false }) }),
      );
    });

    it("answers a reset request the same whether or not the account exists", async () => {
      auth.resetPasswordForEmail.mockResolvedValueOnce({ data: {}, error: null });
      const known = await requestReset(form({ email: "m@example.com" }));
      auth.resetPasswordForEmail.mockResolvedValueOnce({ data: null, error: { code: "user_not_found" } });
      const unknown = await requestReset(form({ email: "nobody@example.com" }));
      expect(unknown).toEqual(known);
      expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("m@example.com", {
        redirectTo: "https://kclcministries.org/portal/auth/confirm",
      });
    });
  });
  describe("updatePassword", () => {
    const fields = { password: "a-long-pass", confirmPassword: "a-long-pass" };

    it.each(["insufficient_aal", "reauthentication_needed"])(
      "sends %s to the two-step check, then back to reset",
      async (code) => {
        auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
        auth.updateUser.mockResolvedValue({ data: { user: null }, error: { code, message: "raw supabase text" } });
        const result = await updatePassword(form(fields));
        expect(result).toEqual({
          ok: false,
          error: "For your security, verify your two-step code first, then reset your password.",
          link: { href: "/portal/security/verify?next=/portal/reset", label: "Verify my code" },
        });
        expect(JSON.stringify(result)).not.toContain("raw supabase text");
        expect(cookieSet).not.toHaveBeenCalled();
      },
    );
  });
});
