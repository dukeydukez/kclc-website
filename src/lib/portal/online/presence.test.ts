import { describe, expect, it } from "vitest";
import { HIDDEN_UNTRACK_MS, ONLINE_PREF_EVENT, ONLINE_TOPIC, onlineIds } from "./presence";

describe("onlineIds", () => {
  it("keeps keys with at least one presence entry and drops the viewer", () => {
    expect(onlineIds({ a: [{}], b: [{}, {}], c: [] }, "a")).toEqual(new Set(["b"]));
  });

  it("is empty when nobody is present", () => {
    expect(onlineIds({}, "a").size).toBe(0);
  });
});

describe("presence constants", () => {
  it("uses one private topic, a 10 minute hidden window and the preference event name", () => {
    expect(ONLINE_TOPIC).toBe("portal:online");
    expect(HIDDEN_UNTRACK_MS).toBe(600_000);
    expect(ONLINE_PREF_EVENT).toBe("portal:online-pref");
  });
});
