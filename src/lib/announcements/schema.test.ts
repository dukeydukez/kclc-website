import { describe, expect, it } from "vitest";
import { announcementSchema, blobStoreHost, isAllowedBlobUrl, wordCount } from "./schema";

const file = (over: Record<string, unknown> = {}) => ({
  url: "https://abc123.public.blob.vercel-storage.com/announcements/2026-12-09/flyer-x1.png",
  pathname: "announcements/2026-12-09/flyer-x1.png",
  name: "flyer.png",
  size: 1000,
  contentType: "image/png",
  ...over,
});

const valid = {
  name: "Odette Fraser",
  email: "odette@example.com",
  ministry: "Youth",
  title: "Winter Retreat",
  description: "A weekend away for youth.",
  nextStep: "Register at the link",
  startSunday: "2026-12-20",
  endSunday: "2027-01-03",
  placements: ["screens", "spoken"],
  designChoice: "have",
  designFiles: [file()],
  referenceFiles: [],
  audioChoice: "script",
  script: "Join us for the youth winter retreat this January.",
};

const parse = (over: Record<string, unknown>) => announcementSchema.safeParse({ ...valid, ...over });

describe("announcementSchema", () => {
  it("accepts a complete request", () => {
    expect(parse({}).success).toBe(true);
  });
  it("needs at least one placement", () => {
    expect(parse({ placements: [] }).success).toBe(false);
  });
  it("'have a design' needs a file", () => {
    expect(parse({ designFiles: [] }).success).toBe(false);
  });
  it("'need a design' needs a brief or a reference", () => {
    expect(parse({ designChoice: "need", designFiles: [] }).success).toBe(false);
    expect(parse({ designChoice: "need", designFiles: [], designBrief: "Blue and gold, snowy" }).success).toBe(true);
  });
  it("'write a script' needs a script", () => {
    expect(parse({ script: "" }).success).toBe(false);
  });
  it("caps the script at 150 words (60 seconds)", () => {
    expect(parse({ script: Array(150).fill("word").join(" ") }).success).toBe(true);
    expect(parse({ script: Array(151).fill("word").join(" ") }).success).toBe(false);
  });
  it("'recorded audio' needs a file", () => {
    expect(parse({ audioChoice: "recorded" }).success).toBe(false);
    expect(parse({ audioChoice: "recorded", audioFile: file({ contentType: "audio/mpeg", durationSec: 44 }) }).success).toBe(true);
  });
  it("rejects audio or video longer than 60 seconds", () => {
    expect(parse({ audioChoice: "recorded", audioFile: file({ contentType: "audio/mpeg", durationSec: 75 }) }).success).toBe(false);
    expect(parse({ designFiles: [file({ contentType: "video/mp4", durationSec: 90 })] }).success).toBe(false);
  });
  it("end must be on or after start and within 8 Sundays", () => {
    expect(parse({ endSunday: "2026-12-13" }).success).toBe(false);
    expect(parse({ endSunday: "2027-02-07" }).success).toBe(true);
    expect(parse({ endSunday: "2027-02-14" }).success).toBe(false);
  });
  it("dates must be Sundays", () => {
    expect(parse({ startSunday: "2026-12-21", endSunday: "2026-12-21" }).success).toBe(false);
  });
  it("only accepts https links", () => {
    expect(parse({ link: "javascript:alert(1)" }).success).toBe(false);
    expect(parse({ link: "http://example.com" }).success).toBe(false);
    expect(parse({ link: "https://example.com/register" }).success).toBe(true);
  });
  it("file url must match its pathname", () => {
    expect(parse({ designFiles: [file({ pathname: "announcements/2026-12-09/other.png" })] }).success).toBe(false);
  });
  it("rejects files from other hosts", () => {
    expect(parse({ designFiles: [file({ url: "https://evil.example.com/x.png" })] }).success).toBe(false);
  });
});

describe("helpers", () => {
  it("wordCount ignores extra whitespace", () => {
    expect(wordCount("  one  two\nthree ")).toBe(3);
    expect(wordCount("")).toBe(0);
  });
  it("isAllowedBlobUrl", () => {
    expect(isAllowedBlobUrl("https://abc.public.blob.vercel-storage.com/a.png")).toBe(true);
    expect(isAllowedBlobUrl("http://abc.public.blob.vercel-storage.com/a.png")).toBe(false);
    expect(isAllowedBlobUrl("https://public.blob.vercel-storage.com.evil.com/a.png")).toBe(false);
    expect(isAllowedBlobUrl("not a url")).toBe(false);
  });
});

describe("blobStoreHost", () => {
  it("derives the public host from the read-write token", () => {
    expect(blobStoreHost("vercel_blob_rw_AbC123_secretpart")).toBe("abc123.public.blob.vercel-storage.com");
    expect(blobStoreHost(undefined)).toBeNull();
    expect(blobStoreHost("garbage")).toBeNull();
  });
});
