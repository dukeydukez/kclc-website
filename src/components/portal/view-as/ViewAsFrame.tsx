import type { ReactNode } from "react";

/**
 * The bar's height before it has measured itself, so the shell's pinned
 * sidebar and sticky header start below it on the first paint instead of
 * jumping once the banner publishes --view-as-bar. Measured from the renders:
 * a phone bar is two rows (92 px plus the notch), the desktop bar one (52 px);
 * the warning line adds about 57 px on a phone and 37 px on desktop. The
 * measured value, set on <html>, wins as soon as it exists.
 *
 * --shell-safe-top: the banner already pads for the notch, so the shell's
 * mobile header must not pad for it a second time.
 */
const BASE = "contents [--shell-safe-top:0px]";
const PLAIN = "[--view-as-bar-default:calc(92px_+_env(safe-area-inset-top))] lg:[--view-as-bar-default:52px]";
const WARNED = "[--view-as-bar-default:calc(149px_+_env(safe-area-inset-top))] lg:[--view-as-bar-default:89px]";

export function viewAsFrameClass(warning: boolean): string {
  return `${BASE} ${warning ? WARNED : PLAIN}`;
}

/** Wraps the banner and the page below it while viewing as someone. Adds no box. */
export function ViewAsFrame({ warning, children }: { warning: boolean; children: ReactNode }) {
  return (
    <div data-view-as-frame="" className={viewAsFrameClass(warning)}>
      {children}
    </div>
  );
}
