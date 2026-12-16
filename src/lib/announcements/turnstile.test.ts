import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "./turnstile";

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

describe("verifyTurnstile", () => {
  it("is skipped when no secret is configured", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect(await verifyTurnstile("tok", "1.2.3.4", "announcement")).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails without a token", async () => {
    expect(await verifyTurnstile(undefined, "1.2.3.4", "announcement")).toBe("fail");
    expect(await verifyTurnstile("", "1.2.3.4", "announcement")).toBe("fail");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes a good token and sends secret, token and IP", async () => {
    reply({ success: true, action: "announcement" });
    expect(await verifyTurnstile("tok", "1.2.3.4", "announcement")).toBe("pass");
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toEqual({ secret: "secret", response: "tok", remoteip: "1.2.3.4" });
  });

  it("leaves remoteip out for an IPv6 /64 key or an unknown IP", async () => {
    reply({ success: true, action: "announcement" });
    await verifyTurnstile("tok", "2001:db8:0:0::/64", "announcement");
    await verifyTurnstile("tok", "unknown", "announcement");
    for (const call of fetchMock.mock.calls) expect(JSON.parse(call[1].body)).not.toHaveProperty("remoteip");
  });

  it("fails a token minted for another action", async () => {
    reply({ success: true, action: "contact" });
    expect(await verifyTurnstile("tok", "1.2.3.4", "announcement")).toBe("fail");
  });

  it("fails a bot or a spent token", async () => {
    reply({ success: false, "error-codes": ["timeout-or-duplicate"] });
    expect(await verifyTurnstile("tok", "1.2.3.4", "announcement")).toBe("fail");
  });

  it("is unavailable when Cloudflare errors or is unreachable", async () => {
    reply({ success: false, "error-codes": ["internal-error"] });
    expect(await verifyTurnstile("tok", "unknown", "announcement")).toBe("unavailable");
    reply({}, 503);
    expect(await verifyTurnstile("tok", "unknown", "announcement")).toBe("unavailable");
    fetchMock.mockRejectedValueOnce(new Error("network"));
    expect(await verifyTurnstile("tok", "unknown", "announcement")).toBe("unavailable");
  });

  it("is unavailable when the secret itself is rejected", async () => {
    reply({ success: false, "error-codes": ["invalid-input-secret"] });
    expect(await verifyTurnstile("tok", "1.2.3.4", "announcement")).toBe("unavailable");
  });
});
