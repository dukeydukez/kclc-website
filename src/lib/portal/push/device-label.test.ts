import { describe, expect, it } from "vitest";
import { deviceLabelFrom } from "./device-label";

describe("deviceLabelFrom", () => {
  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15", "iPhone"],
    ["Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15", "iPad"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126.0 Mobile Safari/537.36", "Android"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15", "Mac"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36", "Windows"],
    ["Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/128.0", "Other"],
    ["", "Other"],
  ])("%s -> %s", (ua, label) => {
    expect(deviceLabelFrom(ua)).toBe(label);
  });
  it("reads null as Other", () => {
    expect(deviceLabelFrom(null)).toBe("Other");
  });
});
