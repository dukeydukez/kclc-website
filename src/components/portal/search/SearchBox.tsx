import { useId } from "react";
import { buttonClass } from "../ui";
import { INPUT } from "../calendar/FormControls";

export const SEARCH_ACTION = "/portal/search";
export const SEARCH_LABEL = "Search the portal";

/** A plain GET form to the portal search page, so it works without JavaScript. */
export function SearchBox({ defaultValue = "", className = "" }: { defaultValue?: string; className?: string }) {
  const id = useId();
  return (
    <form method="get" action={SEARCH_ACTION} role="search" className={`flex gap-2 ${className}`.trim()}>
      <label htmlFor={id} className="sr-only">
        {SEARCH_LABEL}
      </label>
      <input
        id={id}
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={SEARCH_LABEL}
        minLength={2}
        maxLength={100}
        autoComplete="off"
        className={`${INPUT} min-w-0 flex-1 border-line placeholder:text-subtext`}
      />
      <button type="submit" className={`${buttonClass("secondary")} shrink-0`}>
        Search
      </button>
    </form>
  );
}
