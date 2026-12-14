"use client";

// The crop step: a square stage you drag (pointer) or nudge (arrow keys, 8 px,
// or 32 px with Shift), and a zoom slider. Hand-rolled on a canvas, no crop
// dependency. Built on the native <dialog> like the Contact dialog: focus moves
// to the photo on open, Escape closes it, and the editor returns focus.
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useId, useRef } from "react";
import { type CropBox, MIN_CROP, moveCrop, zoomCrop } from "@/lib/portal/avatars/crop";
import { Alert, Button } from "../ui";

/** The stage's CSS size when the browser can't measure it yet. */
const STAGE = 320;
const STEP = 8;
const BIG_STEP = 32;
const MAX_ZOOM = 4;
/** Navy at 55% over the corners, so the circle the picture shows in stands out. */
const SHADE = "rgba(19, 21, 55, 0.55)";
const GOLD = "#E8B820";

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type Props = {
  bitmap: ImageBitmap | null;
  box: CropBox;
  onBox: (box: CropBox) => void;
  title: string;
  error: string | null;
  busy: boolean;
  onSave: () => void;
  onClose: () => void;
};

function draw(canvas: HTMLCanvasElement, bitmap: ImageBitmap, box: CropBox) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const side = canvas.width;
  ctx.clearRect(0, 0, side, side);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, box.x, box.y, box.size, box.size, 0, 0, side, side);
  ctx.beginPath();
  ctx.rect(0, 0, side, side);
  ctx.arc(side / 2, side / 2, side / 2 - 1, 0, Math.PI * 2);
  ctx.fillStyle = SHADE;
  ctx.fill("evenodd");
  ctx.beginPath();
  ctx.arc(side / 2, side / 2, side / 2 - 1, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = GOLD;
  ctx.stroke();
}

export function AvatarCropDialog({ bitmap, box, onBox, title, error, busy, onSave, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const ids = useId();
  const open = bitmap !== null;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      stage.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !bitmap) return;
    const side = Math.round(STAGE * Math.min(window.devicePixelRatio || 1, 2));
    if (el.width !== side) el.width = el.height = side;
    draw(el, bitmap, box);
  }, [bitmap, box]);

  if (!bitmap) return <dialog ref={ref} aria-labelledby={`${ids}-title`} onClose={onClose} className="hidden" />;

  const short = Math.min(bitmap.width, bitmap.height);
  const zoom = short / box.size;
  const maxZoom = Math.max(1, Math.min(MAX_ZOOM, short / Math.min(MIN_CROP, short)));
  /** Source pixels per CSS pixel on the stage. */
  const scale = () => box.size / (stage.current?.getBoundingClientRect().width || STAGE);
  // Moving the photo by (dx, dy) on screen moves the crop the other way.
  const nudge = (dx: number, dy: number) => onBox(moveCrop(box, -dx * scale(), -dy * scale(), bitmap.width, bitmap.height));

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const dir = ARROWS[e.key];
    if (!dir) return;
    e.preventDefault();
    const step = e.shiftKey ? BIG_STEP : STEP;
    nudge(dir[0] * step, dir[1] * step);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const last = drag.current;
    if (!last || last.id !== e.pointerId) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    nudge(e.clientX - last.x, e.clientY - last.y);
  }

  const endDrag = () => {
    drag.current = null;
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${ids}-title`}
      aria-describedby={`${ids}-hint`}
      onClose={onClose}
      // Escape can't close it mid-save: the result would land after the person left.
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg bg-white p-0 text-navy shadow-xl backdrop:bg-navy/90 backdrop:backdrop-blur-sm"
    >
      <div className="space-y-4 border-t-4 border-gold p-6 sm:p-7">
        <h2 id={`${ids}-title`} className="font-[family-name:var(--font-display)] text-2xl text-navy">
          {title}
        </h2>
        <p id={`${ids}-hint`} className="text-sm text-subtext">
          Drag the photo, or use the arrow keys, to move it. Hold Shift to move it further. Use the slider to zoom.
        </p>
        {error ? <Alert>{error}</Alert> : null}
        <div
          ref={stage}
          role="group"
          aria-label="Photo position"
          aria-describedby={`${ids}-hint`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="mx-auto aspect-square w-full max-w-80 cursor-grab touch-none overflow-hidden rounded bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy active:cursor-grabbing"
        >
          <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-zoom`} className="text-sm font-semibold text-navy">
            Zoom
          </label>
          <input
            id={`${ids}-zoom`}
            type="range"
            min={1}
            max={maxZoom}
            step={0.05}
            value={zoom}
            aria-valuetext={`${Math.round(zoom * 100)}%`}
            onChange={(e) => onBox(zoomCrop(box, Number(e.currentTarget.value) / zoom, bitmap.width, bitmap.height))}
            // The track is drawn in globals.css (.zoom-range): navy up to the thumb, silver after, 1px line edge.
            style={{ "--fill": `${maxZoom > 1 ? Math.round(((zoom - 1) / (maxZoom - 1)) * 100) : 0}%` } as CSSProperties}
            className="zoom-range min-h-11 w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
          />
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" disabled={busy} onClick={() => ref.current?.close()}>
            Cancel
          </Button>
          <Button onClick={onSave} disabled={busy}>
            {busy ? "Saving…" : "Save picture"}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
