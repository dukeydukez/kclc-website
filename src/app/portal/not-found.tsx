import { connection } from "next/server";

// Rendered per request, like the rest of the portal, so it carries the
// per-request CSP nonce the proxy sets. Unknown /portal paths reach it through
// ./[...missing]/page.tsx; the site-wide app/not-found.tsx is static and would
// render without a nonce.
export default async function PortalNotFound() {
  await connection();
  // A div, not a main landmark: the signed-in shell already provides one.
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-burgundy">Page not found</p>
      <h1 className="mt-2 text-balance text-2xl font-bold text-navy">We couldn’t find that page</h1>
      <p className="mt-3 text-pretty text-darktext">It may have moved, or the link may be out of date.</p>
      {/* A full page load back into the portal, not a client-side navigation. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- deliberate: a fresh document gets a fresh CSP nonce */}
      <a
        href="/portal"
        className="mt-6 inline-flex min-h-11 items-center rounded bg-navy px-5 font-semibold text-white hover:bg-navy/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        Go to the portal home
      </a>
    </div>
  );
}
