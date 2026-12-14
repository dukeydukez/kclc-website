import type { ReactNode } from "react";

export type MetaPart = { key: string; content: ReactNode; className?: string };

/**
 * A "·"-separated meta line that only breaks between parts, and never starts
 * or ends a line on "·". Each part stays on one line and opens with its own
 * dot: a real node, hidden from assistive tech so it isn't read out. The row
 * is pulled toward the line start by one dot box inside a clipping box, so the
 * dot of whichever part opens a line (the first part, or one that wrapped)
 * sits outside the box and isn't seen. The box keeps 4px on every side so a
 * focus ring on a link part (the Updates channel link) isn't cut off; the dot
 * box is 1.25em so the glyph's ink still clears that clip edge by about 3px.
 */
export function MetaLine({ parts, className }: { parts: MetaPart[]; className: string }) {
  return (
    <p className={className}>
      <span className="-m-1 block overflow-hidden p-1">
        <span className="-ms-[1.25em] flex flex-wrap">
          {parts.map((p) => (
            <span key={p.key} data-meta-part="" className="whitespace-nowrap">
              <span aria-hidden="true" data-clip-ok="" className="inline-block w-[1.25em] select-none text-center">
                ·
              </span>
              <span data-meta-text="" className={p.className}>
                {p.content}
              </span>
            </span>
          ))}
        </span>
      </span>
    </p>
  );
}
