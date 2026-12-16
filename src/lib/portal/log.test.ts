import { afterEach, describe, expect, it, vi } from "vitest";
import { errorCode, logPortalFailure, logPortalNotice, logPortalNoticeOnce, resetPortalNoticesForTests } from "./log";

afterEach(() => vi.restoreAllMocks());

describe("portal logger", () => {
  it("logs a failure with only a code, never the error's message", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logPortalFailure("home load", { code: "42501", message: "row for ana@kclc.test" });
    expect(spy).toHaveBeenCalledWith("[portal] home load failed", "42501");
  });

  it("falls back to the error name, then to unknown", () => {
    expect(errorCode(new TypeError("x"))).toBe("TypeError");
    expect(errorCode("boom")).toBe("unknown");
  });

  it("writes notices as warnings under the same prefix", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logPortalNotice("home events hit the cap");
    expect(spy).toHaveBeenCalledWith("[portal] home events hit the cap");
  });

  it("logs a once-notice a single time per process, until reset", () => {
    resetPortalNoticesForTests();
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logPortalNoticeOnce("migration not applied");
    logPortalNoticeOnce("migration not applied");
    logPortalNoticeOnce("another notice");
    expect(spy).toHaveBeenCalledTimes(2);
    resetPortalNoticesForTests();
    logPortalNoticeOnce("migration not applied");
    expect(spy).toHaveBeenCalledTimes(3);
  });
});
