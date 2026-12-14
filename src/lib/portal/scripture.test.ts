import { describe, expect, it } from "vitest";
import { bindScripture } from "./scripture";

const NB = " ";

describe("bindScripture", () => {
  it("binds the book, chapter:verse and (KJV) into one unbreakable run", () => {
    expect(bindScripture("now it shall spring forth.” Isaiah 43:19 (KJV)")).toBe(`now it shall spring forth.” Isaiah${NB}43:19${NB}(KJV)`);
  });

  it("handles numbered and multi-word books, ranges and references mid-sentence", () => {
    expect(bindScripture("Read 1 John 4:7-8 and Song of Solomon 2:4 today.")).toBe(
      `Read 1${NB}John${NB}4:7-8 and Song${NB}of${NB}Solomon${NB}2:4 today.`,
    );
    expect(bindScripture("Psalm 23:1, then Habakkuk 2:2 (KJV).")).toBe(`Psalm${NB}23:1, then Habakkuk${NB}2:2${NB}(KJV).`);
  });

  it("leaves times, dates and ordinary words alone", () => {
    const text = "Sunday 9:45 AM, doors at 10:00, March 15 at 7 PM.";
    expect(bindScripture(text)).toBe(text);
  });
});
