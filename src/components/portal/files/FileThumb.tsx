"use client";

import { useState } from "react";

/** A small image preview. The signed link is short-lived, so a failed load just hides it. */
export function FileThumb({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={name}
      width={48}
      height={48}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded bg-offwhite object-contain ring-1 ring-silver/70"
    />
  );
}
