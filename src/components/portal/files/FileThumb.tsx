"use client";

import { useState } from "react";

/** A small image preview, decorative: the file name sits beside it. A failed or expired link just hides it. */
export function FileThumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded bg-offwhite object-contain ring-1 ring-silver/70"
    />
  );
}
