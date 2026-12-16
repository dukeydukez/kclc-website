import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const after = vi.fn();
vi.mock("next/server", () => ({ after }));
const drainPushOutbox = vi.fn(async () => ({ claimed: 0, sent: 0, retried: 0, dead: 0, released: 0, skippedRows: 0, skipped: null }));
vi.mock("./drain", () => ({ drainPushOutbox }));

const { nudgePushDrain } = await import("./nudge");

beforeEach(() => {
  vi.stubEnv("PORTAL_PUSH_ENABLED", "true");
  after.mockReset();
  drainPushOutbox.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("nudgePushDrain", () => {
  it("schedules a short drain with after() when alerts are on", async () => {
    nudgePushDrain();
    expect(after).toHaveBeenCalledTimes(1);
    expect(drainPushOutbox).not.toHaveBeenCalled();
    const task = after.mock.calls[0]?.[0] as () => Promise<unknown>;
    await task();
    expect(drainPushOutbox).toHaveBeenCalledWith({ budgetMs: 8000 });
  });

  it("does nothing when alerts are off", () => {
    vi.stubEnv("PORTAL_PUSH_ENABLED", "");
    nudgePushDrain();
    expect(after).not.toHaveBeenCalled();
  });

  it("logs a throw from after() (outside a request) and never throws itself", () => {
    after.mockImplementation(() => {
      throw new Error("after was called outside a request scope");
    });
    expect(() => nudgePushDrain()).not.toThrow();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("push nudge"), expect.any(String));
  });

  it("the scheduled task never rejects, even if the drain does", async () => {
    drainPushOutbox.mockRejectedValueOnce(new Error("boom"));
    nudgePushDrain();
    const task = after.mock.calls[0]?.[0] as () => Promise<unknown>;
    await expect(task()).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});
