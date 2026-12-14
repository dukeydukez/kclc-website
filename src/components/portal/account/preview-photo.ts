// Dev preview only: a non-photographic stand-in for a picked photo, so the
// preview can open the crop step without a real face. Brand shapes on a 4:3 canvas.
export async function previewPhoto(): Promise<ImageBitmap | null> {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 1200;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#F5F5F0";
  ctx.fillRect(0, 0, 1600, 1200);
  ctx.fillStyle = "#131537";
  ctx.beginPath();
  ctx.arc(800, 520, 300, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#E8B820";
  ctx.fillRect(0, 900, 1600, 300);
  ctx.fillStyle = "#6B2640";
  ctx.beginPath();
  ctx.moveTo(500, 1200);
  ctx.lineTo(800, 820);
  ctx.lineTo(1100, 1200);
  ctx.fill();
  try {
    return await createImageBitmap(canvas);
  } catch {
    return null;
  }
}
