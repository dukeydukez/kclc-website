import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidUploadPass } from "@/lib/announcements/upload-pass";

const verify = vi.fn();
vi.mock("@/lib/announcements/turnstile", () => ({ verifyTurnstile: (...a: unknown[]) => verify(...a) }));
const { POST } = await import("./route");

let ip = 0;
const lastIp = () => `10.1.0.${ip}`;
const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/announcements/verify", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.1.0.${++ip}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  verify.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/announcements/verify", () => {
  it("issues a valid upload pass to a person", async () => {
    verify.mockResolvedValue("pass");
    const res = await post({ token: "tok" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.required).toBe(true);
    expect(isValidUploadPass(json.pass, "secret", lastIp())).toBe(true);
    expect(verify).toHaveBeenCalledWith("tok", expect.any(String), "announcement");
  });

  it("refuses a bot", async () => {
    verify.mockResolvedValue("fail");
    const res = await post({ token: "tok" });
    expect(res.status).toBe(403);
    expect((await res.json()).pass).toBeUndefined();
  });

  it("still issues a pass when Cloudflare is down, so members aren't blocked", async () => {
    verify.mockResolvedValue("unavailable");
    const json = await (await post({ token: "tok" })).json();
    expect(isValidUploadPass(json.pass, "secret", lastIp())).toBe(true);
  });

  it("says no pass is needed when Turnstile isn't configured", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    verify.mockResolvedValue("skipped");
    const json = await (await post({ token: "tok" })).json();
    expect(json).toEqual({ required: false });
  });

  it("signs with UPLOAD_PASS_SECRET when it's set", async () => {
    vi.stubEnv("UPLOAD_PASS_SECRET", "pass-secret");
    verify.mockResolvedValue("pass");
    const json = await (await post({ token: "tok" })).json();
    expect(isValidUploadPass(json.pass, "pass-secret", lastIp())).toBe(true);
    expect(isValidUploadPass(json.pass, "secret", lastIp())).toBe(false);
  });

  it("rejects a body that isn't JSON", async () => {
    expect((await post("not json")).status).toBe(400);
  });
});
