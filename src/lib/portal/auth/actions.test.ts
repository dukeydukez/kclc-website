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

const rpc = vi.fn();
const serverRpc = vi.fn();
const schema = vi.fn(() => ({ rpc }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/supabase/admin", () => ({
  createPortalAdminClient: () => ({ schema }),
}));
vi.mock("@/lib/portal/supabase/server", () => ({
  createPortalServerClient: async () => ({ auth, schema: () => ({ rpc: serverRpc }) }),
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

const { signUp, signIn, sendMagicLink, requestReset, updatePassword, signOut } = await import("./actions");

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
    vi.stubEnv("SUPABASE_SECRET_KEY", "service-secret");
    requestHeaders = new Headers({ "x-forwarded-for": `10.0.0.${++ipCounter}` });
    for (const fn of Object.values(auth)) fn.mockReset();
    cookieSet.mockReset();
    rpc.mockReset();
    rpc.mockResolvedValue({ data: true, error: null });
    schema.mockClear();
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
  describe("durable throttle", () => {
    const TOO_MANY = { ok: false, error: "Too many attempts. Try again in an hour." };
    const UNAVAILABLE = { ok: false, error: "We couldn’t check that just now. Please try again shortly." };
    const cases = [
      { name: "signUp", action: "signup", run: () => signUp(form(signUpFields)), call: auth.signUp },
      { name: "signIn", action: "signin", run: () => signIn(form({ email: "m@example.com", password: "pw" })), call: auth.signInWithPassword },
      { name: "sendMagicLink", action: "magic_link", run: () => sendMagicLink(form({ email: "m@example.com" })), call: auth.signInWithOtp },
      { name: "requestReset", action: "reset", run: () => requestReset(form({ email: "m@example.com" })), call: auth.resetPasswordForEmail },
    ];

    beforeEach(() => {
      auth.signUp.mockResolvedValue({ data: { user: { id: "u1", identities: [{}] } }, error: null });
      auth.signInWithPassword.mockResolvedValue({ data: { user: null }, error: { code: "invalid_credentials" } });
      auth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
      auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    });

    it.each(cases)("$name asks portal.record_auth_attempt with a hashed key, then proceeds", async ({ action, run, call }) => {
      await run();
      expect(schema).toHaveBeenCalledWith("portal");
      expect(rpc).toHaveBeenCalledWith("record_auth_attempt", { p_action: action, p_key_hash: expect.stringMatching(/^[0-9a-f]{64}$/) });
      const args = JSON.stringify(rpc.mock.calls);
      expect(args).not.toContain("m@example.com");
      expect(args).not.toContain("odette@example.com");
      expect(args).not.toContain(`10.0.0.${ipCounter}`);
      expect(call).toHaveBeenCalledTimes(1);
    });

    it.each(cases)("$name refuses when the database says the limit is reached", async ({ run, call }) => {
      rpc.mockResolvedValue({ data: false, error: null });
      expect(await run()).toEqual(TOO_MANY);
      expect(call).not.toHaveBeenCalled();
    });

    it.each(cases)("$name fails closed when the database call errors", async ({ run, call }) => {
      rpc.mockResolvedValue({ data: null, error: { code: "PGRST301", message: "m@example.com 10.0.0.1" } });
      expect(await run()).toEqual(UNAVAILABLE);
      expect(call).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalled();
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("example.com");
    });

    it.each(cases)("$name fails closed when the database call throws", async ({ run, call }) => {
      rpc.mockRejectedValue(new TypeError("fetch failed"));
      expect(await run()).toEqual(UNAVAILABLE);
      expect(call).not.toHaveBeenCalled();
    });

    it("fails closed when the service key is missing", async () => {
      vi.stubEnv("SUPABASE_SECRET_KEY", "");
      expect(await requestReset(form({ email: "m@example.com" }))).toEqual(UNAVAILABLE);
      expect(rpc).not.toHaveBeenCalled();
      expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
    });

    const keysFor = (action: string) =>
      rpc.mock.calls
        .map(([, args]) => args as { p_action: string; p_key_hash: string })
        .filter((args) => args.p_action === action)
        .map((args) => args.p_key_hash);

    it("keys on IP plus normalized email, so case doesn't dodge the limit", async () => {
      await signIn(form({ email: "M@Example.com", password: "pw" }));
      await signIn(form({ email: "m@example.com", password: "pw" }));
      requestHeaders = new Headers({ "x-forwarded-for": "198.51.100.7" });
      await signIn(form({ email: "m@example.com", password: "pw" }));
      await signIn(form({ email: "other@example.com", password: "pw" }));
      const keys = keysFor("signin");
      expect(keys[0]).toBe(keys[1]);
      expect(new Set(keys).size).toBe(3);
    });

    it("also caps sign-ins per IP across every email", async () => {
      await signIn(form({ email: "a@example.com", password: "pw" }));
      await signIn(form({ email: "b@example.com", password: "pw" }));
      const ipKeys = keysFor("signin_ip");
      expect(ipKeys).toHaveLength(2);
      expect(ipKeys[0]).toBe(ipKeys[1]);
      expect(keysFor("signin")).not.toContain(ipKeys[0]);
    });

    it("refuses a sign-in when the per-IP cap is reached, whatever the email", async () => {
      rpc.mockImplementation(async (_fn: string, args: { p_action: string }) => ({
        data: args.p_action !== "signin_ip",
        error: null,
      }));
      expect(await signIn(form({ email: "new@example.com", password: "pw" }))).toEqual(TOO_MANY);
      expect(auth.signInWithPassword).not.toHaveBeenCalled();
    });

    it("checks Turnstile before counting a sign-up, so a failed check doesn't use up the IP's allowance", async () => {
      vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
      const fetchMock = vi.fn(async () => Response.json({ success: false, "error-codes": ["invalid-input-response"] }));
      vi.stubGlobal("fetch", fetchMock);
      try {
        const result = await signUp(form({ ...signUpFields, turnstileToken: "tok" }));
        expect(result).toEqual({ ok: false, error: "The security check didn’t pass. Please try again." });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(rpc).not.toHaveBeenCalled();
        expect(auth.signUp).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("counts a sign-up after Turnstile passes", async () => {
      vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success: true, action: "portal-signup" })));
      try {
        await signUp(form({ ...signUpFields, turnstileToken: "tok" }));
        expect(keysFor("signup")).toHaveLength(1);
        expect(auth.signUp).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("gives each action its own key for the same IP and email", async () => {
      await sendMagicLink(form({ email: "m@example.com" }));
      await requestReset(form({ email: "m@example.com" }));
      const [magic, reset] = rpc.mock.calls.map(([, args]) => (args as { p_key_hash: string }).p_key_hash);
      expect(magic).not.toBe(reset);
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

describe("signOut", () => {
  const ENDPOINT = "https://web.push.apple.com/QGx1";
  const P256DH = "B".repeat(87);
  const AUTH = "a".repeat(22);
  const order: string[] = [];

  beforeEach(() => {
    order.length = 0;
    auth.signOut.mockReset();
    auth.signOut.mockImplementation(async () => {
      order.push("signOut");
      return { error: null };
    });
    serverRpc.mockReset();
    serverRpc.mockImplementation(async (name: string) => {
      order.push(name === "lock_my_session_sensitive_folders" ? "lock" : "forget");
      return { data: null, error: null };
    });
    cookieSet.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const push = (overrides: Record<string, string> = {}) =>
    form({ push_endpoint: ENDPOINT, push_p256dh: P256DH, push_auth: AUTH, ...overrides });

  it("forgets this device's endpoint with both keys before signing out", async () => {
    await expect(signOut(push())).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(serverRpc).toHaveBeenCalledWith("forget_push_endpoint", { p_endpoint: ENDPOINT, p_p256dh: P256DH, p_auth: AUTH });
    expect(order).toEqual(["forget", "lock", "signOut"]);
  });

  it("ends this session's sensitive unlocks before signing out, with or without a form", async () => {
    await expect(signOut()).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(serverRpc).toHaveBeenCalledWith("lock_my_session_sensitive_folders");
    expect(order).toEqual(["lock", "signOut"]);
  });

  it("still signs out when ending the unlocks fails or throws", async () => {
    serverRpc.mockResolvedValueOnce({ data: null, error: { code: "XX000" } });
    await expect(signOut()).rejects.toThrow("REDIRECT:/portal/sign-in");
    serverRpc.mockRejectedValueOnce(new Error("network"));
    await expect(signOut()).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(auth.signOut).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a bad endpoint", { push_endpoint: "https://evil.test/x" }],
    ["a missing key", { push_auth: "" }],
  ])("skips the RPC with %s and still signs out", async (_name, overrides) => {
    await expect(signOut(push(overrides))).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(serverRpc).not.toHaveBeenCalledWith("forget_push_endpoint", expect.anything());
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("signs out with no form at all", async () => {
    await expect(signOut()).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(serverRpc).not.toHaveBeenCalledWith("forget_push_endpoint", expect.anything());
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("still signs out when the forget is refused or throws", async () => {
    serverRpc.mockResolvedValueOnce({ data: null, error: { code: "42501" } });
    await expect(signOut(push())).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    serverRpc.mockRejectedValueOnce(new Error("network"));
    await expect(signOut(push())).rejects.toThrow("REDIRECT:/portal/sign-in");
    expect(auth.signOut).toHaveBeenCalledTimes(2);
  });
});
