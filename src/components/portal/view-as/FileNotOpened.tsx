/**
 * The page a file lands on when it doesn't open while viewing as someone:
 * why, and the way back to Files. The banner above it keeps Exit in reach.
 */
export function FileNotOpened({ message }: { message: string }) {
  // A div, not a main landmark: the signed-in shell already provides one.
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-burgundy">Read-only</p>
      <h1 className="mt-2 text-balance text-2xl font-bold text-navy">This file didn’t open</h1>
      <p className="mt-3 text-pretty text-darktext">{message}</p>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load, as the banner's own links do */}
      <a
        href="/portal/files"
        className="mt-6 inline-flex min-h-11 items-center rounded bg-navy px-5 font-semibold text-white hover:bg-navy/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        Back to Files
      </a>
    </div>
  );
}
