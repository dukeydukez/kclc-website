"use client";

import { buttonClass } from "../../ui";

/** Opens the browser's print dialog, where "Save as PDF" is the PDF path. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("primary")}>
      Print or save as PDF
    </button>
  );
}
