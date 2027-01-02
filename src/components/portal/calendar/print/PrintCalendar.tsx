import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { type MonthExport, runningEvents } from "@/lib/portal/calendar/month-export";
import { buttonClass, pageClass } from "../../ui";
import { PrintAgenda } from "./PrintAgenda";
import { PrintButton } from "./PrintButton";
import { PrintMonthGrid } from "./PrintMonthGrid";
import { RunningBand } from "./RunningBand";

type Props = { exp: MonthExport; printedOn: string; backHref: string };

export const LEADERSHIP_NOTICE = "Contains leadership-only events. Don’t forward.";
const STAFF_NOTICE = "Staff only.";

export const runningHead = (exp: MonthExport) => `KCLC Staff Calendar · ${exp.label}`;
/** "Staff only.", plus the leadership warning when any event is leadership-only. */
export const audienceNotice = (exp: MonthExport) => (exp.events.some((e) => e.leadershipOnly) ? `${STAFF_NOTICE} ${LEADERSHIP_NOTICE}` : STAFF_NOTICE);
export const footerText = (exp: MonthExport, printedOn: string) => `Printed ${printedOn} · ${audienceNotice(exp)}`;

const cssString = (s: string) => `"${s.replace(/[\\"]/g, "\\$&").replace(/[\n\r]/g, " ")}"`;

/**
 * The header and footer on every printed page, in the page margins
 * (print.css names the page "calendar-month"). Page 1 has no running head: its
 * title block says the same. Browsers without margin boxes (Safari, Firefox)
 * print neither, so the staff-only notice also sits in page 1's header.
 */
function pageMarginCss(exp: MonthExport, printedOn: string): string {
  const box = "font-family: Calibri, Carlito, sans-serif; font-size: 8pt; color: #444;";
  return `@page calendar-month {
  @top-left { content: ${cssString(runningHead(exp))}; ${box} }
  @bottom-left { content: ${cssString(footerText(exp, printedOn))}; ${box} }
  @bottom-right { content: "p. " counter(page) " of " counter(pages); ${box} }
}
@page calendar-month:first {
  @top-left { content: none; }
}`;
}

/**
 * The printable month: the grid on page 1 (US Letter, landscape), then the
 * agenda. A binder or desk copy; reads well on screen too. print.css sets the
 * page and hides the portal.
 */
export function PrintCalendar({ exp, printedOn, backHref }: Props) {
  const running = runningEvents(exp);
  const page: CSSProperties = { fontVariantNumeric: "lining-nums" };
  return (
    <div data-calendar-print="" className={`${pageClass()} text-darktext`} style={page}>
      <style>{pageMarginCss(exp, printedOn)}</style>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={backHref} className={buttonClass("secondary")}>
          Back to calendar
        </Link>
        <PrintButton />
        <p className="w-full text-sm text-subtext">Letter, landscape. Choose Save as PDF in the print dialog to keep a copy.</p>
      </div>
      <section aria-labelledby="print-month-heading" className="print-grid-page">
        <header className="mb-2 flex items-center gap-3 border-b-2 border-gold pb-1.5">
          {/* The official mark, cropped tight from kclc_logo2.png: a navy tile that reads on white paper. */}
          <Image src="/kclc-print-logo.png" alt="Kingsway Community Life Centre" width={30} height={40} priority className="h-10 w-auto rounded-sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-eyebrow text-burgundy">KCLC staff calendar</p>
            <h1 id="print-month-heading" className="font-[family-name:var(--font-display)] text-3xl leading-tight text-navy print:text-2xl">
              {exp.label}
            </h1>
            {/* In the page flow, so it prints in Safari and Firefox too, which skip the margin footers. */}
            <p data-audience-notice="" className="text-xs font-semibold text-burgundy print:text-[8pt]">
              {audienceNotice(exp)}
            </p>
          </div>
          {exp.filterLabels.length > 0 ? <p className="text-right text-xs text-[#444]">Showing: {exp.filterLabels.join(" · ")}</p> : null}
        </header>
        <RunningBand events={running} />
        <PrintMonthGrid exp={exp} />
        <div className="mt-1.5 flex flex-wrap justify-between gap-x-6 text-xs text-[#444] print:text-[8pt]">
          <p className="print:hidden">{footerText(exp, printedOn)}</p>
          <p className="order-first">
            <b className="rounded-[2px] border border-dashed border-navy px-0.5 font-bold text-navy">P</b> proposed, in italics ·{" "}
            <b className="rounded-[2px] border border-navy px-0.5 font-bold text-navy">L</b> leadership only · <b className="text-navy">?</b> unconfirmed
            time · Every event is listed in full on the pages that follow.
          </p>
        </div>
      </section>
      <PrintAgenda exp={exp} />
      <p className="mt-3 text-xs text-[#444] print:hidden">{footerText(exp, printedOn)}</p>
    </div>
  );
}
