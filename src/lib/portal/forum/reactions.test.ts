import { describe, expect, it } from "vitest";
import { HAND_TONES, REACTIONS, reactionInputSchema, summarize, withTone } from "./reactions";

const HEART = "❤️";
const THUMBS = "\u{1F44D}";
const LAUGH = "\u{1F602}";
const MEDIUM = "\u{1F3FD}";
const DARK = "\u{1F3FF}";
const T = "00000000-0000-4000-8000-000000000701";
const R = "00000000-0000-4000-8000-000000000702";

describe("reactions", () => {
  it("is the fixed five, in order, three of them hands", () => {
    expect(REACTIONS.map((r) => r.emoji)).toEqual([HEART, "\u{1F64F}", THUMBS, "\u{1F64C}", LAUGH]);
    expect(REACTIONS.map((r) => r.name)).toEqual(["heart", "praying hands", "thumbs up", "raised hands", "laughing"]);
    expect(REACTIONS.filter((r) => r.hand).map((r) => r.name)).toEqual(["praying hands", "thumbs up", "raised hands"]);
  });

  it("offers six hand colours: default yellow plus the five modifiers", () => {
    expect(HAND_TONES.map((t) => [t.name, t.tone])).toEqual([
      ["Default", null],
      ["Light", "\u{1F3FB}"],
      ["Medium-light", "\u{1F3FC}"],
      ["Medium", "\u{1F3FD}"],
      ["Medium-dark", "\u{1F3FE}"],
      ["Dark", "\u{1F3FF}"],
    ]);
  });

  it("puts a tone on hands only", () => {
    expect(withTone(THUMBS, MEDIUM)).toBe(`${THUMBS}${MEDIUM}`);
    expect(withTone(THUMBS, null)).toBe(THUMBS);
    expect(withTone(HEART, MEDIUM)).toBe(HEART);
    expect(withTone(LAUGH, DARK)).toBe(LAUGH);
  });

  it("counts by base emoji across tones and marks the viewer's own", () => {
    const rows = [
      { emoji: THUMBS, skin_tone: MEDIUM, user_id: "a" },
      { emoji: THUMBS, skin_tone: DARK, user_id: "b" },
      { emoji: THUMBS, skin_tone: null, user_id: "c" },
      { emoji: HEART, skin_tone: null, user_id: "b" },
    ];
    const out = summarize(rows, "a");
    expect(out.map((s) => [s.emoji, s.count, s.mine])).toEqual([
      [HEART, 1, false],
      ["\u{1F64F}", 0, false],
      [THUMBS, 3, true],
      ["\u{1F64C}", 0, false],
      [LAUGH, 0, false],
    ]);
  });

  it("ignores rows with an unknown emoji", () => {
    expect(summarize([{ emoji: "x", skin_tone: null, user_id: "a" }], "a").every((s) => s.count === 0)).toBe(true);
  });
});

describe("reactionInputSchema", () => {
  const ok = (v: unknown) => reactionInputSchema.safeParse(v).success;

  it("takes a thread or a reply, a known emoji and on/off", () => {
    expect(ok({ threadId: T, emoji: HEART, skinTone: null, on: true })).toBe(true);
    expect(ok({ threadId: T, replyId: R, emoji: THUMBS, skinTone: DARK, on: false })).toBe(true);
  });

  it("accepts only the five modifiers as a tone", () => {
    for (const tone of ["\u{1F3FB}", "\u{1F3FC}", MEDIUM, "\u{1F3FE}", DARK]) expect(ok({ threadId: T, emoji: THUMBS, skinTone: tone, on: true })).toBe(true);
    for (const tone of ["\u{1F3FA}", "medium", "", `${MEDIUM}${MEDIUM}`]) expect(ok({ threadId: T, emoji: THUMBS, skinTone: tone, on: true }), tone).toBe(false);
  });

  it("refuses a tone on heart or laughing", () => {
    expect(ok({ threadId: T, emoji: HEART, skinTone: MEDIUM, on: true })).toBe(false);
    expect(ok({ threadId: T, emoji: LAUGH, skinTone: DARK, on: true })).toBe(false);
  });

  it("refuses unknown emoji and bad ids", () => {
    expect(ok({ threadId: T, emoji: "\u{1F525}", skinTone: null, on: true })).toBe(false);
    expect(ok({ threadId: "x", emoji: HEART, skinTone: null, on: true })).toBe(false);
    expect(ok({ threadId: T, replyId: "x", emoji: HEART, skinTone: null, on: true })).toBe(false);
  });
});
