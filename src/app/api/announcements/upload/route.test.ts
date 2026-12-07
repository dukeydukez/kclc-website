import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { issueUploadPass } from "@/lib/announcements/upload-pass";

const { POST } = await import("./route");

let ip = 0;
const tokenRequest = (clientPayload: string | null) =>
  POST(
    new Request("http://localhost/api/announcements/upload", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.2.0.${++ip}` },
      body: JSON.stringify({
        type: "blob.generate-client-token",
        payload: { pathname: "announcements/2026-12-09/flyer.png", clientPayload, multipart: false },
      }),
    }),
  );

beforeEach(() => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_teststore_secretpart");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/announcements/upload (token request)", () => {
  it("issues an upload token with a valid pass", async () => {
    const res = await tokenRequest(issueUploadPass("secret"));
    expect(res.status).toBe(200);
    expect((await res.json()).clientToken).toMatch(/^vercel_blob_client_/);
  });

  it("refuses without a pass", async () => {
    expect((await tokenRequest(null)).status).toBe(403);
  });

  it("refuses a forged pass", async () => {
    expect((await tokenRequest(issueUploadPass("wrong-secret"))).status).toBe(403);
  });

  it("refuses an expired pass", async () => {
    expect((await tokenRequest(issueUploadPass("secret", Date.now() - 31 * 60 * 1000))).status).toBe(403);
  });

  it("needs no pass when Turnstile isn't configured", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect((await tokenRequest(null)).status).toBe(200);
  });
});
