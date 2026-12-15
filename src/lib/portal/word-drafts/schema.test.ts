import { describe, expect, it } from "vitest";
import { normalizeFlags, wordDraftInput } from "./schema";

const draft = {
  kind: "draft",
  serviceDate: "2026-12-13",
  title: "The Word This Week: Illuminate (December 13, 2026)",
  body: "Recap body.",
  summary: "A short summary.",
  flags: ["Check the scripture reference"],
  videoUrl: "https://www.youtube.com/watch?v=abc",
  preacher: "Pastor Example",
};

describe("wordDraftInput", () => {
  it("accepts a valid draft and a valid failure", () => {
    expect(wordDraftInput.safeParse(draft).success).toBe(true);
    expect(wordDraftInput.safeParse({ kind: "failed", serviceDate: "2026-12-13", reason: "No transcript" }).success).toBe(true);
  });
  it("a failure reason is trimmed, not blank and at most 500 characters", () => {
    const failed = (reason: string) => wordDraftInput.safeParse({ kind: "failed", serviceDate: "2026-12-13", reason });
    expect(failed("  No transcript  ")).toMatchObject({ success: true, data: { reason: "No transcript" } });
    expect(failed("").success).toBe(false);
    expect(failed("   ").success).toBe(false);
    expect(failed("x".repeat(500)).success).toBe(true);
    expect(failed(` ${"x".repeat(500)} `).success).toBe(true);
    expect(failed("x".repeat(501)).success).toBe(false);
  });
  it("trims title and body", () => {
    const r = wordDraftInput.parse({ ...draft, title: "  Hello there  ", body: "  hi  " });
    expect(r).toMatchObject({ title: "Hello there", body: "hi" });
  });
  it("rejects over-long fields", () => {
    expect(wordDraftInput.safeParse({ ...draft, title: "x".repeat(121) }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, body: "x".repeat(9001) }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, summary: "x".repeat(601) }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, preacher: "x".repeat(121) }).success).toBe(false);
    expect(wordDraftInput.safeParse({ kind: "failed", serviceDate: "2026-12-13", reason: "x".repeat(501) }).success).toBe(false);
  });
  it("rejects short title and empty body", () => {
    expect(wordDraftInput.safeParse({ ...draft, title: "ab" }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, body: "   " }).success).toBe(false);
  });
  it("accepts only YouTube hosts over https", () => {
    for (const u of ["https://youtube.com/watch?v=1", "https://m.youtube.com/watch?v=1", "https://youtu.be/abc"]) {
      expect(wordDraftInput.safeParse({ ...draft, videoUrl: u }).success).toBe(true);
    }
    for (const u of ["http://youtube.com/x", "https://youtube.com.evil.com/x", "https://evil.com/youtube.com", "https://notyoutube.com/x", "not a url", "https://user@evil.com@youtube.com/"]) {
      expect(wordDraftInput.safeParse({ ...draft, videoUrl: u }).success).toBe(false);
    }
  });
  it("rejects non-dates", () => {
    for (const d of ["2026-02-30", "2026-13-01", "12/13/2026", "2026-12-13T00:00:00Z", "nope"]) {
      expect(wordDraftInput.safeParse({ ...draft, serviceDate: d }).success).toBe(false);
    }
    // A leap day that falls on a Sunday.
    expect(wordDraftInput.safeParse({ ...draft, serviceDate: "2032-02-29" }).success).toBe(true);
  });
  it("a draft must be for a Sunday; a failure report can carry any date", () => {
    for (const d of ["2026-12-14", "2026-12-12", "2028-02-29"]) {
      expect(wordDraftInput.safeParse({ ...draft, serviceDate: d }).success, d).toBe(false);
      expect(wordDraftInput.safeParse({ kind: "failed", serviceDate: d, reason: "x" }).success, d).toBe(true);
    }
    expect(wordDraftInput.safeParse({ ...draft, serviceDate: "2026-12-20" }).success).toBe(true);
  });
  it("limits flags", () => {
    expect(wordDraftInput.safeParse({ ...draft, flags: Array(21).fill("a") }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, flags: ["x".repeat(301)] }).success).toBe(false);
  });
  it("normalizes and caps videoUrl", () => {
    const r = wordDraftInput.parse({ ...draft, videoUrl: " https://youtu.be/x " });
    expect(r).toMatchObject({ videoUrl: "https://youtu.be/x" });
    const long = "https://youtu.be/" + "a".repeat(2040);
    expect(wordDraftInput.safeParse({ ...draft, videoUrl: long }).success).toBe(false);
  });
  it("trims preacher, flags and summary", () => {
    const r = wordDraftInput.parse({ ...draft, preacher: " P ", flags: [" a "], summary: "  s  " });
    expect(r).toMatchObject({ preacher: "P", flags: ["a"], summary: "s" });
    expect(wordDraftInput.safeParse({ ...draft, preacher: "  " }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, flags: ["  "] }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, summary: "" }).success).toBe(true);
  });
});

describe("flags with a quote", () => {
  it("accepts a string or { text, quote? }, trimmed, and stores what was sent", () => {
    const r = wordDraftInput.parse({ ...draft, flags: [" plain ", { text: " Check the name ", quote: " Pastor Dennis " }, { text: "No quote" }] });
    expect(r).toMatchObject({ flags: ["plain", { text: "Check the name", quote: "Pastor Dennis" }, { text: "No quote" }] });
  });
  it("limits text to 300 and quote to 200, and refuses blanks", () => {
    expect(wordDraftInput.safeParse({ ...draft, flags: [{ text: "x".repeat(301) }] }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, flags: [{ text: "a", quote: "x".repeat(201) }] }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, flags: [{ text: "  " }] }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, flags: [{ text: "a", quote: " " }] }).success).toBe(false);
    expect(wordDraftInput.safeParse({ ...draft, flags: [{ text: "a", quote: "b" }] }).success).toBe(true);
  });
});

describe("normalizeFlags", () => {
  it("gives every flag as { text, quote }, from either shape", () => {
    expect(normalizeFlags(["a", { text: "b", quote: "c" }, { text: "d" }])).toEqual([
      { text: "a", quote: null },
      { text: "b", quote: "c" },
      { text: "d", quote: null },
    ]);
  });
  it("drops anything else and reads junk as no flags", () => {
    expect(normalizeFlags(["a", 3, { quote: "x" }, { text: "" }, null])).toEqual([{ text: "a", quote: null }]);
    expect(normalizeFlags("nope")).toEqual([]);
    expect(normalizeFlags(null)).toEqual([]);
  });
});
