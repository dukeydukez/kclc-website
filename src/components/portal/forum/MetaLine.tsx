import { Fragment, type ReactNode } from "react";

export type MetaPart = { key: string; content: ReactNode; className?: string };

/**
 * A "·"-separated meta line that only breaks between parts. Each part stays on
 * one line with its dot after it (joined by a no-break space), so a wrapped
 * line never starts on "·" and a count or a date never splits.
 */
export function MetaLine({ parts, className }: { parts: MetaPart[]; className: string }) {
  return (
    <p className={className}>
      {parts.map((p, i) => (
        <Fragment key={p.key}>
          {i > 0 ? " " : null}
          <span className={`whitespace-nowrap ${p.className ?? ""}`.trim()}>
            {p.content}
            {i < parts.length - 1 ? "\u00a0·" : null}
          </span>
        </Fragment>
      ))}
    </p>
  );
}
