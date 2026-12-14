// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_INPUT_BYTES, decodeForCrop, encodeAvatar } from "./encode";

type FakeBitmap = { width: number; height: number; close: ReturnType<typeof vi.fn> };
const bitmap = (width: number, height: number): FakeBitmap => ({ width, height, close: vi.fn() });
const file = (type: string, size = 1000) => {
  const f = new File(["x"], "photo", { type });
  Object.defineProperty(f, "size", { value: size });
  return f;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("decodeForCrop", () => {
  it("returns null for a type it doesn't accept, without decoding", async () => {
    const create = vi.fn();
    vi.stubGlobal("createImageBitmap", create);
    expect(await decodeForCrop(file("application/pdf"))).toBeNull();
    expect(await decodeForCrop(file("image/heic"))).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("returns null for an image over 10 MB, without decoding", async () => {
    const create = vi.fn();
    vi.stubGlobal("createImageBitmap", create);
    expect(MAX_INPUT_BYTES).toBe(10 * 1024 * 1024);
    expect(await decodeForCrop(file("image/jpeg", MAX_INPUT_BYTES + 1))).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it("returns null when the browser can't decode it", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new DOMException("bad", "InvalidStateError"))));
    expect(await decodeForCrop(file("image/jpeg"))).toBeNull();
  });

  it("decodes upright and keeps a small image as it is", async () => {
    const small = bitmap(1200, 900);
    const create = vi.fn(async () => small);
    vi.stubGlobal("createImageBitmap", create);
    const f = file("image/png");
    expect(await decodeForCrop(f)).toBe(small);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(f, { imageOrientation: "from-image" });
  });

  it("retries without options when the browser rejects them (older WebKit), and when it returns nothing", async () => {
    const f = file("image/jpeg");
    const plain = bitmap(1200, 900);
    const rejects = vi.fn(async (_src: unknown, opts?: unknown) => {
      if (opts) throw new TypeError("options not supported");
      return plain;
    });
    vi.stubGlobal("createImageBitmap", rejects);
    expect(await decodeForCrop(f)).toBe(plain);
    expect(rejects.mock.calls).toEqual([[f, { imageOrientation: "from-image" }], [f]]);

    const empty = vi.fn(async (_src: unknown, opts?: unknown) => (opts ? null : plain));
    vi.stubGlobal("createImageBitmap", empty);
    expect(await decodeForCrop(f)).toBe(plain);
    expect(empty).toHaveBeenCalledTimes(2);
  });

  it("returns null when the retry without options fails too", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new TypeError("no"))));
    expect(await decodeForCrop(file("image/jpeg"))).toBeNull();
  });

  it("scales an 8000 × 6000 source to 2048 × 1536 on a canvas and frees the full-size decode", async () => {
    const full = bitmap(8000, 6000);
    const scaled = bitmap(2048, 1536);
    const drawImage = vi.fn();
    const canvas = { width: 0, height: 0, getContext: vi.fn(() => ({ drawImage, imageSmoothingQuality: "low" })) };
    const real = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas" ? canvas : real(tag)) as typeof document.createElement);
    const create = vi.fn(async (src: unknown, _opts?: unknown) => (src === canvas ? scaled : full));
    vi.stubGlobal("createImageBitmap", create);
    const f = file("image/webp");
    expect(await decodeForCrop(f)).toBe(scaled);
    expect(create.mock.calls[0]).toEqual([f, { imageOrientation: "from-image" }]);
    expect(create.mock.calls[1]).toEqual([canvas]);
    expect([canvas.width, canvas.height]).toEqual([2048, 1536]);
    expect(drawImage).toHaveBeenCalledWith(full, 0, 0, 2048, 1536);
    expect(full.close).toHaveBeenCalled();
  });

  it("returns null and frees the decode when the downscale canvas can't draw", async () => {
    const full = bitmap(8000, 6000);
    const canvas = { width: 0, height: 0, getContext: vi.fn(() => null) };
    const real = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas" ? canvas : real(tag)) as typeof document.createElement);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => full));
    expect(await decodeForCrop(file("image/jpeg"))).toBeNull();
    expect(full.close).toHaveBeenCalled();
  });
});

describe("encodeAvatar", () => {
  function fakeCanvas(types: string[]) {
    const drawImage = vi.fn();
    const ctx = { drawImage, imageSmoothingEnabled: false, imageSmoothingQuality: "low" };
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ctx),
      toBlob: vi.fn((done: (b: Blob | null) => void, type: string, quality: number) => {
        const out = types.shift() ?? type;
        done(new Blob(["img"], { type: out }));
        return quality;
      }),
    };
    const real = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas" ? canvas : real(tag)) as typeof document.createElement);
    return { canvas, drawImage };
  }

  it("draws the crop onto a 512 × 512 canvas and encodes WebP at 0.85", async () => {
    const { canvas, drawImage } = fakeCanvas(["image/webp"]);
    const src = bitmap(4000, 3000);
    const out = await encodeAvatar(src as unknown as ImageBitmap, { x: 500, y: 0, size: 3000 });
    expect(canvas.width).toBe(512);
    expect(canvas.height).toBe(512);
    expect(drawImage).toHaveBeenCalledWith(src, 500, 0, 3000, 3000, 0, 0, 512, 512);
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/webp", 0.85);
    expect(out.ext).toBe("webp");
    expect(out.blob.type).toBe("image/webp");
  });

  it("falls back to JPEG 0.85 when toBlob yields PNG (no WebP encoder)", async () => {
    const { canvas } = fakeCanvas(["image/png", "image/jpeg"]);
    const out = await encodeAvatar(bitmap(600, 600) as unknown as ImageBitmap, { x: 0, y: 0, size: 600 });
    expect(canvas.toBlob).toHaveBeenLastCalledWith(expect.any(Function), "image/jpeg", 0.85);
    expect(out.ext).toBe("jpg");
    expect(out.blob.type).toBe("image/jpeg");
  });
});
