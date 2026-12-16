import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  portalEnv,
  portalSupabaseUrlOrUndefined,
  pushEnabled,
  turnstileSiteKey,
  vapidPublicKey,
  vapidServerConfig,
} from "./env";

const KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "PORTAL_EMAIL_FROM",
  "PORTAL_RESEND_API_KEY",
  "PORTAL_SITE_URL",
];

describe("portalEnv", () => {
  beforeEach(() => {
    for (const k of KEYS) vi.stubEnv(k, "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("throws listing every missing key", () => {
    expect(() => portalEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(() => portalEnv()).toThrow(/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
    expect(() => portalEnv()).toThrow(/PORTAL_EMAIL_FROM/);
    expect(() => portalEnv()).toThrow(/PORTAL_SITE_URL/);
  });

  it("returns values when present", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "pub");
    vi.stubEnv("PORTAL_EMAIL_FROM", "portal@kclcministries.org");
    vi.stubEnv("PORTAL_SITE_URL", "https://kclcministries.org");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sec");
    expect(portalEnv()).toEqual({
      supabaseUrl: "https://x.supabase.co",
      publishableKey: "pub",
      secretKey: "sec",
      emailFrom: "portal@kclcministries.org",
      resendKey: undefined,
      siteUrl: "https://kclcministries.org",
    });
  });
});

describe("portalSupabaseUrlOrUndefined", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns the trimmed URL, or undefined without throwing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", " https://x.supabase.co ");
    expect(portalSupabaseUrlOrUndefined()).toBe("https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    expect(portalSupabaseUrlOrUndefined()).toBeUndefined();
  });
});

describe("turnstileSiteKey", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("returns the public site key, or an empty string when it isn't set", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", " 0x4AAA ");
    expect(turnstileSiteKey()).toBe("0x4AAA");
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    expect(turnstileSiteKey()).toBe("");
  });
});

describe("digest switches", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("digestEnabled is true only for exactly \"true\"", async () => {
    const { digestEnabled } = await import("./env");
    for (const value of ["TRUE", "1", "", " true", "yes"]) {
      vi.stubEnv("PORTAL_DIGEST_ENABLED", value);
      expect(digestEnabled(), value).toBe(false);
    }
    vi.stubEnv("PORTAL_DIGEST_ENABLED", "true");
    expect(digestEnabled()).toBe(true);
  });

  it("cronSecret is null when unset, blank or shorter than 32 characters", async () => {
    const { cronSecret } = await import("./env");
    vi.stubEnv("CRON_SECRET", "");
    expect(cronSecret()).toBeNull();
    vi.stubEnv("CRON_SECRET", "a".repeat(31));
    expect(cronSecret()).toBeNull();
    vi.stubEnv("CRON_SECRET", "b".repeat(32));
    expect(cronSecret()).toBe("b".repeat(32));
  });

  it("digestAlertEmail and digestOnlyTo return a valid email or null, with no default address", async () => {
    const { digestAlertEmail, digestOnlyTo } = await import("./env");
    for (const [name, read] of [
      ["PORTAL_DIGEST_ALERT_EMAIL", digestAlertEmail],
      ["PORTAL_DIGEST_ONLY_TO", digestOnlyTo],
    ] as const) {
      vi.stubEnv(name, "");
      expect(read()).toBeNull();
      vi.stubEnv(name, "not an email");
      expect(read()).toBeNull();
      vi.stubEnv(name, " someone@example.org ");
      expect(read()).toBe("someone@example.org");
    }
  });

  it("wordDraftSecret is null when unset or shorter than 32 characters, and separate from CRON_SECRET", async () => {
    const { wordDraftSecret } = await import("./env");
    vi.stubEnv("CRON_SECRET", "c".repeat(40));
    vi.stubEnv("WORD_DRAFT_SECRET", "");
    expect(wordDraftSecret()).toBeNull();
    vi.stubEnv("WORD_DRAFT_SECRET", "a".repeat(31));
    expect(wordDraftSecret()).toBeNull();
    vi.stubEnv("WORD_DRAFT_SECRET", ` ${"b".repeat(32)} `);
    expect(wordDraftSecret()).toBe("b".repeat(32));
  });

  it("wordDraftSecret is null for whitespace only, and when it equals CRON_SECRET", async () => {
    const { wordDraftSecret } = await import("./env");
    vi.stubEnv("CRON_SECRET", "");
    vi.stubEnv("WORD_DRAFT_SECRET", " ".repeat(40));
    expect(wordDraftSecret()).toBeNull();
    vi.stubEnv("CRON_SECRET", ` ${"k".repeat(40)}`);
    vi.stubEnv("WORD_DRAFT_SECRET", `${"k".repeat(40)} `);
    expect(wordDraftSecret()).toBeNull();
    vi.stubEnv("WORD_DRAFT_SECRET", "e".repeat(32));
    expect(wordDraftSecret()).toBe("e".repeat(32));
  });

  it("wordDraftReviewerEmail is a valid email or null, with no default", async () => {
    const { wordDraftReviewerEmail } = await import("./env");
    vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", "");
    expect(wordDraftReviewerEmail()).toBeNull();
    vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", "not-an-email");
    expect(wordDraftReviewerEmail()).toBeNull();
    vi.stubEnv("WORD_DRAFT_REVIEWER_EMAIL", " pastor@example.org ");
    expect(wordDraftReviewerEmail()).toBe("pastor@example.org");
  });
});

describe("push env", () => {
  const PUSH_KEYS = [
    "PORTAL_PUSH_ENABLED",
    "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
    "VAPID_PRIVATE_KEY",
    "VAPID_SUBJECT",
  ];
  beforeEach(() => {
    for (const k of PUSH_KEYS) vi.stubEnv(k, "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("pushEnabled is true only for the exact string true", () => {
    expect(pushEnabled()).toBe(false);
    for (const v of ["TRUE", "1", "yes", " true", "false"]) {
      vi.stubEnv("PORTAL_PUSH_ENABLED", v);
      expect(pushEnabled()).toBe(false);
    }
    vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
    expect(pushEnabled()).toBe(true);
  });

  it("vapidPublicKey is the trimmed key or null", () => {
    expect(vapidPublicKey()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "  pubkey  ");
    expect(vapidPublicKey()).toBe("pubkey");
  });

  it("vapidServerConfig needs all three and a real subject", () => {
    expect(vapidServerConfig()).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    expect(vapidServerConfig()).toBeNull();
    vi.stubEnv("VAPID_SUBJECT", "mailto:admin@kclcministries.org");
    expect(vapidServerConfig()).toEqual({ subject: "mailto:admin@kclcministries.org", publicKey: "pub", privateKey: "priv" });
    vi.stubEnv("VAPID_SUBJECT", "https://kclcministries.org");
    expect(vapidServerConfig()?.subject).toBe("https://kclcministries.org");
  });

  it("vapidServerConfig reads the scheme in any case", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    for (const subject of ["MAILTO:admin@kclcministries.org", "Mailto:admin@kclcministries.org", "HTTPS://kclcministries.org"]) {
      vi.stubEnv("VAPID_SUBJECT", subject);
      expect(vapidServerConfig()?.subject, subject).toBe(subject);
    }
  });

  it("vapidServerConfig refuses a localhost, malformed or incomplete setup", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    for (const subject of [
      "mailto:me@localhost",
      "https://localhost:3000",
      "admin@kclcministries.org",
      "http://kclcministries.org",
      "mailto:",
      "mailto:admin",
      "mailto:@kclcministries.org",
      "mailto:admin@",
      "https://",
    ]) {
      vi.stubEnv("VAPID_SUBJECT", subject);
      expect(vapidServerConfig()).toBeNull();
    }
    vi.stubEnv("VAPID_SUBJECT", "mailto:admin@kclcministries.org");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect(vapidServerConfig()).toBeNull();
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    expect(vapidServerConfig()).toBeNull();
  });
});
