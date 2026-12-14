// The square crop, in source-image pixels. Pure, so the editor's drag, zoom and
// arrow-key moves all go through the same bounds.

export type CropBox = { x: number; y: number; size: number };

/** The smallest square, in source pixels, the zoom allows. */
export const MIN_CROP = 64;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** Keeps the square inside the image: never larger than the short side, never past an edge. */
export function clampCrop(box: CropBox, imgW: number, imgH: number): CropBox {
  const size = Math.round(clamp(box.size, 1, Math.min(imgW, imgH)));
  return {
    x: Math.round(clamp(box.x, 0, imgW - size)),
    y: Math.round(clamp(box.y, 0, imgH - size)),
    size,
  };
}

/** The largest centred square. */
export function initialCrop(imgW: number, imgH: number): CropBox {
  const size = Math.min(imgW, imgH);
  return clampCrop({ x: (imgW - size) / 2, y: (imgH - size) / 2, size }, imgW, imgH);
}

/** Zooms by `factor` (2 shows half as much) around the box centre, between 64 px and the short side. */
export function zoomCrop(box: CropBox, factor: number, imgW: number, imgH: number): CropBox {
  const short = Math.min(imgW, imgH);
  const size = clamp(box.size / factor, Math.min(MIN_CROP, short), short);
  const cx = box.x + box.size / 2;
  const cy = box.y + box.size / 2;
  return clampCrop({ x: cx - size / 2, y: cy - size / 2, size }, imgW, imgH);
}

/** Moves the square by (dx, dy) source pixels, staying inside the image. */
export function moveCrop(box: CropBox, dx: number, dy: number, imgW: number, imgH: number): CropBox {
  return clampCrop({ x: box.x + dx, y: box.y + dy, size: box.size }, imgW, imgH);
}
