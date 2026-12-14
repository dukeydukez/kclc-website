// Browser-only: decode a picked photo upright and scaled down, then re-encode
// the crop. Drawing to a canvas and encoding again drops every byte of the
// original file's metadata, EXIF and GPS included.
import type { CropBox } from "./crop";
import type { AvatarExt } from "./paths";

export const MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const INPUT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** The longest side kept for cropping, so a 48 MP phone photo can't stall the page. */
export const MAX_DECODE_SIDE = 2048;
export const OUTPUT_SIDE = 512;
const QUALITY = 0.85;

/**
 * The photo as an upright bitmap at most 2048 px on its long side, or null
 * when it isn't JPEG, PNG or WebP, is over 10 MB, or won't decode.
 */
export async function decodeForCrop(file: File): Promise<ImageBitmap | null> {
  if (!(INPUT_TYPES as readonly string[]).includes(file.type) || file.size > MAX_INPUT_BYTES) return null;
  try {
    const full = await createImageBitmap(file, { imageOrientation: "from-image" });
    const long = Math.max(full.width, full.height);
    if (long <= MAX_DECODE_SIDE) return full;
    const scale = MAX_DECODE_SIDE / long;
    try {
      return await createImageBitmap(full, {
        resizeWidth: Math.round(full.width * scale),
        resizeHeight: Math.round(full.height * scale),
        resizeQuality: "high",
      });
    } finally {
      full.close();
    }
  } catch {
    return null;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
}

/** The crop as a 512 × 512 WebP, or JPEG where the browser can't encode WebP. */
export async function encodeAvatar(bitmap: ImageBitmap, box: CropBox): Promise<{ blob: Blob; ext: AvatarExt }> {
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIDE;
  canvas.height = OUTPUT_SIDE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, box.x, box.y, box.size, box.size, 0, 0, OUTPUT_SIDE, OUTPUT_SIDE);
  // A browser without a WebP encoder returns PNG instead (Safari before 17).
  const webp = await toBlob(canvas, "image/webp");
  if (webp?.type === "image/webp") return { blob: webp, ext: "webp" };
  const jpeg = await toBlob(canvas, "image/jpeg");
  if (jpeg?.type !== "image/jpeg") throw new Error("encode failed");
  return { blob: jpeg, ext: "jpg" };
}
