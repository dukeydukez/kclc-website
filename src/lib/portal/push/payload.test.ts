import { describe, expect, expectTypeOf, it } from "vitest";
import {
  PUSH_CATEGORIES,
  buildPayload,
  deliveryOptions,
  type PayloadInput,
  type PayloadKey,
  type PushCategory,
  type PushUserCategory,
  type PushVariant,
} from "./payload";

const ID = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";
const ID2 = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const base = { itemCount: null, badge: 3 } as const;

type Row = [PushCategory, PushVariant, string | null, string, string, string];
const ROWS: Row[] = [
  ["updates", "new", ID, "New update in KCLC Staff", "Open the app to read it.", `/portal/updates#post-${ID}`],
  ["forum_replies", "new", ID, "New reply in a thread you’re in", "Open the app to read it.", `/portal/forum/${ID}`],
  ["event_decisions", "approved", ID, "Your event was approved", "Open the app for the details.", `/portal/calendar/${ID}`],
  ["event_decisions", "declined", ID, "Your event needs a look", "Open the app for the details.", `/portal/calendar/${ID}`],
  ["plan_reviews", "comment", ID, "New comment on your ministry plan", "Open the app to read it.", `/portal/plans/${ID}`],
  ["plan_reviews", "final", ID, "Your ministry plan was marked final", "Open the app for the details.", `/portal/plans/${ID}`],
  ["plan_reviews", "reopened", ID, "Your ministry plan was reopened", "Open the app for the details.", `/portal/plans/${ID}`],
  ["admin_signups", "new", null, "A new staff sign-up is waiting", "Open the app to review it.", "/portal/admin/people"],
  ["birthdays", "new", null, "A staff birthday today", "Open the app to send your wishes.", "/portal"],
  ["test", "new", null, "Alerts are on", "This is the test you asked for.", "/portal/account#alerts"],
];

describe("PUSH_CATEGORIES", () => {
  it("lists the six user categories, never test", () => {
    expect([...PUSH_CATEGORIES]).toEqual([
      "updates",
      "forum_replies",
      "event_decisions",
      "plan_reviews",
      "admin_signups",
      "birthdays",
    ]);
  });
});

describe("buildPayload", () => {
  it.each(ROWS)("%s/%s gives the fixed wording and link", (category, variant, linkId, title, body, url) => {
    const p = buildPayload({ category, variant, linkId, ...base });
    expect(p).toMatchObject({ v: 1, title, body, url, badge: 3 });
  });

  it("words birthdays by count", () => {
    const one = buildPayload({ category: "birthdays", variant: "new", linkId: null, itemCount: 1, badge: 0 });
    const three = buildPayload({ category: "birthdays", variant: "new", linkId: null, itemCount: 3, badge: 0 });
    expect(one.title).toBe("A staff birthday today");
    expect(three.title).toBe("3 staff birthdays today");
  });

  it("keeps every url on /portal with no double slash", () => {
    for (const [category, variant, linkId] of ROWS) {
      const { url } = buildPayload({ category, variant, linkId, ...base });
      expect(url.startsWith("/portal")).toBe(true);
      expect(url.includes("//")).toBe(false);
    }
  });

  it("passes the badge through unchanged", () => {
    expect(buildPayload({ category: "test", variant: "new", linkId: null, itemCount: null, badge: 250 }).badge).toBe(250);
  });

  it("tags forum replies per thread and fixes the other tags", () => {
    const a = buildPayload({ category: "forum_replies", variant: "new", linkId: ID, ...base });
    const b = buildPayload({ category: "forum_replies", variant: "new", linkId: ID2, ...base });
    expect(a.tag).toBe(`forum_replies:${ID}`);
    expect(b.tag).not.toBe(a.tag);
    for (const c of ["birthdays", "test", "admin_signups"] as const) {
      const p = buildPayload({ category: c, variant: "new", linkId: ID, ...base });
      expect(p.tag).toBe(c);
    }
  });

  it("refuses a link id that is not a uuid, so no text can ride in", () => {
    for (const bad of ["../admin", "a//b", "Open the app", "x".repeat(40), ""]) {
      expect(() => buildPayload({ category: "forum_replies", variant: "new", linkId: bad, ...base })).toThrow();
    }
  });

  it("throws on an unknown combination or a missing link id", () => {
    expect(() => buildPayload({ category: "updates", variant: "declined", linkId: ID, ...base })).toThrow();
    expect(() => buildPayload({ category: "forum_replies", variant: "new", linkId: null, ...base })).toThrow();
    expect(() => buildPayload({ category: "test", variant: "final", linkId: null, ...base })).toThrow();
  });

  it("refuses a bad count or badge", () => {
    expect(() => buildPayload({ category: "birthdays", variant: "new", linkId: null, itemCount: 0, badge: 0 })).toThrow();
    expect(() => buildPayload({ category: "test", variant: "new", linkId: null, itemCount: null, badge: -1 })).toThrow();
  });

  it("guard: wording keys are category:variant pairs checked at build time", () => {
    expectTypeOf<"updates:new">().toExtend<PayloadKey>();
    expectTypeOf<"test:new">().toExtend<PayloadKey>();
    // @ts-expect-error a misspelt category is not a key
    const bad: PayloadKey = "update:new";
    // @ts-expect-error an unknown variant is not a key
    const worse: PayloadKey = "updates:old";
    expect([bad, worse]).toHaveLength(2);
  });

  it("guard: PayloadInput has no string field but linkId", () => {
    type StringKeys = {
      [K in keyof PayloadInput]: string extends PayloadInput[K] ? K : never;
    }[keyof PayloadInput];
    expectTypeOf<StringKeys>().toEqualTypeOf<"linkId">();
    expectTypeOf<PayloadInput["category"]>().toEqualTypeOf<PushCategory>();
    expectTypeOf<PushUserCategory>().toExtend<PushCategory>();
  });
});

describe("deliveryOptions", () => {
  it("sets TTL, urgency and topic per category", () => {
    expect(deliveryOptions("updates")).toEqual({ TTL: 86400, urgency: "normal", topic: "updates" });
    expect(deliveryOptions("forum_replies")).toEqual({ TTL: 86400, urgency: "normal", topic: "forum" });
    expect(deliveryOptions("admin_signups")).toEqual({ TTL: 86400, urgency: "normal", topic: "signups" });
    expect(deliveryOptions("birthdays")).toEqual({ TTL: 43200, urgency: "low", topic: "birthdays" });
    expect(deliveryOptions("event_decisions")).toEqual({ TTL: 86400, urgency: "normal" });
    expect(deliveryOptions("plan_reviews")).toEqual({ TTL: 86400, urgency: "normal" });
    expect(deliveryOptions("test")).toEqual({ TTL: 600, urgency: "normal" });
  });

  it("keeps every topic URL-safe and at most 32 characters", () => {
    for (const c of [...PUSH_CATEGORIES, "test"] as const) {
      const { topic } = deliveryOptions(c);
      if (topic !== undefined) expect(topic).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
    }
  });
});
