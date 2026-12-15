"use client";

// A person's picture, or their initials when there's none or it won't load
// (a signed link older than an hour fails here and falls back to initials).
import { useState } from "react";
import { INITIALS_EDGE, colourFor, initialsFor } from "@/lib/portal/avatars/initials";

export type AvatarSize = "lg" | "md" | "sm";

const SIZES: Record<AvatarSize, { px: number; box: string; text: string; dot: string }> = {
  lg: { px: 64, box: "h-16 w-16", text: "text-xl", dot: "h-3 w-3" },
  md: { px: 40, box: "h-10 w-10", text: "text-sm", dot: "h-3 w-3" },
  sm: { px: 32, box: "h-8 w-8", text: "text-xs", dot: "h-2.5 w-2.5" },
};

const CIRCLE = `inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ${INITIALS_EDGE.className}`;

/**
 * The initials circle in the person's brand colour pair. Decorative
 * (aria-hidden) unless `label` is set, for when no name shows beside it.
 * `className` sets the size and text size.
 */
export function InitialsCircle({ name, className, label }: { name: string; className: string; label?: string }) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return (
    <span {...a11y} className={`${CIRCLE} ${colourFor(name).className} ${className}`}>
      {initialsFor(name)}
    </span>
  );
}

type Props = {
  name: string;
  /** A signed link from a server loader, never signed on the client. */
  src: string | null;
  size: AvatarSize;
  /** The name shows next to the avatar, so the initials are decorative. Defaults to true. */
  nameShown?: boolean;
  /**
   * No readable profile (a former member or an unknown author): a neutral
   * circle with no initials and no brand colour, hidden from screen readers
   * because the visible label already says who it is.
   */
  unknown?: boolean;
  /** Shows the green "online now" dot. Only admins are ever given this. */
  online?: boolean;
};

function AvatarFace({ name, src, size, nameShown = true, unknown = false }: Omit<Props, "online">) {
  const [failed, setFailed] = useState<string | null>(null);
  const { px, box, text } = SIZES[size];

  if (unknown) return <span aria-hidden="true" className={`inline-block ${box} shrink-0 rounded-full bg-silver`} />;

  if (src && failed !== src) {
    return (
      // A signed Supabase link; next/image would proxy it through the server.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={name} width={px} height={px} className={`${box} shrink-0 rounded-full object-cover`} onError={() => setFailed(src)} />
    );
  }

  return <InitialsCircle name={name} className={`${box} ${text}`} label={nameShown ? undefined : name} />;
}

/** The face, with a small green dot at its bottom right when `online`. */
export function Avatar({ online = false, ...face }: Props) {
  if (!online) return <AvatarFace {...face} />;
  return (
    <span className="relative inline-flex shrink-0">
      <AvatarFace {...face} />
      <span aria-hidden="true" className={`absolute bottom-0 right-0 rounded-full bg-online ring-2 ring-white ${SIZES[face.size].dot}`} />
      <span className="sr-only">Online</span>
    </span>
  );
}
