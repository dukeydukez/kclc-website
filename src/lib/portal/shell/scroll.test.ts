import { describe, expect, it } from "vitest";
import { hasMoreBelow } from "./scroll";

describe("hasMoreBelow", () => {
  it("is false when the box doesn't overflow", () => {
    expect(hasMoreBelow({ scrollHeight: 400, clientHeight: 400, scrollTop: 0 })).toBe(false);
  });
  it("is true while there is content below the fold", () => {
    expect(hasMoreBelow({ scrollHeight: 509, clientHeight: 414, scrollTop: 0 })).toBe(true);
    expect(hasMoreBelow({ scrollHeight: 509, clientHeight: 414, scrollTop: 60 })).toBe(true);
  });
  it("is false once the end is reached, allowing a pixel of rounding", () => {
    expect(hasMoreBelow({ scrollHeight: 509, clientHeight: 414, scrollTop: 95 })).toBe(false);
    expect(hasMoreBelow({ scrollHeight: 509, clientHeight: 414, scrollTop: 94.5 })).toBe(false);
  });
});
