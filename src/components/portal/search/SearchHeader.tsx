import type { ReactNode } from "react";
import { SearchBox } from "./SearchBox";

/** Eyebrow, the page's one h1, then the search box: the same order as Forum's header. */
export function SearchHeader({ heading, defaultValue, children }: { heading: ReactNode; defaultValue: string; children?: ReactNode }) {
  return (
    <header className="mb-6">
      <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Staff portal</p>
      <h1 className="mt-1 mb-4 font-[family-name:var(--font-display)] text-3xl text-balance [overflow-wrap:anywhere] text-navy sm:text-4xl">
        {heading}
      </h1>
      <SearchBox defaultValue={defaultValue} />
      {children}
    </header>
  );
}
