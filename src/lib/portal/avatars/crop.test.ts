import { describe, expect, it } from "vitest";
import { MIN_CROP, clampCrop, initialCrop, moveCrop, zoomCrop } from "./crop";

describe("initialCrop", () => {
  it("is the largest centred square", () => {
    expect(initialCrop(4000, 3000)).toEqual({ x: 500, y: 0, size: 3000 });
    expect(initialCrop(1536, 2048)).toEqual({ x: 0, y: 256, size: 1536 });
    expect(initialCrop(512, 512)).toEqual({ x: 0, y: 0, size: 512 });
  });
});

describe("clampCrop", () => {
  it("pulls a box dragged past the right edge back inside", () => {
    expect(clampCrop({ x: 1500, y: 0, size: 3000 }, 4000, 3000)).toEqual({ x: 1000, y: 0, size: 3000 });
  });

  it("pulls a box dragged past the top left back inside, and shrinks one larger than the short side", () => {
    expect(clampCrop({ x: -40, y: -10, size: 1000 }, 2000, 1500)).toEqual({ x: 0, y: 0, size: 1000 });
    expect(clampCrop({ x: 0, y: 0, size: 5000 }, 2000, 1500)).toEqual({ x: 0, y: 0, size: 1500 });
  });
});

describe("zoomCrop", () => {
  it("zooms around the box centre", () => {
    expect(zoomCrop({ x: 500, y: 0, size: 3000 }, 2, 4000, 3000)).toEqual({ x: 1250, y: 750, size: 1500 });
  });

  it("never goes below 64 source pixels or above the short side", () => {
    expect(MIN_CROP).toBe(64);
    expect(zoomCrop({ x: 0, y: 0, size: 200 }, 100, 4000, 3000).size).toBe(64);
    expect(zoomCrop({ x: 500, y: 0, size: 3000 }, 0.1, 4000, 3000)).toEqual({ x: 500, y: 0, size: 3000 });
    expect(zoomCrop({ x: 0, y: 0, size: 40 }, 1, 50, 40).size).toBe(40);
  });

  it("stays inside the image after zooming out near an edge", () => {
    const out = zoomCrop({ x: 2900, y: 1900, size: 1000 }, 0.5, 4000, 3000);
    expect(out).toEqual({ x: 2000, y: 1000, size: 2000 });
  });
});

describe("moveCrop", () => {
  it("moves by whole source pixels and stays inside", () => {
    expect(moveCrop({ x: 500, y: 0, size: 3000 }, -100.4, 20, 4000, 3000)).toEqual({ x: 400, y: 0, size: 3000 });
    expect(moveCrop({ x: 500, y: 0, size: 3000 }, 9999, 0, 4000, 3000)).toEqual({ x: 1000, y: 0, size: 3000 });
  });
});
