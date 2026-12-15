"use client";

import { useState } from "react";

// A mid-grey checkerboard behind the image, the usual sign of transparency, so
// white, navy and gold logos all show. Non-square photos show it in the margins.
const CHECKER =
  "bg-[#dadada] bg-[conic-gradient(#9e9e9e_25%,transparent_0_50%,#9e9e9e_0_75%,transparent_0)] bg-size-[12px_12px]";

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
      className={`h-12 w-12 shrink-0 rounded object-contain ring-1 ring-silver/70 ${CHECKER}`}
    />
  );
}
