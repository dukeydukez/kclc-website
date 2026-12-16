// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RegisterWorker } from "./RegisterWorker";

const register = vi.fn();

function setSupport(on: boolean) {
  if (on) Object.defineProperty(navigator, "serviceWorker", { value: { register }, configurable: true });
  else Reflect.deleteProperty(navigator, "serviceWorker");
}

afterEach(() => {
  register.mockReset();
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.restoreAllMocks();
});

describe("RegisterWorker", () => {
  it("registers the worker at /portal when enabled", () => {
    register.mockResolvedValue({});
    setSupport(true);
    render(<RegisterWorker enabled />);
    expect(register).toHaveBeenCalledWith("/portal-sw.js", { scope: "/portal", updateViaCache: "none" });
  });

  it("does nothing when disabled", () => {
    setSupport(true);
    render(<RegisterWorker enabled={false} />);
    expect(register).not.toHaveBeenCalled();
  });

  it("does nothing when service workers are unsupported", () => {
    setSupport(false);
    expect(() => render(<RegisterWorker enabled />)).not.toThrow();
    expect(register).not.toHaveBeenCalled();
  });

  it("reports a failed registration without throwing or logging to console.log", async () => {
    register.mockRejectedValue(new Error("boom"));
    setSupport(true);
    const log = vi.spyOn(console, "log");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<RegisterWorker enabled />);
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(log).not.toHaveBeenCalled();
  });

  it("never asks for notification permission", () => {
    const requestPermission = vi.fn();
    vi.stubGlobal("Notification", { requestPermission, permission: "default" });
    register.mockResolvedValue({});
    setSupport(true);
    render(<RegisterWorker enabled />);
    expect(requestPermission).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
