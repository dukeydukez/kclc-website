import type { ReactNode } from "react";

export type MetaPart = { key: string; content: ReactNode; className?: string };

/** Each part is one unbreakable piece with a 1em "·" drawn before it by CSS. */
const PART = "whitespace-nowrap before:inline-block before:w-[1em] before:text-center before:content-['·']";

/**
 * A "·"-separated meta line that only breaks between parts, and never starts
 * or ends a line on "·". Each part stays on one line and draws its dot before
 * itself; the row is pulled 1em left inside a clipping box, so the dot of
 * whichever part opens a line (the first part, or one that wrapped) sits in
 * the clipped margin and isn't seen. The clipping box keeps 4px of padding so
 * a focus ring on a link part isn't cut off.
 */
export function MetaLine({ parts, className }: { parts: MetaPart[]; className: string }) {
  return (
    <p className={className}>
      <span className="-m-1 block overflow-hidden p-1">
        <span className="-ml-[1em] flex flex-wrap">
          {parts.map((p) => (
            <span key={p.key} className={`${PART} ${p.className ?? ""}`.trim()}>
              {p.content}
            </span>
          ))}
        </span>
      </span>
    </p>
  );
}
