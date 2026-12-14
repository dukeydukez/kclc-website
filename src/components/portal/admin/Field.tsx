import type { ReactNode } from "react";

/** A small labelled control for admin tables and inline forms. */
export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="text-xs font-semibold text-navy">
        {label}
      </label>
      {children}
    </div>
  );
}
