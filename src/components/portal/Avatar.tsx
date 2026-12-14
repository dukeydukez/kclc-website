"use client";

// A person's picture, or their initials when there's none or it won't load
// (a signed link older than an hour fails here and falls back to initials).
import { useState } from "react";
import { colourFor, initialsFor } from "@/lib/portal/avatars/initials";

export type AvatarSize = "lg" | "md" | "sm";

const SIZES: Record<AvatarSize, { px: number; box: string; text: string }> = {
  lg: { px: 64, box: "h-16 w-16", text: "text-xl" },
  md: { px: 40, box: "h-10 w-10", text: "text-sm" },
  sm: { px: 32, box: "h-8 w-8", text: "text-xs" },
};

type Props = {
  name: string;
  /** A signed link from a server loader, never signed on the client. */
  src: string | null;
  size: AvatarSize;
  /** The name shows next to the avatar, so the initials are decorative. Defaults to true. */
  nameShown?: boolean;
};

export function Avatar({ name, src, size, nameShown = true }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const { px, box, text } = SIZES[size];
  const shape = `${box} shrink-0 rounded-full`;

  if (src && failed !== src) {
    return (
      // A signed Supabase link; next/image would proxy it through the server.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={name} width={px} height={px} className={`${shape} object-cover`} onError={() => setFailed(src)} />
    );
  }

  const { bg, fg } = colourFor(name);
  const label = nameShown ? { "aria-hidden": true } : { role: "img", "aria-label": name };
  return (
    <span {...label} className={`${shape} ${text} inline-flex select-none items-center ring-1 ring-navy/10 justify-center font-semibold`} style={{ backgroundColor: bg, color: fg }}>
      {initialsFor(name)}
    </span>
  );
}
