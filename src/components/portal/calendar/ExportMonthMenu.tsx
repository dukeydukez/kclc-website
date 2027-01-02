"use client";

import Link from "next/link";
import { type FocusEvent, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type CalendarView, exportQuery } from "@/lib/portal/calendar/month-export";
import { useCalendarFilters } from "./CalendarFiltersContext";

// border-line (#7C7D8F) is 4:1 on white: control edges need 3:1 (WCAG 1.4.11).
const TOGGLE =
  "inline-flex min-h-11 items-center gap-2 rounded border border-line bg-white px-3 text-sm font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const ITEM =
  "flex min-h-11 flex-col justify-center rounded px-3 py-1.5 text-sm font-semibold text-navy hover:bg-offwhite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy";
const HINT = "block text-xs font-normal text-subtext";

export const DECLINED_HINT = "Exports never include declined events.";
const ICS_LABEL = "Add to my calendar (.ics)";
const ICS_HINT = "Google, Apple or Outlook";

const MONTH_LABEL = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const monthLabel = (month: string) => MONTH_LABEL.format(new Date(`${month}-01T12:00:00Z`));

// w-72 panel, plus a gap: flip to left-aligned when right-aligning would run off the left edge (phones).
const PANEL_WIDTH_PX = 288;
const EDGE_GAP_PX = 16;

function ItemText({ label, hint }: { label: string; hint: string }) {
  return (
    <>
      <span>{label}</span>
      <span className={HINT}>{hint}</span>
    </>
  );
}

function Unavailable({ children }: { children: ReactNode }) {
  return (
    <span aria-disabled="true" className={`${ITEM} cursor-not-allowed text-navy/60 hover:bg-transparent`}>
      {children}
    </span>
  );
}

/**
 * "Export month": the month as a .ics file, or a page to print or save as PDF.
 * Both carry the screen's tab and filters. A disclosure, not an ARIA menu: Tab
 * moves through the two links; Escape, a click away or focus leaving closes it.
 */
export function ExportMonthMenu({ month, view }: { month: string; view: CalendarView }) {
  const [filters] = useCalendarFilters();
  const [open, setOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const panelId = useId();
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const query = exportQuery(month, filters, view);
  // The screen can show declined events; the exports never do, so neither link would match it.
  const declined = filters.status === "declined";

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const closeToToggle = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) closeToToggle();
  };

  const onBlur = (e: FocusEvent) => {
    if (open && !box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
  };

  return (
    <div ref={box} className="relative" onKeyDown={onKeyDown} onBlur={onBlur}>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => {
          const rect = toggle.current?.getBoundingClientRect();
          setAlignLeft(rect ? rect.right < PANEL_WIDTH_PX + EDGE_GAP_PX : false);
          setOpen((v) => !v);
        }} className={TOGGLE}>
        Export month
        <span aria-hidden="true" className={`text-xs transition-transform duration-200 ease-standard ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {open ? (
        <div id={panelId} className={`absolute ${alignLeft ? "left-0" : "right-0"} z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md border-t-2 border-gold bg-white p-1 shadow-lg ring-1 ring-line`}>
          <div className="px-3 pt-2 pb-1">
            <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">Export</p>
            <p className="font-[family-name:var(--font-display)] text-base text-navy">{monthLabel(month)}</p>
          </div>
          {declined ? <p className="px-3 pt-2 pb-1 text-xs font-semibold text-burgundy">{DECLINED_HINT}</p> : null}
          <ul aria-label="Export this month" className="space-y-1">
            <li>
              {declined ? (
                <Unavailable>
                  <ItemText label={ICS_LABEL} hint={ICS_HINT} />
                </Unavailable>
              ) : (
                // A route handler, not a page: a plain link. The response itself says "attachment".
                <a href={`/portal/calendar/export/ics?${query}`} onClick={closeToToggle} className={ITEM}>
                  <ItemText label={ICS_LABEL} hint={ICS_HINT} />
                </a>
              )}
            </li>
            <li>
              {declined ? (
                <Unavailable>
                  <ItemText label="Print or save as PDF" hint="Opens a printable page" />
                </Unavailable>
              ) : (
                <Link href={`/portal/calendar/print?${query}`} className={ITEM}>
                  <ItemText label="Print or save as PDF" hint="Opens a printable page" />
                </Link>
              )}
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
